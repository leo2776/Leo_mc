const net = require("node:net");
const { EventEmitter } = require("node:events");

async function allocateTunnel({ port, subdomain }) {
  const url = new URL("https://" + subdomain + ".loca.lt");
  const allocation = await fetch("https://loca.lt/" + subdomain, {
    headers: { Accept: "application/json", "User-Agent": "LeoLauncher" },
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!allocation.ok) throw Error("Loca.lt 未分配子網域");
  const info = await allocation.json();
  if (info.url !== url.origin && info.url !== url.href) throw Error("Loca.lt 分配了不同的子網域");
  if (!Number.isInteger(info.port) || info.port < 1024 || info.port > 65535) throw Error("Loca.lt 回傳無效連接埠");

  const tunnel = new EventEmitter();
  const sockets = new Set();
  const retryTimers = new Set();
  let closed = false;
  tunnel.url = url.href;
  tunnel.close = () => {
    if (closed) return;
    closed = true;
    for (const timer of retryTimers) clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
    tunnel.emit("close");
  };
  function connect() {
    if (closed) return;
    const remote = net.connect(info.port, "loca.lt");
    sockets.add(remote);
    const deadline = setTimeout(() => remote.destroy(), 5000);
    let local;
    remote.on("error", () => remote.destroy());
    remote.once("connect", () => {
      clearTimeout(deadline);
      remote.setKeepAlive(true);
      local = net.connect(port, "127.0.0.1");
      local.on("error", () => remote.destroy());
      local.once("close", () => remote.destroy());
      remote.pipe(local).pipe(remote);
    });
    remote.once("close", () => {
      clearTimeout(deadline);
      sockets.delete(remote);
      local?.destroy();
      if (closed) return;
      const timer = setTimeout(() => { retryTimers.delete(timer); connect(); }, 1000);
      retryTimers.add(timer);
    });
  }
  const count = Math.min(8, Math.max(1, Number(info.max_conn_count) || 1));
  for (let slot = 0; slot < count; slot++) connect();
  return tunnel;
}

module.exports = { allocateTunnel };

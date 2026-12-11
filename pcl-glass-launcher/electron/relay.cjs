const http = require("node:http");
const net = require("node:net");
const { allocateTunnel } = require("./loca-tunnel.cjs");
const { randomBytes } = require("node:crypto");
const { WebSocket, WebSocketServer, createWebSocketStream } = require("ws");

const invitePattern = /^leo-sub-[0-9a-f]{6}$/;
const listen = (server) => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});

function bridge(ws, socket) {
  const stream = createWebSocketStream(ws);
  const close = () => { stream.destroy(); socket.destroy(); };
  stream.on("error", close).on("close", close);
  socket.on("error", close).on("close", close);
  stream.pipe(socket).pipe(stream);
}

function openSocket(url) {
  return new WebSocket(url, {
    handshakeTimeout: 8000,
    maxPayload: 1024 * 1024,
    headers: { "User-Agent": "LeoLauncher" },
  });
}

function createRelay({ allocate = allocateTunnel, fetchProbe = fetch } = {}) {
  let host;
  let guest;
  let starting = false;

  function stopHost() {
    const current = host;
    host = undefined;
    if (!current) return;
    for (const request of current.requests.values()) clearTimeout(request.timer);
    for (const ws of current.ws.clients) ws.terminate();
    current.ws.close();
    current.server.closeAllConnections();
    current.server.close();
    current.tunnel?.close();
  }

  function stopGuest() {
    const current = guest;
    guest = undefined;
    if (!current) return;
    for (const socket of current.sockets) socket.destroy();
    current.server.close();
  }

  async function start(port) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("請輸入有效的 Minecraft 本機連接埠");
    if (host || starting) throw Error("已在建立或分享房間");
    starting = true;
    try {
      await new Promise((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1");
        socket.setTimeout(2500, () => socket.destroy(Error("連線逾時")));
        socket.once("error", () => reject(Error("找不到 Minecraft 本機伺服器，請先開啟區域網路世界或伺服器")));
        socket.once("connect", () => { socket.destroy(); resolve(); });
      });
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = "leo-sub-" + randomBytes(3).toString("hex");
        const challenge = randomBytes(24).toString("hex");
        const server = http.createServer((req, res) => {
          res.setHeader("Cache-Control", "no-store");
          if (req.method !== "GET" || req.url !== "/health") { res.writeHead(404).end(); return; }
          res.end(challenge);
        });
        const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
        const current = { code, server, ws, requests: new Map() };
        host = current;
        server.on("upgrade", (req, socket, head) => {
          if (req.url !== "/minecraft" || !current.ready || host !== current || ws.clients.size >= 8) { socket.destroy(); return; }
          ws.handleUpgrade(req, socket, head, (peer) => {
            const id = randomBytes(8).toString("hex");
            const timer = setTimeout(() => peer.terminate(), 45000);
            current.requests.set(id, { peer, timer, port });
            peer.on("error", () => peer.terminate());
            peer.on("close", () => { clearTimeout(timer); current.requests.delete(id); });
          });
        });
        try {
          const localPort = await listen(server);
          current.tunnel = await allocate({ port: localPort, subdomain: code });
          if (host !== current) { current.tunnel.close(); throw Error("房間已關閉"); }
          current.tunnel.on("error", () => { if (host === current) stopHost(); });
          current.tunnel.on("close", () => { if (host === current) stopHost(); });
          const base = new URL(current.tunnel.url);
          if (base.protocol !== "https:" || base.hostname !== code + ".loca.lt" || base.port) throw Error("子網域已被使用");
          let verified = false;
          for (let check = 0; check < 4 && host === current; check++) {
            const response = await fetchProbe(new URL("/health", base), {
              headers: { "User-Agent": "LeoLauncher" },
              redirect: "error",
              signal: AbortSignal.timeout(3000),
            }).catch(() => null);
            if (response?.ok && await response.text() === challenge) { verified = true; break; }
            await new Promise(resolve => setTimeout(resolve, 350));
          }
          if (!verified || host !== current) throw Error("回傳驗證失敗");
          current.ready = true;
          return code;
        } catch (error) {
          if (host !== current) throw error;
          stopHost();
          if (attempt === 2) throw Error("無法建立 Loca.lt 通道：" + error.message);
        }
      }
    } finally { starting = false; }
  }

  function decide(id, accept) {
    const request = host?.requests.get(id);
    if (!request) throw Error("連線請求已過期");
    host.requests.delete(id);
    clearTimeout(request.timer);
    if (!accept) { request.peer.close(1008); return; }
    const target = net.connect(request.port, "127.0.0.1");
    bridge(request.peer, target);
    target.once("connect", () => {
      if (request.peer.readyState === WebSocket.OPEN) request.peer.send("ready");
    });
  }

  async function join(code) {
    if (typeof code !== "string" || !invitePattern.test(code)) throw Error("邀請碼格式為 leo-sub-xxxxxx");
    const response = await fetchProbe("https://" + code + ".loca.lt/health", {
      headers: { "User-Agent": "LeoLauncher" },
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    }).catch(() => null);
    if (!response?.ok || !/^[a-f0-9]{48}$/.test(await response.text())) {
      throw Error("房間沒有回應，請確認邀請碼與房主目前的分享狀態");
    }
    stopGuest();
    const current = { sockets: new Set() };
    current.server = net.createServer(socket => {
      if (current.sockets.size >= 4) { socket.destroy(); return; }
      socket.pause();
      current.sockets.add(socket);
      const ws = openSocket("wss://" + code + ".loca.lt/minecraft");
      const timer = setTimeout(() => ws.terminate(), 50000);
      socket.on("error", () => socket.destroy());
      socket.once("close", () => {
        clearTimeout(timer);
        current.sockets.delete(socket);
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.terminate();
      });
      ws.on("error", () => socket.destroy());
      ws.on("close", () => socket.destroy());
      ws.once("message", (data, binary) => {
        clearTimeout(timer);
        if (binary || data.toString() !== "ready") { ws.terminate(); return; }
        bridge(ws, socket);
      });
    });
    guest = current;
    try { return "127.0.0.1:" + await listen(current.server); }
    catch (error) { if (guest === current) stopGuest(); throw error; }
  }

  return {
    start, join, stopHost, stopGuest, decide,
    status: () => ({ code: host?.ready ? host.code : "", requests: [...(host?.requests.keys() || [])] }),
  };
}

module.exports = { createRelay };

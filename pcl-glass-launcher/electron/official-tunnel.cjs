const { WebSocket } = require("ws");
const { EventEmitter } = require("node:events");

const officialRelay = "relay.leoapp.cc.cd";
const pairPattern = /^[0-9a-f]{32}$/;
const wsOptions = { handshakeTimeout: 8000, maxPayload: 1048576, headers: { "User-Agent": "LeoLauncher" } };

function officialSocket(action, code, pair = "", credentials = {}) {
  return new WebSocket("wss://" + officialRelay + "/room/" + action + "/" + code + (pair ? "/" + pair : ""), {
    ...wsOptions,
    headers: { ...wsOptions.headers, ...credentials },
  });
}

function expectControl(ws, type, timeout = 10000, onReady) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { finish(Error("官網通道回應逾時")); ws.terminate(); }, timeout);
    const closed = () => finish(Error("官網中繼連線已關閉"));
    const response = (_request,res) => {
      res.resume();
      finish(Error("官網中繼 HTTP " + res.statusCode));
      ws.terminate();
    };
    function finish(error) {
      clearTimeout(timer);
      ws.off("message", message);
      ws.off("close", closed);
      ws.off("unexpected-response", response);
      if (error) reject(error);
      else { onReady?.(); resolve(); }
    }
    function message(data, binary) {
      if (!binary && data.length < 100 && data.toString() === JSON.stringify({ type })) finish();
      else { finish(Error("官網中繼回應無效")); ws.terminate(); }
    }
    ws.once("message", message);
    ws.once("close", closed);
    ws.once("unexpected-response", response);
  });
}

async function allocateOfficial({port,subdomain,token,connectedPath}) {
  if (!token) throw Error("請先登入 LML 帳號以使用官網中繼");
  const control = officialSocket("host",subdomain,"",{ Authorization: "Bearer " + token });
  const tunnel = new EventEmitter();
  const active = new Set();
  let closed = false;
  tunnel.close = () => {
    if (closed) return;
    closed = true;
    control.terminate();
    for (const peer of active) peer.terminate();
    tunnel.emit("close");
  };
  control.on("error", () => tunnel.close());
  control.on("close", () => tunnel.close());
  await expectControl(control,"ready");
  control.on("message",(data,binary) => {
    if (closed || binary || data.length > 256 || active.size >= 16) return;
    let event;
    try { event = JSON.parse(data); } catch { return; }
    if (event.type !== "guest" || !pairPattern.test(event.pair) || !pairPattern.test(event.token)) return;
    const local = new WebSocket("ws://127.0.0.1:" + port + connectedPath,wsOptions);
    active.add(local);
    let remote;
    const stop = () => { local.terminate(); remote?.terminate(); };
    local.on("error",stop);
    local.once("close",() => { active.delete(local); if(remote)active.delete(remote);remote?.terminate(); });
    local.once("open",async () => {
      remote = officialSocket("attach",subdomain,event.pair,{ "X-LML-Pair":event.token });
      active.add(remote);
      remote.on("error",stop);
      remote.once("close",stop);
      function forward(dest, payload, isBinary) {
        if (dest.readyState !== WebSocket.OPEN || dest.bufferedAmount > 4 * 1048576) { stop();return; }
        dest.send(payload,{binary:isBinary},error => { if(error)stop(); });
      }
      expectControl(remote,"paired",10000,() => {
        remote.on("message",(payload,isBinary)=>forward(local,payload,isBinary));
        local.on("message",(payload,isBinary)=>forward(remote,payload,isBinary));
      }).catch(stop);
    });
  });
  return tunnel;
}

module.exports = { officialRelay, officialSocket, allocateOfficial, expectControl };

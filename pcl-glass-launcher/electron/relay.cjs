const http = require("node:http");
const net = require("node:net");
const { allocateTunnel } = require("./loca-tunnel.cjs");
const { randomBytes } = require("node:crypto");
const { WebSocket, WebSocketServer, createWebSocketStream } = require("ws");

const { createDirect, maxControl } = require("./direct.cjs");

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

function sendControl(ws, message) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function readControl(data, binary) {
  if (binary || data.length > maxControl) return null;
  try { return JSON.parse(data.toString()); } catch { return null; }
}

function createRelay({ allocate = allocateTunnel, fetchProbe = fetch, directOptions, directTimeout = 5500 } = {}) {
  let host;
  let guest;
  let starting = false;

  function stopHost() {
    const current = host;
    host = undefined;
    if (!current) return;
    for (const request of current.requests.values()) clearTimeout(request.timer);
    for (const target of current.directTargets) target.destroy();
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
        const current = { code, server, ws, requests: new Map(), approved: new Set(), routes: new Map(), directTargets: new Set() };
        host = current;
        server.on("upgrade", (req, socket, head) => {
          const modern = req.url === "/minecraft-v2";
          if ((!modern && req.url !== "/minecraft") || !current.ready || host !== current || ws.clients.size + current.directTargets.size >= 8) {
            socket.destroy();
            return;
          }
          ws.handleUpgrade(req, socket, head, peer => {
            const id = randomBytes(8).toString("hex");
            const request = { peer, port, modern, current, id, timer: setTimeout(() => peer.terminate(), 45000) };
            const enqueue = () => current.requests.set(id, request);
            peer.on("error", () => peer.terminate());
            peer.on("close", () => {
              clearTimeout(request.timer);
              current.requests.delete(id);
              if (!request.detached) current.routes.delete(id);
            });
            if (!modern) { enqueue(); return; }
            peer.once("message", (data, binary) => {
              const hello = readControl(data, binary);
              if (hello?.type !== "hello" || typeof hello.key !== "string" || !/^[a-f0-9]{48}$/.test(hello.key)) {
                peer.close(1008);
                return;
              }
              request.key = hello.key;
              if (current.approved.has(hello.key)) approve(request);
              else enqueue();
            });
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

  function attachTarget(request, mode, direct) {
    const { peer, current, id, port } = request;
    const target = net.connect(port, "127.0.0.1");
    request.target = target;
    target.pause();
    target.on("error", () => peer.terminate());
    target.once("close", () => {
      current.directTargets.delete(target);
      current.routes.delete(id);
      direct?.close();
      peer.terminate();
    });
    peer.once("close", () => { if (!request.detached) target.destroy(); });
    target.once("connect", () => {
      if (peer.readyState !== WebSocket.OPEN) { target.destroy(); return; }
      try {
        if (mode === "direct") {
          direct.attach(target, () => {
            request.detached = true;
            current.directTargets.add(target);
            current.routes.set(id, mode);
          }, false);
        } else {
          peer.send("ready");
          current.routes.set(id, mode);
          bridge(peer, target);
        }
      } catch { peer.terminate(); }
    });
  }

  function approve(request) {
    const { peer, current, id, key } = request;
    current.requests.delete(id);
    clearTimeout(request.timer);
    if (!request.modern) { attachTarget(request, "relay"); return; }
    if (current.approved.size < 64) current.approved.add(key);
    current.routes.set(id, "testing");
    let direct;
    const timeout = setTimeout(() => peer.terminate(), 12000);
    const onSignal = (data, binary) => {
      const event = readControl(data, binary);
      if (!event) { peer.close(1008); return; }
      if (event.type === "select-direct" || event.type === "select-relay") {
        const useDirect = event.type === "select-direct" && direct?.verified();
        clearTimeout(timeout);
        peer.off("message", onSignal);
        if (useDirect) {
          sendControl(peer, { type: "direct" });
          attachTarget(request, "direct", direct);
        } else {
          direct?.close();
          sendControl(peer, { type: "relay" });
          attachTarget(request, "relay");
        }
        return;
      }
      try {
        if (!direct && (event.type === "offer" || event.type === "ice")) {
          direct = createDirect({
            ...directOptions, initiator: false, signal: message => sendControl(peer, message),
            fail: () => {
              if (request.detached) request.target?.destroy();
              else sendControl(peer, { type: "unavailable" });
            },
          });
        }
        direct?.receive(event);
      } catch { sendControl(peer, { type: "unavailable" }); }
    };
    peer.once("close", () => { clearTimeout(timeout); if (!request.detached) direct?.close(); });
    peer.on("message", onSignal);
    sendControl(peer, { type: "approved" });
  }

  function decide(id, accept) {
    const request = host?.requests.get(id);
    if (!request) throw Error("連線請求已過期");
    if (accept) approve(request);
    else {
      request.current.requests.delete(id);
      clearTimeout(request.timer);
      request.peer.close(1008);
    }
  }

  function connectGuest(current, socket) {
    const ws = openSocket("wss://" + current.code + ".loca.lt/minecraft-v2");
    const deadline = setTimeout(() => ws.terminate(), 55000);
    let direct;
    let selected = false;
    let negotiation;
    let approved = false;
    let waitingForRelay = false;
    let connectedDirect = false;
    const select = mode => {
      if (selected) return;
      selected = true;
      clearTimeout(negotiation);
      sendControl(ws, { type: "select-" + mode });
      if (mode === "relay") direct?.close();
    };
    current.path = "approval";
    ws.once("open", () => sendControl(ws, { type: "hello", key: current.key }));
    socket.on("error", () => socket.destroy());
    socket.once("close", () => {
      clearTimeout(negotiation);
      clearTimeout(deadline);
      direct?.close();
      current.sockets.delete(socket);
      if (!current.sockets.size) current.path = "idle";
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.terminate();
    });
    ws.on("error", () => { if (!connectedDirect) socket.destroy(); });
    ws.on("close", () => { if (!connectedDirect) socket.destroy(); });
    const onSignal = (data, binary) => {
      if (waitingForRelay && !binary && data.toString() === "ready") {
        clearTimeout(deadline);
        ws.off("message", onSignal);
        current.path = "relay";
        bridge(ws, socket);
        return;
      }
      const event = readControl(data, binary);
      if (!event) { ws.terminate(); return; }
      if (event.type === "approved" && !approved) {
        approved = true;
        current.path = "testing";
        negotiation = setTimeout(() => select("relay"), directTimeout);
        try {
          direct = createDirect({
            ...directOptions, initiator: true, signal: message => sendControl(ws, message),
            verified: () => {
              if (selected) return;
              try {
                direct.attach(socket, () => {
                  clearTimeout(deadline);
                  current.path = "direct";
                  connectedDirect = true;
                  ws.close();
                }, true);
                select("direct");
              } catch { select("relay"); }
            },
            fail: () => { if (connectedDirect) socket.destroy(); else select("relay"); },
          });
        } catch { select("relay"); }
        return;
      }
      if (event.type === "relay" && selected) {
        direct?.close();
        waitingForRelay = true;
        return;
      }
      if (event.type === "direct" && selected) return;
      if (event.type === "unavailable") select("relay");
      else try { direct?.receive(event); } catch { select("relay"); }
    };
    ws.on("message", onSignal);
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
    const current = { code, key: randomBytes(24).toString("hex"), sockets: new Set(), path: "idle" };
    current.server = net.createServer(socket => {
      if (current.sockets.size >= 4) { socket.destroy(); return; }
      socket.pause();
      current.sockets.add(socket);
      connectGuest(current, socket);
    });
    guest = current;
    try { return "127.0.0.1:" + await listen(current.server); }
    catch (error) { if (guest === current) stopGuest(); throw error; }
  }

  return {
    start, join, stopHost, stopGuest, decide,
    status: () => ({ code: host?.ready ? host.code : "", requests: [...(host?.requests.keys() || [])],
      paths: [...(host?.routes.values() || [])], guestPath: guest?.path || "" }),
  };
}

module.exports = { createRelay };

const http = require("node:http");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { WebSocket, WebSocketServer } = require("ws");

const maxMessage = 256 * 1024;
const maxPending = 1024 * 1024;
const pairPattern = /^[a-f0-9]{32}$/;
const tokenPattern = /^[a-f0-9]{64}$/;

function sameSecret(actual, expected) {
  if (typeof actual !== "string" || !tokenPattern.test(actual)) return false;
  return timingSafeEqual(Buffer.from(actual,"hex"), Buffer.from(expected,"hex"));
}

function createContribution({ limitBytes, now = Date.now, acknowledge = () => {} }) {
  if (!Number.isSafeInteger(limitBytes) || limitBytes < 1) throw Error("請設定有效的流量上限");
  const started = now();
  const pending = new Map();
  const ws = new WebSocketServer({noServer:true,maxPayload:maxMessage,perMessageDeflate:false});
  const proof = randomBytes(24).toString("hex");
  const server = http.createServer((request,response) => {
    response.setHeader("Cache-Control","no-store");
    if (request.method === "GET" && request.url === "/health") response.end(proof);
    else response.writeHead(404).end();
  });
  let reserved = 0;
  let moved = 0;
  let draining = false;
  let stopped = false;

  function endPair(pair, reason) {
    clearTimeout(pair.timer);
    pending.delete(pair.id);
    for (const peer of Object.values(pair.peers)) {
      if (peer.readyState === WebSocket.OPEN) peer.close(1008,reason);
    }
  }

  function authorize(id, hostKey, guestKey, milliseconds = 20000) {
    if (stopped || draining || pending.size >= 4) throw Error("節點目前沒有容量");
    if (!pairPattern.test(id) || !tokenPattern.test(hostKey) || !tokenPattern.test(guestKey) ||
        hostKey === guestKey || pending.has(id)) throw Error("無效的中繼配對");
    const pair = {id, keys:{host:hostKey,guest:guestKey}, peers:{}, ended:false};
    pair.timer = setTimeout(() => endPair(pair,"Pair timed out"),milliseconds);
    pair.timer.unref();
    pending.set(id,pair);
  }

  server.on("upgrade",(request,socket,head) => {
    const match = /^\/pair\/([a-f0-9]{32})\/(host|guest)$/.exec(request.url);
    const pair = match && pending.get(match[1]);
    const side = match?.[2];
    const key = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization || "")?.[1];
    if (draining || !pair || pair.peers[side] || !sameSecret(key,pair.keys[side])) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    ws.handleUpgrade(request,socket,head,peer => {
      const other = side === "host" ? "guest" : "host";
      pair.peers[side] = peer;
      const disconnect = reason => {
        if (pair.ended) return;
        pair.ended = true;
        endPair(pair,reason);
      };
      peer.once("close",() => disconnect("Peer disconnected"));
      peer.on("error",() => disconnect("Relay unavailable"));
      peer.on("message",(message,binary) => {
        if (!binary || message.length === 0) { disconnect("Binary traffic only"); return; }
        const dest = pair.peers[other];
        if (dest?.readyState !== WebSocket.OPEN || dest.bufferedAmount + message.length > maxPending) {
          disconnect("Peer unavailable");
          return;
        }
        if (moved + reserved + message.length > limitBytes) {
          draining = true;
          disconnect("Volunteer traffic limit reached");
          return;
        }
        reserved += message.length;
        dest.send(message,{binary:true},error => {
          reserved -= message.length;
          if (error) { disconnect("Relay unavailable"); return; }
          moved += message.length;
          if (moved >= limitBytes) draining = true;
          acknowledge({pair:pair.id,bytes:message.length,total:moved});
        });
      });
      if (pair.peers[other]) {
        clearTimeout(pair.timer);
        for (const participant of Object.values(pair.peers)) participant.send(JSON.stringify({type:"ready"}));
      }
    });
  });

  return {
    proof, authorize,
    status: () => ({
      accepting: !draining && !stopped, movedBytes:moved, limitBytes,
      onlineMs: Math.max(0,(stopped || now())-started),
      pairs: pending.size,
    }),
    listen: () => new Promise((resolve,reject) => {
      server.once("error",reject);
      server.listen(0,"127.0.0.1",() => resolve(server.address().port));
    }),
    stop() {
      if (stopped) return;
      stopped = now();
      for (const pair of pending.values()) endPair(pair,"Volunteer stopped");
      for (const peer of ws.clients) peer.terminate();
      ws.close();
      server.closeAllConnections();
      server.close();
    },
  };
}

module.exports = { createContribution };

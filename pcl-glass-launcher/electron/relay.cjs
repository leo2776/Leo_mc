const http = require("node:http");
const net = require("node:net");
const { allocateTunnel } = require("./loca-tunnel.cjs");
const { randomBytes } = require("node:crypto");
const { WebSocket, WebSocketServer } = require("ws");

const { officialRelay, officialSocket, allocateOfficial, expectControl } = require("./official-tunnel.cjs");
const {getAssignment,connectVolunteer,receipt}=require("./volunteer.cjs");
const { createDirect, maxControl } = require("./direct.cjs");

const invitePattern = /^leo-sub-[0-9a-f]{6}$/;
const listen = (server) => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});

function bridge(ws, socket, count) {
  const close=()=>{
    socket.destroy();
    if(ws.readyState===WebSocket.OPEN || ws.readyState===WebSocket.CONNECTING)ws.terminate();
  };
  ws.once("close",close);
  ws.once("error",close);
  socket.once("close",close);
  socket.once("error",close);
  ws.on("message",(bytes,binary)=>{
    // Control messages can still be in flight when the data route changes.
    if(!binary||socket.destroyed)return;
    if(!socket.write(bytes,error=>{if(error)close();else count?.(bytes.length);})){
      ws.pause();
      socket.once("drain",()=>{if(ws.readyState===WebSocket.OPEN)ws.resume();});
    }
  });
  socket.on("data",bytes=>{
    if(ws.readyState!==WebSocket.OPEN){close();return;}
    socket.pause();
    ws.send(bytes,{binary:true},error=>{
      if(error){close();return;}
      count?.(bytes.length);
      if(!socket.destroyed)socket.resume();
    });
  });
  socket.resume();
}

function trackVolunteer(socket,assignment,side) {
  let bytes=0;
  let reported=0;
  let inflight=false;
  const send=()=>{
    if(inflight||reported===bytes)return;
    inflight=true;
    const snapshot=bytes;
    receipt(assignment.id,side,assignment.key,snapshot).then(result=>{
      if(result.ok)reported=snapshot;
    }).catch(()=>{}).finally(()=>{inflight=false;});
  };
  const timer=setInterval(send,7000);
  timer.unref();
  socket.once("close",()=>{clearInterval(timer);send();});
  return length=>{bytes+=length;};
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

function createRelay({ allocate = allocateTunnel, fetchProbe = fetch, officialAllocate = allocateOfficial, socketFactory = openSocket, requestVolunteer = getAssignment, volunteerSocket = connectVolunteer, directOptions, directTimeout = 5500 } = {}) {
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
    current.official?.close();
  }

  function stopGuest() {
    const current = guest;
    guest = undefined;
    if (!current) return;
    for (const socket of current.sockets) socket.destroy();
    current.server.close();
  }

  async function start(port, mode = "auto", token = "", volunteerTicket) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("請輸入有效的 Minecraft 本機連接埠");
    if (!["auto","official"].includes(mode)) throw Error("無效的連線方式");
    if (mode === "official" && !token) throw Error("官網中繼需要先登入 LML");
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
        const officialPath = "/minecraft-" + randomBytes(16).toString("hex");
        const server = http.createServer((req, res) => {
          res.setHeader("Cache-Control", "no-store");
          if (req.method !== "GET" || req.url !== "/health") { res.writeHead(404).end(); return; }
          res.end(challenge);
        });
        const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
        const current = { code, server, ws, volunteerTicket, requests: new Map(), approved: new Set(), routes: new Map(), directTargets: new Set() };
        host = current;
        server.on("upgrade", (req, socket, head) => {
          const official = req.url === officialPath;
          const modern = official || req.url === "/minecraft-v2";
          if ((!modern && req.url !== "/minecraft") || !current.ready || host !== current || ws.clients.size + current.directTargets.size >= 8) {
            socket.destroy();
            return;
          }
          ws.handleUpgrade(req, socket, head, peer => {
            const id = randomBytes(8).toString("hex");
            const request = { peer, port, modern, official, current, id, timer: setTimeout(() => peer.terminate(), 45000) };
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
          if (token) {
            try {
              current.official = await officialAllocate({port:localPort,subdomain:code,token,connectedPath:officialPath});
              if (host !== current) { current.official.close(); throw Error("房間已關閉"); }
              current.official.on("close", () => {
                if (host === current && !current.tunnel) stopHost();
              });
              current.ready = true;
              if (mode === "auto") {
                // When available, publish the same code to older LML clients.
                void allocate({port:localPort,subdomain:code}).then(tunnel => {
                  if (host !== current || new URL(tunnel.url).hostname !== code + ".loca.lt") {
                    tunnel.close();
                    return;
                  }
                  current.tunnel = tunnel;
                  tunnel.on("error", () => tunnel.close());
                  tunnel.on("close", () => { current.tunnel = null; if (host === current && !current.official) stopHost(); });
                }).catch(() => {});
              }
              return code;
            } catch (error) {
              if (mode === "official" || host !== current) throw error;
            }
          }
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
          if (attempt === 2) throw Error("無法建立分享通道：" + error.message);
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
          current.routes.set(id, request.official ? "official" : mode);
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
    let offer;
    let volunteer;
    let nodeReady=false;
    let guestReady=false;
    let selecting=false;
    let committed=false;
    const cancelVolunteer=()=>{volunteer?.terminate();volunteer=null;nodeReady=false;};
    const timeout = setTimeout(() => peer.terminate(), 32000);
    const fallback=()=>{
      if(committed)return;
      committed=true;
      clearTimeout(timeout);
      peer.off("message",onSignal);
      cancelVolunteer();
      direct?.close();
      sendControl(peer,{type:"relay"});
      attachTarget(request,"relay");
    };
    async function offerVolunteer(){
      if(selecting||committed)return;
      selecting=true;
      try{
        offer=await requestVolunteer(await current.volunteerTicket());
        if(committed||peer.readyState!==WebSocket.OPEN)return;
        if(!offer){fallback();return;}
        volunteer=volunteerSocket({...offer,role:"host",key:offer.host});
        volunteer.on("error",()=>{if(!committed)fallback();});
        volunteer.once("close",()=>{if(!committed)fallback();});
        expectControl(volunteer,"ready",8500,()=>{nodeReady=true;if(guestReady)commitVolunteer();}).catch(fallback);
        sendControl(peer,{type:"volunteer-offer",url:offer.url,id:offer.id,key:offer.guest});
      }catch{fallback();}
    }
    function commitVolunteer(){
      if(committed||!nodeReady||volunteer?.readyState!==WebSocket.OPEN){fallback();return;}
      committed=true;
      clearTimeout(timeout);
      peer.off("message",onSignal);
      const transport=volunteer;
      const target=net.connect(request.port,"127.0.0.1");
      target.pause();
      target.on("error",()=>{transport.terminate();peer.terminate();});
      target.once("close",()=>{current.directTargets.delete(target);current.routes.delete(id);transport.terminate();});
      transport.once("close",()=>target.destroy());
      peer.once("close",()=>{if(!request.detached)target.destroy();});
      target.once("connect",()=>{
        if(transport.readyState!==WebSocket.OPEN||peer.readyState!==WebSocket.OPEN){target.destroy();return;}
        request.detached=true;
        current.directTargets.add(target);
        current.routes.set(id,"volunteer");
        bridge(transport,target,trackVolunteer(target,{id:offer.id,key:offer.host},"host"));
        sendControl(peer,{type:"volunteer-confirm"});
      });
    }
    const onSignal = (data, binary) => {
      const event = readControl(data, binary);
      if (!event) { peer.close(1008); return; }
      if(event.type==="select-volunteer"){
        if(current.volunteerTicket)void offerVolunteer();else fallback();
        return;
      }
      if(event.type==="volunteer-ready"){guestReady=true;if(nodeReady)commitVolunteer();return;}
      if (event.type === "select-direct" || event.type === "select-relay") {
        const useDirect = event.type === "select-direct" && direct?.verified();
        clearTimeout(timeout);
        peer.off("message", onSignal);
        if (useDirect) {
          sendControl(peer, { type: "direct" });
          attachTarget(request, "direct", direct);
        } else {
          fallback();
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
    peer.once("close", () => { clearTimeout(timeout); if (!request.detached) { direct?.close();cancelVolunteer(); } });
    peer.on("message", onSignal);
    sendControl(peer, { type: "approved", volunteer:!!current.volunteerTicket });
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
    const ws = current.official ? officialSocket("guest", current.code) : socketFactory("wss://" + current.code + ".loca.lt/minecraft-v2");
    const deadline = setTimeout(() => ws.terminate(), 55000);
    let direct;
    let selected = false;
    let negotiation;
    let approved = false;
    let waitingForRelay = false;
    let connectedDirect = false;
    let volunteerEligible=false;
    let tryingVolunteer=false;
    let volunteer;
    let volunteerOffer;
    let volunteerDeadline;
    const fallbackVolunteer=()=>{
      if(!tryingVolunteer)return;
      tryingVolunteer=false;
      clearTimeout(volunteerDeadline);
      volunteer?.terminate();
      volunteer=null;
      sendControl(ws,{type:"select-relay"});
    };
    const select = mode => {
      if (selected) return;
      selected = true;
      clearTimeout(negotiation);
      if (mode==="relay" && volunteerEligible && current.mode==="auto") {
        tryingVolunteer=true;
        current.path="finding-volunteer";
        sendControl(ws,{type:"select-volunteer"});
        volunteerDeadline=setTimeout(fallbackVolunteer,13500);
      } else sendControl(ws, { type: "select-" + mode });
      if (mode === "relay") direct?.close();
    };
    current.path = "approval";
    const hello = () => sendControl(ws, { type: "hello", key: current.key });
    if (current.official) {
      expectControl(ws, "paired", 16000).then(() => {
        ws.on("message", onSignal);
        hello();
      }).catch(() => socket.destroy());
    } else ws.once("open", hello);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => {
      clearTimeout(negotiation);
      clearTimeout(deadline);
      clearTimeout(volunteerDeadline);
      volunteer?.terminate();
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
        current.path = current.official ? "official" : "relay";
        bridge(ws, socket);
        return;
      }
      const event = readControl(data, binary);
      if (!event) { ws.terminate(); return; }
      if (event.type === "approved" && !approved) {
        approved = true;
        volunteerEligible=event.volunteer===true;
        current.path = "testing";
        if (current.mode === "official") { select("relay"); return; }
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
      if(event.type==="volunteer-offer" && tryingVolunteer){
        try {
          volunteerOffer=event;
          volunteer=volunteerSocket({...event,role:"guest"});
          volunteer.on("error",fallbackVolunteer);
          volunteer.once("close",fallbackVolunteer);
          expectControl(volunteer,"ready",8500,()=>sendControl(ws,{type:"volunteer-ready"})).catch(fallbackVolunteer);
        }catch{fallbackVolunteer();}
        return;
      }
      if(event.type==="volunteer-confirm" && tryingVolunteer && volunteer?.readyState===WebSocket.OPEN){
        tryingVolunteer=false;
        clearTimeout(volunteerDeadline);
        clearTimeout(deadline);
        ws.off("message",onSignal);
        connectedDirect=true;
        current.path="volunteer";
        bridge(volunteer,socket,trackVolunteer(socket,volunteerOffer,"guest"));
        ws.close();
        return;
      }
      if (event.type === "relay" && selected) {
        tryingVolunteer=false;
        clearTimeout(volunteerDeadline);
        volunteer?.terminate();
        volunteer=null;
        direct?.close();
        waitingForRelay = true;
        return;
      }
      if (event.type === "direct" && selected) return;
      if (event.type === "unavailable") select("relay");
      else try { direct?.receive(event); } catch { select("relay"); }
    };
    if (!current.official) ws.on("message", onSignal);
  }

  async function join(code, mode = "auto") {
    if (typeof code !== "string" || !invitePattern.test(code)) throw Error("邀請碼格式為 leo-sub-xxxxxx");
    if (!["auto","official"].includes(mode)) throw Error("無效的連線方式");
    const probe = await fetchProbe("https://" + officialRelay + "/room/live/" + code, {
      headers: { "User-Agent": "LeoLauncher" },
      redirect: "error",
      signal: AbortSignal.timeout(mode==="official" ? 8500 : 6500),
    }).catch(error => {
      if(mode!=="official")return null;
      if(error.name==="TimeoutError"||error.name==="AbortError"||/timeout/i.test(error.message))throw Error("官網連線逾時，請稍後再試");
      throw Error("無法連線到官網，請檢查網路");
    });
    if(mode==="official" && !probe.ok && probe.status!==404)throw Error("官網房間服務暫時無法使用（HTTP "+probe.status+"）");
    const official = probe?.ok === true;
    if (!official && mode === "official") throw Error("官網找不到這個房間，請確認分享狀態");
    if (!official) {
    const response = await fetchProbe("https://" + code + ".loca.lt/health", {
      headers: { "User-Agent": "LeoLauncher" },
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    }).catch(() => null);
    if (!response?.ok || !/^[a-f0-9]{48}$/.test(await response.text())) {
      throw Error("房間沒有回應，請確認邀請碼與房主目前的分享狀態");
    }
    }
    stopGuest();
    const current = { code, official, mode, key: randomBytes(24).toString("hex"), sockets: new Set(), path: "idle" };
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

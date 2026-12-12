import { VolunteerDirectory } from "./volunteer-directory.mjs";
export { VolunteerDirectory };
const codePattern = /^leo-sub-[0-9a-f]{6}$/;
const pairPattern = /^[0-9a-f]{32}$/;
const noStore = { "Cache-Control": "no-store" };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/volunteer/")) {
      const action=url.pathname.split("/")[2];
      if (!["connect","assign","ranking","receipt"].includes(action))return new Response(null,{status:404});
      const account=["connect","assign"].includes(action)
        ? await verifyVolunteerTicket(request.headers.get("Authorization"),env.LML_RELAY_SIGNING_KEY) : null;
      if (["connect","assign"].includes(action) && !account) return new Response(null,{status:401});
      const headers=new Headers(request.headers);
      headers.delete("X-LML-Account");
      if(account)headers.set("X-LML-Account",encodeURIComponent(account));
      return env.VOLUNTEERS.getByName("lml").fetch(new Request(request,{headers}));
    }
    if (url.pathname === "/health") return Response.json({ relay: 1 }, { headers: noStore });
    const [, prefix, action, code, pair] = url.pathname.split("/");
    if (prefix !== "room" || !codePattern.test(code) || !["host", "guest", "attach", "live"].includes(action)) {
      return new Response(null, { status: 404 });
    }
    if (action === "host" && !await verifyTicket(request.headers.get("Authorization"), env.LML_RELAY_SIGNING_KEY)) {
      return new Response(null,{status:401});
    }
    if (action === "attach" && !pairPattern.test(pair)) return new Response(null, { status: 404 });
    const result = await env.RELAY.getByName(code).fetch(request);
    if (result.status !== 404 || (action !== "live" && action !== "guest")) return result;
    return legacyRoom(code, action);

  },
};

async function verifyVolunteerTicket(header,secret) {
  const m=/^Bearer (\d{13})\.([0-9a-f]{32})\.([0-9a-f]{2,256})\.([0-9a-f]{64})$/.exec(header||"");
  if(!secret||!m||+m[1]<Date.now()||+m[1]>Date.now()+95000)return null;
  const encoder=new TextEncoder(), bytes=hex=>Uint8Array.from(hex.match(/../g),x=>parseInt(x,16));
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const valid=await crypto.subtle.verify("HMAC",key,bytes(m[4]),encoder.encode("lml-volunteer-v1:"+m.slice(1,4).join(".")));
  return valid?new TextDecoder("utf-8",{fatal:true}).decode(bytes(m[3])):null;
}

async function verifyTicket(header, secret) {
  const m = /^Bearer (\d{13})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(header || "");
  if (!secret || !m || +m[1] < Date.now() || +m[1] > Date.now() + 95000) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const signature = Uint8Array.from(m[3].match(/../g),byte => parseInt(byte,16));
  return crypto.subtle.verify("HMAC",key,signature,encoder.encode("lml-relay-v1:" + m[1] + "." + m[2]));
}

async function legacyRoom(code, action) {
  const origin = "https://" + code + ".loca.lt";
  const headers = { "User-Agent": "LeoLauncher" };
  if (action === "live") {
    const response = await fetch(origin + "/health", {
      headers, redirect: "manual", signal: AbortSignal.timeout(6000),
    }).catch(() => null);
    if (!response?.ok || !/^[a-f0-9]{48}$/.test((await response.text().catch(() => "")))) {
      return Response.json({online:false},{status:404,headers:noStore});
    }
    return Response.json({online:true,legacy:true},{headers:noStore});
  }
  const upstream = await fetch(origin + "/minecraft-v2", {
    headers: {...headers,Upgrade:"websocket"}, redirect:"manual", signal:AbortSignal.timeout(7000),
  }).catch(() => null);
  if (!upstream?.webSocket) return new Response(null,{status:404});
  const peer = upstream.webSocket;
  const [client,server] = Object.values(new WebSocketPair());
  peer.binaryType="arraybuffer";
  server.binaryType="arraybuffer";
  peer.accept();
  server.accept();
  const stop = () => {
    if (peer.readyState < 2) peer.close(1000,"Closed");
    if (server.readyState < 2) server.close(1000,"Closed");
  };
  for (const [from,to] of [[peer,server],[server,peer]]) {
    from.addEventListener("message", event => {
      const size=typeof event.data==="string"?event.data.length:event.data.byteLength;
      if (size>1048576 || to.readyState!==1) stop();
      else to.send(event.data);
    });
    from.addEventListener("close",stop);
    from.addEventListener("error",stop);
  }
  server.send(JSON.stringify({type:"paired"}));
  return new Response(null,{status:101,webSocket:client});
}

export class GameRelay {
  constructor(state) { this.state = state; }

  roomHost() { return this.state.getWebSockets("host").find(socket => socket.readyState === 1); }

  async fetch(request) {
    const [, , action, , id] = new URL(request.url).pathname.split("/");
    const host = this.roomHost();
    if (action === "live") {
      return Response.json({ online: !!host }, { status: host ? 200 : 404, headers: noStore });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response(null, { status: 426 });
    }

    let tags;
    let pending;
    if (action === "host") {
      if (host) return new Response(null, { status: 409 });
      tags = ["host"];
    } else if (action === "guest") {
      if (!host) return new Response(null, { status: 404 });
      const liveGames = this.state.getWebSockets("guest").length;
      if (liveGames >= 8) return new Response(null, { status: 429 });
      const pair = crypto.randomUUID().replaceAll("-", "");
      tags = ["guest", pair];
    } else {
      const token = request.headers.get("X-LML-Pair");
      pending = this.state.getWebSockets(id).find(socket => {
        const attachment = socket.deserializeAttachment();
        return attachment.side === "guest" && !attachment.paired &&
          attachment.expiry > Date.now() && attachment.token === token;
      });
      if (!host || !pending) return new Response(null, { status: 404 });
      tags = ["attach", id];
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, tags);
    if (action === "host") {
      server.serializeAttachment({ side: "host" });
      server.send(JSON.stringify({ type: "ready" }));
    } else if (action === "guest") {
      const pair = tags[1];
      const token = crypto.randomUUID().replaceAll("-", "");
      server.serializeAttachment({ side: "guest", pair, token, expiry: Date.now() + 12000, paired: false });
      await this.state.storage.setAlarm(Date.now() + 12000);
      host.send(JSON.stringify({ type: "guest", pair, token }));
    } else {
      pending.serializeAttachment({ side: "guest", pair: id, paired: true });
      server.serializeAttachment({ side: "attach", pair: id, paired: true });
      server.send(JSON.stringify({ type: "paired" }));
      pending.send(JSON.stringify({ type: "paired" }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, bytes) {
    const session = socket.deserializeAttachment();
    if (session.side === "host") return;
    if ((typeof bytes === "string" ? bytes.length : bytes.byteLength) > 1048576) {
      socket.close(1009, "Message too large");
      return;
    }
    if (!session.paired) { socket.close(1008, "Waiting for host"); return; }
    const peer = this.state.getWebSockets(session.pair).find(other =>
      other !== socket && other.readyState === 1 && other.deserializeAttachment()?.paired);
    if (peer) peer.send(bytes);
    else socket.close(1000, "Peer disconnected");
  }

  webSocketClose(socket) {
    const session = socket.deserializeAttachment();
    const peers = session?.side === "host"
      ? this.state.getWebSockets().filter(peer => peer !== socket)
      : session?.pair ? this.state.getWebSockets(session.pair).filter(peer => peer !== socket) : [];
    for (const peer of peers) peer.close(1000, "Peer disconnected");
    if (socket.readyState === 2) socket.close();
  }

  webSocketError(socket) { this.webSocketClose(socket); }

  async alarm() {
    let next = Infinity;
    for (const socket of this.state.getWebSockets("guest")) {
      const session = socket.deserializeAttachment();
      if (session?.paired) continue;
      if (session.expiry <= Date.now()) socket.close(1008, "Host unavailable");
      else next = Math.min(next, session.expiry);
    }
    if (Number.isFinite(next)) await this.state.storage.setAlarm(next);
  }
}

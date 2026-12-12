const NODE_URL = /^https:\/\/leo-donate-[0-9a-f]{12}\.loca\.lt\/?$/;
const HEX = /^[0-9a-f]{64}$/;
const HEADERS = {"Cache-Control":"no-store","Access-Control-Allow-Origin":"https://leomc.leoapp.cc.cd"};
const json = (value,status=200) => Response.json(value,{status,headers:HEADERS});
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const month = time => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit"}).format(new Date(time));

const byContribution=(a,b)=>b.forwardedBytes-a.forwardedBytes || b.onlineMs-a.onlineMs || a.account.localeCompare(b.account);

export class VolunteerDirectory {
  constructor(state) { this.state=state; }
  get nodes() { return this.state.getWebSockets("volunteer"); }

  async fetch(request) {
    const account=decodeURIComponent(request.headers.get("X-LML-Account")||"");
    const action=new URL(request.url).pathname.split("/")[2];
    if (action==="ranking" && request.method==="GET") return this.ranking();
    if (action==="connect" && account && request.headers.get("Upgrade")?.toLowerCase()==="websocket") {
      for (const existing of this.nodes) {
        if (existing.deserializeAttachment()?.account===account) return json({error:"帳號已有在線節點"},409);
      }
      const [client,server]=Object.values(new WebSocketPair());
      this.state.acceptWebSocket(server,["volunteer"]);
      server.serializeAttachment({account});
      server.send(JSON.stringify({type:"registered"}));
      return new Response(null,{status:101,webSocket:client});
    }
    if (request.method!=="POST") return json({error:"無效請求"},405);
    const size=Number(request.headers.get("content-length"));
    if(!size || size>2048)return json({error:"資料超出限制"},413);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object")return json({error:"無效資料"},400);
    if(action==="assign" && account)return this.assign(body);
    if(action==="receipt")return this.receive(body);
    return json({error:"無效操作"},404);
  }

  async assign(body) {
    const wanted=Number(body.excluded)||0;
    const now=Date.now();
    const candidates=this.nodes.map(socket=>({socket,meta:socket.deserializeAttachment()}))
      .filter(({socket,meta})=>socket.readyState===1 && meta.url && meta.last > now-30000 &&
        meta.available > 0 && meta.active < 4 && meta.id!==wanted)
      .sort((a,b)=>a.meta.active-b.meta.active || b.meta.available-a.meta.available);
    if (!candidates.length) return json({node:null});
    const {socket,meta}=candidates[0];
    const id=key().slice(0,32), host=key(), guest=key(), donor=key();
    const ceiling=meta.available;
    meta.active++;
    socket.serializeAttachment(meta);
    const task={account:meta.account,month:month(now),expires:now+15*60000,ceiling,credited:0,
      keys:{host,guest,node:donor},receipts:{host:0,guest:0,node:0}};
    await this.state.storage.put("pair/"+id,task);
    socket.send(JSON.stringify({type:"assignment",id,host,guest,donor}));
    return json({node:{url:meta.url,id,host,guest,ceiling}});
  }

  async receive(body) {
    if (!/^[0-9a-f]{32}$/.test(body.id || "") || !["host","guest","node"].includes(body.role) ||
        !HEX.test(body.key || "") || !Number.isSafeInteger(body.bytes)) return json({},400);
    const id="pair/"+body.id;
    const result=await this.state.storage.transaction(async tx=>{
      const task=await tx.get(id);
      if (!task || task.expires<Date.now() || task.keys[body.role]!==body.key ||
          body.bytes<task.receipts[body.role] || body.bytes>task.ceiling)return false;
      task.receipts[body.role]=body.bytes;
      const matched=Math.min(...Object.values(task.receipts));
      if (matched>task.credited) {
        const statKey="stats/"+task.month+"/"+task.account;
        const totals=await tx.get(statKey)||{account:task.account,onlineMs:0,forwardedBytes:0};
        totals.forwardedBytes+=matched-task.credited;
        task.credited=matched;
        await tx.put(statKey,totals);
        const leaderKey="leader/"+task.month;
        const prior=await tx.get(leaderKey);
        if(!prior||byContribution(totals,prior)<=0)await tx.put(leaderKey,{month:task.month,...totals});
      }
      await tx.put(id,task);
      return true;
    });
    return json({ok:result},result?200:403);
  }

  async webSocketMessage(socket,data) {
    if (typeof data!=="string" || data.length>1024) { socket.close(1009,"Invalid update");return; }
    let update;
    try { update=JSON.parse(data); } catch { socket.close(1008,"Invalid update");return; }
    const previous=socket.deserializeAttachment();
    if (!update || update.type!=="heartbeat" || !NODE_URL.test(update.url) ||
        !Number.isSafeInteger(update.available) || update.available<0 ||
        !Number.isInteger(update.active) || update.active<0 || update.active>4)return;
    const now=Date.now();
    if (previous.last && now-previous.last<5000)return;
    const elapsed=now-(previous.last||now);
    const next={...previous,last:now,url:update.url,available:update.available,active:update.active};
    socket.serializeAttachment(next);
    if (elapsed>0 && elapsed<=30000) {
      const statKey="stats/"+month(now)+"/"+previous.account;
      await this.state.storage.transaction(async tx=>{
        const stats=await tx.get(statKey)||{account:previous.account,onlineMs:0,forwardedBytes:0};
        stats.onlineMs+=elapsed;
        await tx.put(statKey,stats);
      });
    }
    const alarm=await this.state.storage.getAlarm();
    if (!alarm || alarm>now+15*60000)await this.state.storage.setAlarm(now+15*60000);
  }

  async ranking() {
    const currentMonth=month(Date.now());
    const [current,leaders]=await Promise.all([
      this.state.storage.list({prefix:"stats/"+currentMonth+"/"}),
      this.state.storage.list({prefix:"leader/"}),
    ]);
    const rows=[...current.values()].sort(byContribution).slice(0,50);
    const honors=[...leaders.values()].filter(entry=>entry.month<currentMonth && entry.forwardedBytes>0)
      .sort((a,b)=>b.month.localeCompare(a.month));
    return json({month:currentMonth,rows,honors});
  }

  async alarm() {
    const now=Date.now();
    const records=await this.state.storage.list({prefix:"pair/"});
    const expired=[];
    for (const [id,task] of records) if (task.expires<=now)expired.push(id);
    if (expired.length)await this.state.storage.delete(expired);
    if (expired.length<records.size)await this.state.storage.setAlarm(now+15*60000);
  }
}

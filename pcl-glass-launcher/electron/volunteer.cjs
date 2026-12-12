const {randomBytes}=require("node:crypto");
const {WebSocket}=require("ws");
const {createContribution}=require("./contribution.cjs");
const {allocateTunnel}=require("./loca-tunnel.cjs");
const {officialRelay,expectControl}=require("./official-tunnel.cjs");

function post(action,body,ticket) {
  return fetch("https://"+officialRelay+"/volunteer/"+action,{
    method:"POST",headers:{"Content-Type":"application/json","User-Agent":"LeoLauncher",...(ticket?{Authorization:"Bearer "+ticket}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(5500),redirect:"error",
  });
}
function receipt(id,role,key,bytes) { return post("receipt",{id,role,key,bytes}); }

async function startVolunteer(limitBytes,ticket) {
  const assignments=new Map();
  let lastStatus;
  let tunnel;
  let control;
  let interval;
  let stopped=false;
  function flush() {
    for(const [id,work] of assignments) {
      if(work.bytes<=work.reported || work.inflight)continue;
      const bytes=work.bytes;
      work.inflight=true;
      receipt(id,"node",work.key,bytes).then(response=>{
        if(response.ok)work.reported=bytes;
      }).catch(()=>{}).finally(()=>{work.inflight=false;});
    }
  }
  const node=createContribution({limitBytes,acknowledge:({pair,bytes})=>{
    const work=assignments.get(pair);
    if(work)work.bytes+=bytes;
  }});
  const service={
    status:()=>lastStatus||node.status(),
    stop(){
      if(stopped)return;
      stopped=true;
      clearInterval(interval);
      flush();
      control?.terminate();
      tunnel?.close();
      node.stop();
      lastStatus=node.status();
    },
  };
  try {
    const port=await node.listen();
    const name="leo-donate-"+randomBytes(6).toString("hex");
    tunnel=await allocateTunnel({port,subdomain:name});
    const expected="https://"+name+".loca.lt";
    if(new URL(tunnel.url).origin!==expected)throw Error("節點網址分配失敗");
    let verified=false;
    for(let attempt=0;attempt<4&&!verified;attempt++){
      const reply=await fetch(expected+"/health",{
        headers:{"User-Agent":"LeoLauncher"},signal:AbortSignal.timeout(2500),redirect:"error",
      }).catch(()=>null);
      verified=reply?.ok && await reply.text()===node.proof;
    }
    if(!verified)throw Error("志工節點無法從公網連入");
    control=new WebSocket("wss://"+officialRelay+"/volunteer/connect",{
      headers:{Authorization:"Bearer "+ticket,"User-Agent":"LeoLauncher"},handshakeTimeout:8000,
    });
    control.on("error",()=>service.stop());
    control.on("close",()=>service.stop());
    await expectControl(control,"registered");
    control.on("message",data=>{
      if(data.length>500)return;
      try{
        const event=JSON.parse(data.toString());
        if(event.type!=="assignment" || assignments.size>=256 || !/^[a-f0-9]{64}$/.test(event.donor))return;
        node.authorize(event.id,event.host,event.guest);
        assignments.set(event.id,{key:event.donor,bytes:0,reported:0,inflight:false,expires:Date.now()+900000});
      }catch{}
    });
    function report(){
      const state=node.status();
      if(control.readyState===WebSocket.OPEN){
        control.send(JSON.stringify({type:"heartbeat",url:expected,active:state.pairs,available:state.accepting?state.limitBytes-state.movedBytes:0}));
      }
      flush();
      for(const [id,work] of assignments)if(Date.now()>=work.expires)assignments.delete(id);
    }
    report();
    interval=setInterval(report,8000);
    interval.unref();
    return service;
  }catch(error){service.stop();throw error;}
}

async function getAssignment(ticket) {
  if(!ticket)return null;
  const response=await post("assign",{},ticket);
  return response.ok?(await response.json()).node:null;
}

function connectVolunteer({url,id,role,key}) {
  if (!/^https:\/\/leo-donate-[0-9a-f]{12}\.loca\.lt\/?$/.test(url||"") ||
      !/^[a-f0-9]{32}$/.test(id||"") || !/^[a-f0-9]{64}$/.test(key||""))throw Error("無效的贊助節點");
  return new WebSocket(url.replace("https:","wss:").replace(/\/$/,"")+"/pair/"+id+"/"+role,{
    headers:{Authorization:"Bearer "+key,"User-Agent":"LeoLauncher"},handshakeTimeout:4000,maxPayload:256*1024,
  });
}

module.exports={startVolunteer,getAssignment,connectVolunteer,receipt};

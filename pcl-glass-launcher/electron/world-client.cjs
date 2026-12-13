const {siteFetch}=require("./site.cjs");
const path=require("node:path");
const fs=require("node:fs");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const {listWorlds,packWorld,restoreWorld}=require("./world-save.cjs");

if(!isMainThread){
  try{
    const {action,instance,world,payload,key}=workerData;
    const result=action==="pack"?packWorld(instance,world,Buffer.from(key)):restoreWorld(instance,world,Buffer.from(payload),Buffer.from(key));
    parentPort.postMessage({result});
  }catch(error){parentPort.postMessage({error:error.message});}
}

function runArchive(args) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:args,resourceLimits:{maxOldGenerationSizeMb:512}});
    worker.once("message",({result,error})=>error?reject(Error(error)):resolve(result));
    worker.once("error",reject);
    worker.once("exit",code=>{if(code)reject(Error("存檔處理提前結束"));});
  });
}
function createWorldClient(launcher,token,key) {
  if(!/^[a-f0-9]{64}$/.test(token||"")||!Buffer.isBuffer(key)||key.length!==32)throw Error("請先登入 LML 帳號");
  function folder(id){
    if(typeof id!=="string"||!launcher.discoverInstances().some(instance=>instance.id===id))throw Error("請選擇已安裝的實例");
    return launcher.instanceDir(id);
  }
  async function request(action,body={},extra={}){
    const response=await siteFetch("/api/world/"+action,{
      method:"POST",body:Buffer.isBuffer(body)?body:JSON.stringify(body),
      headers:{Authorization:"Bearer "+token,"Content-Type":Buffer.isBuffer(body)?"application/octet-stream":"application/json",...extra},
    });
    if(!response.ok){const error=await response.json().catch(()=>null);throw Error(error?.error||"存檔同步失敗（"+response.status+"）");}
    return response;
  }
  const slots=async()=> (await (await request("list")).json()).slots;
  return {
    worlds:id=>listWorlds(folder(id)),
    slots,
    redeem:async code=>(await request("redeem",{code})).json(),
    async save(id,world,slot,revision){
      const payload=Buffer.from(await runArchive({action:"pack",instance:folder(id),world,key}));
      return (await request("upload",payload,{"X-LML-World-Revision":revision,"X-LML-World-Slot":slot,"X-LML-World-Name":encodeURIComponent(world)})).json();
    },
    async restore(id,slot){
      const state=(await slots()).find(item=>item.slot===slot);
      if(!state?.size)throw Error("此欄位沒有備份");
      const incoming=await request("download",{},{"X-LML-World-Slot":slot});
      if(Number(incoming.headers.get("Content-Length"))!==state.size||incoming.headers.get("X-LML-World-Revision")!==state.revision){
        await incoming.body?.cancel();
        throw Error("雲端存檔已有更新，請重新整理");
      }
      const payload=Buffer.from(await incoming.arrayBuffer());
      if(payload.length!==state.size)throw Error("下載不完整");
      return runArchive({action:"restore",instance:folder(id),world:state.name,payload,key});
    },
  };
}

module.exports={createWorldClient};

import {useEffect,useState} from "react";
import {Button,Input,Select} from "@glisse";
import {useSession,type Session} from "../auth";
import {useLauncherStore} from "../data/store";
import type {WorldChoice,WorldSlot} from "../host";
import {Card,SectionTitle} from "./ui";

const preference="lml-world-selection-v1";
export function configuredWorld(session:Session|null):WorldChoice|undefined{
  if(!session?.token||!session.key)return;
  try{
    const value=JSON.parse(localStorage.getItem(preference)||"null");
    if(value?.owner!==session.username||typeof value.id!=="string"||typeof value.world!=="string"||typeof value.slot!=="string")return;
    return {id:value.id,world:value.world,slot:value.slot,token:session.token,key:session.key};
  }catch{return;}
}
export function WorldSavePanel(){
  const session=useSession();
  const {versions}=useLauncherStore();
  const installed=versions.filter(v=>v.installed).map(v=>({value:v.id.startsWith("imp-")?v.label:v.id,label:v.label}));
  const [id,setId]=useState("");
  const [world,setWorld]=useState("");
  const [slot,setSlot]=useState("default");
  const [slots,setSlots]=useState<WorldSlot[]>([]);
  const [worlds,setWorlds]=useState<string[]>([]);
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [scheduled,setScheduled]=useState("");
  const enabled=!!session?.token&&!!session.key&&!!window.lml?.world;
  async function call(action:"slots"|"worlds"|"redeem"|"restore",value={}){
    if(!session?.token||!session.key||!window.lml?.world)throw Error("請先登入 LML");
    return window.lml.world(action,value,{token:session.token,key:session.key});
  }
  useEffect(()=>{
    if(!enabled)return;
    let current=true;
    const existing=configuredWorld(session);
    setScheduled(existing?.world||"");
    setId(existing?.id||installed[0]?.value||"");setWorld(existing?.world||"");setSlot(existing?.slot||"default");
    void call("slots").then(data=>{if(current)setSlots(data);}).catch(e=>{if(current)setStatus(e.message);});
    return ()=>{current=false;};
  },[session?.token,enabled]);
  useEffect(()=>{
    let current=true;
    setWorlds([]);
    if(enabled&&id)void call("worlds",{id}).then(list=>{if(current)setWorlds(list);}).catch(e=>{if(current)setStatus(e.message);});
    return ()=>{current=false;};
  },[id,session?.token,enabled]);
  async function operation(work:()=>Promise<void>){
    setBusy(true);setStatus("");
    try{await work();}catch(e){setStatus(e instanceof Error?e.message:"存檔操作失敗");}
    finally{setBusy(false);}
  }
  const selectedSlot=slots.find(item=>item.slot===slot);
  const lastSaved=selectedSlot?.updated?new Date(selectedSlot.updated).toLocaleString():"尚未備份";
  return <Card>
    <SectionTitle title="世界存檔同步" sub="選擇一個世界和雲端欄位。Minecraft 正常關閉後，啟動器會加密備份。"/>
    {!enabled?<p>請先登入 LML 帳號。</p>:<>
      <div style={{display:"grid",gap:13}}>
        <div style={{display:"flex",gap:12,justifyContent:"space-between",flexWrap:"wrap",padding:"12px 14px",border:"1px solid rgb(140 175 210 / .3)",borderRadius:12}}>
          <strong>{scheduled?"已啟用 · "+scheduled:"自動備份已關閉"}</strong>
          <span>最近備份 · {lastSaved}</span>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:9}}>
        <label>遊戲實例
        <Select aria-label="遊戲實例" items={installed} value={id} onValueChange={value=>{setId(value);setWorld("");}}/></label>
        <label>世界存檔<Select aria-label="世界存檔" items={worlds.map(value=>({value,label:value}))} value={world} onValueChange={setWorld}/></label>
        <label>雲端欄位<Select aria-label="雲端存檔欄位" items={slots.map((entry,i)=>({value:entry.slot,label:(entry.slot==="default"?"預設欄位":"獎勵欄位 "+i)+(entry.name?" · "+entry.name:" · 空白")}))} value={slot} onValueChange={setSlot}/></label>
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
          <Button variant="filled" disabled={busy||!id||!worlds.includes(world)||!slots.some(s=>s.slot===slot)} onClick={()=>{
            localStorage.setItem(preference,JSON.stringify({id,world,slot,owner:session?.username}));
            setScheduled(world);setStatus("遊戲正常結束後會備份此世界。");
          }}>啟用離開遊戲時備份</Button>
          <Button disabled={busy} onClick={()=>{localStorage.removeItem(preference);setScheduled("");setStatus("已停止自動備份");}}>停止自動備份</Button>
          <Button disabled={busy||!id||!slots.some(s=>s.slot===slot&&s.size)} onClick={()=>operation(async()=>{
            const name=await call("restore",{id,slot});
            setStatus("已還原為新世界："+name);
          })}>還原為新世界</Button>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",borderTop:"1px solid rgb(140 175 210 / .3)",paddingTop:12}}><Input aria-label="存檔兌換碼" placeholder="輸入存檔欄位兌換碼" value={code} onValueChange={setCode}/>
        <Button disabled={busy||!code.trim()} onClick={()=>operation(async()=>{
          const reward=await call("redeem",{code});
          setSlots(await call("slots"));
          setSlot(reward.slot);setCode("");setStatus("已增加存檔欄位");
        })}>兌換欄位</Button></div>
      </div>
      <p role="status">{status}</p>
    </>}
  </Card>;
}

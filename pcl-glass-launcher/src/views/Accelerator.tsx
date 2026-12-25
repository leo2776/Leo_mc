import { useEffect, useState } from "react";
import { Button } from "@glisse";
import type { AcceleratorItem } from "../host";
import { t } from "../locale";

const category: Record<string,string> = {
  memory:"降低記憶體用量", loading:"載入與記憶體", simulation:"世界與生物運算",
  drawing:"介面與即時繪製", renderer:"區塊繪製"
};
const statuses: Record<string,string> = {
  installed:"已有檔案，保留原樣", managed:"加速器已安裝", conflict:"有其他相關模組",
  unavailable:"沒有相容版本", dependency:"請先確認前置模組", offline:"無法取得版本"
};

export function Accelerator({id,done,close}:{id:string;done:()=>void;close:()=>void}) {
  const [items,setItems]=useState<AcceleratorItem[]>([]);
  const [picks,setPicks]=useState<string[]>([]);
  const [working,setWorking]=useState(true);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let live=true;
    setWorking(true);setError("");setPicks([]);
    window.lml!.acceleratorPlan(id,refresh>0).then(plan=>{
      if(live)setItems(plan.items);
    }).catch(e=>{if(live)setError(String(e));}).finally(()=>{if(live)setWorking(false);});
    return ()=>{live=false;};
  },[id,refresh]);

  async function change(undo=false) {
    setWorking(true);setError("");setMessage("");
    try {
      if(undo){
        const result=await window.lml!.undoAccelerator(id);
        setMessage(t("已移回備份資料夾")+" "+result.removed.length+(result.unchanged.length?" · "+t("已修改的檔案保留原樣")+" "+result.unchanged.length:""));
      } else {
        const result=await window.lml!.applyAccelerator(id,picks);
        setMessage(t("已安裝")+" "+result.installed.length+" · "+t("下次進入遊戲生效"));
      }
      done();
      setRefresh(n=>n+1);
    } catch(e) {setError(String(e));setWorking(false);}
  }
  return <div className="install-shade">
    <section role="dialog" aria-modal="true" aria-labelledby="accel-title" className="setup-form boost">
      <h2 id="accel-title">{t("模組加速器")}</h2>
      <small>{id} · Modrinth</small>
      <p>{t("只安裝你勾選的模組。保留光影、畫質與現有檔案。")}</p>
      {items.map(item=><label className="boost-row" key={item.id}>
        <input type="checkbox" className="launcher-check" disabled={working || item.status!=="available"}
          checked={item.status==="managed" || picks.includes(item.id)}
          onChange={e=>setPicks(e.target.checked?[...picks,item.id]:picks.filter(k=>k!==item.id))}/>
        <span><strong>{item.title}</strong><small>{t(category[item.focus])}</small></span>
        <small title={item.filename}>{item.status==="available"?item.version:t(statuses[item.status])}</small>
      </label>)}
      {working && <span role="status">{t("正在核對模組…")}</span>}
      {error && <span role="alert">{error}</span>}
      {message && <span role="status">{message}</span>}
      <div className="mod-tools">
        <Button variant="filled" disabled={working || !picks.length} onClick={()=>change()}>{t("安裝所選")} ({picks.length})</Button>
        {items.some(x=>x.status==="managed") && <Button disabled={working} onClick={()=>change(true)}>{t("撤回加速模組")}</Button>}
        <Button disabled={working} onClick={()=>setRefresh(n=>n+1)}>{t("重新整理")}</Button>
        <Button disabled={working&&items.length>0} onClick={close}>{t("關閉")}</Button>
      </div>
    </section>
  </div>;
}

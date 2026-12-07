import { t } from "../locale";
import { useState } from "react";
import { Button, Input, Select } from "@glisse";
import { useLauncherStore } from "../data/store";

type Skin={name:string;image:string};
const galleryKey="leo.skinGallery";
const accountKey="leo.accountSkins";
function read<T>(key:string, fallback:T):T {
  try {return JSON.parse(localStorage.getItem(key)||"null") ?? fallback;} catch {return fallback;}
}
export function accountSkin(id:string) {return read<Record<string,Skin>>(accountKey,{})[id];}

export function SkinsView() {
  const {accounts}=useLauncherStore();
  const [gallery,setGallery]=useState(()=>read<Skin[]>(galleryKey,[]));
  const [account,setAccount]=useState(accounts.find(a=>a.selected)?.id || accounts[0]?.id || "");
  const [selected,setSelected]=useState<Skin|null>(null);
  const [name,setName]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  async function load(source:"file"|"player") {
    if(!window.lml || busy)return;
    setBusy(true);setStatus("");
    try {
      const skin=source==="file"?await window.lml.importSkin():await window.lml.lookupSkin(name.trim());
      if(!skin)return;
      const next=[skin,...gallery.filter(s=>s.image!==skin.image)].slice(0,40);
      localStorage.setItem(galleryKey,JSON.stringify(next));setGallery(next);setSelected(skin);
    } catch(e){setStatus(String(e));} finally {setBusy(false);}
  }
  function apply() {
    if(!selected || !account)return;
    try {
      localStorage.setItem(accountKey,JSON.stringify({...read<Record<string,Skin>>(accountKey,{}),[account]:selected}));
      setStatus("已套用到啟動器帳號頭像");
    } catch(e){setStatus(String(e));}
  }
  return <section className="skin-page">
    <header><h1>{t("皮膚管理")}</h1><p>{t("搜尋玩家的公開皮膚，或從電腦匯入 PNG。")}</p></header>
    <form className="mod-tools" onSubmit={e=>{e.preventDefault();void load("player");}}>
      <Input aria-label={t("Minecraft 玩家名稱")} placeholder={t("輸入 Minecraft 玩家名稱")} value={name} onValueChange={setName}/>
      <Button type="submit" variant="filled" disabled={!name.trim() || busy}>{t("查詢皮膚")}</Button>
      <Button disabled={busy} onClick={()=>load("file")}>{t("匯入 PNG")}</Button>
    </form>
    <div className="skin-layout">
      <section><h2>{t("皮膚收藏")}</h2><div className="skin-gallery">{gallery.map(s=>
        <button key={s.image} onClick={()=>{setSelected(s);setStatus("");}} aria-pressed={selected?.image===s.image}><span className="skin-face" style={{backgroundImage:"url("+s.image+")"}}/><span>{s.name}</span></button>
      )}</div>{!gallery.length && <p>{t("收藏裡還沒有皮膚。")}</p>}</section>
      <section><h2>{t("套用到帳號")}</h2>{selected && <><span className="skin-face skin-large" style={{backgroundImage:"url("+selected.image+")"}}/><p>{selected.name}</p></>}
      <div className="mod-tools"><Select aria-label={t("目標帳號")} value={account} onValueChange={setAccount} items={accounts.map(a=>({value:a.id,label:a.username}))}/><Button variant="filled" disabled={!selected || !account} onClick={apply}>{t("套用頭像")}</Button></div></section>
    </div>
    <p role="status">{busy?"讀取中…":status}</p>
  </section>;
}

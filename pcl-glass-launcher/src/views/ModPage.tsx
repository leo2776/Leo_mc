import { t, useLocale } from "../locale";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import { Button } from "@glisse";

export interface ModHit { project_id:string; title:string; author:string; description:string; icon_url?:string; downloads:number }
interface Details { body:string; categories:string[]; license:{name:string}; gallery:{url:string;title?:string}[]; game_versions:string[] }
export function ModPage({mod,back,action}:{mod:ModHit;back:()=>void;action:React.ReactNode}) {
  const locale=useLocale();
  const [details,setDetails]=useState<Details|null>(null);
  const [message,setMessage]=useState("");
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setMessage("");setDetails(null);
    fetch("https://api.modrinth.com/v2/project/"+encodeURIComponent(mod.project_id),{signal:controller.signal})
      .then(async response=>{if(!response.ok) throw Error("HTTP "+response.status);return response.json();})
      .then(data=>{if(!controller.signal.aborted)setDetails(data);})
      .catch(err=>{if(!controller.signal.aborted)setMessage(String(err));});
    return ()=>controller.abort();
  },[mod.project_id,attempt]);
  const source="https://modrinth.com/project/"+encodeURIComponent(mod.project_id);
  const translation="https://translate.google.com/translate?"+new URLSearchParams({sl:"auto",tl:locale,u:source});
  return <article className="mod-page">
    <Button onClick={back}>‹ {t("返回資源列表")}</Button>
    <header>{mod.icon_url && <img src={mod.icon_url} alt="" />}<div><small>{mod.author}</small><h1>{mod.title}</h1></div></header>
    <p>{mod.description}</p>{action}<div className="mod-links"><a target="_blank" rel="noreferrer" href={translation}>{t("在瀏覽器翻譯介紹")} ↗</a><a target="_blank" rel="noreferrer" href={source}>{t("Modrinth 原文")} ↗</a></div>
    {message ? <p role="alert">{message} <Button onClick={()=>retry(attempt+1)}>{t("重新載入")}</Button></p> : !details ? <p role="status">{t("正在載入介紹…")}</p> :
    <><p className="mod-meta">{details.categories.join(" · ")}　／　{details.license?.name}</p>
    <details><summary>{t("支援的遊戲版本")}</summary><p>{details.game_versions.join(" · ")}</p></details>
    <div className="mod-prose"><Markdown skipHtml components={{a:({href,children})=>href?.startsWith("https://")?<a href={href} target="_blank" rel="noreferrer">{children}</a>:<span>{children}</span>}}>{details.body || mod.description}</Markdown></div>
    {details.gallery.length>0 && <section><h2>{t("模組圖集")}</h2>{details.gallery.map(image=><figure key={image.url}><img loading="lazy" src={image.url} alt={image.title||mod.title}/>{image.title && <figcaption>{image.title}</figcaption>}</figure>)}</section>}</>}
  </article>;
}


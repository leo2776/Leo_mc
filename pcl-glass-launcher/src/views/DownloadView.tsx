import { instanceGameVersion, numberedLabel } from "../data/instance";
import { t } from "../locale";
import { Accelerator } from "./Accelerator";
import { ModPage, type ModHit } from "./ModPage";
import { useEffect, useState } from "react";
import { Button, Glass, SearchField, SegmentedControl, Select } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, Stars, formatCount } from "../components/ui";
import type { PackItem } from "../data/types";
import { isDesktop, listRemoteVersions, downloadVersion, onDownloadProgress, type LoaderCatalog } from "../host";
import {
  CubeIcon, PackageIcon, GridIcon, PictureIcon, SunIcon, LayersIcon, DownloadIcon, CheckIcon,
} from "../icons";

type Cat = "version" | "mod" | "modpack" | "resource" | "shader" | "data";

const CATS: { value: Cat; label: string; icon: React.ReactNode }[] = [
  { value: "version", label: "原版游戏", icon: <CubeIcon /> },
  { value: "mod", label: "Mod", icon: <PackageIcon /> },
  { value: "modpack", label: "整合包", icon: <GridIcon /> },
  { value: "resource", label: "资源包", icon: <PictureIcon /> },
  { value: "shader", label: "光影包", icon: <SunIcon /> },
  { value: "data", label: "数据包", icon: <LayersIcon /> },
];

function Cover({ hue, label, icon }: { hue: number; label: string; icon: React.ReactNode }) {
  return (
    <div style={{
      width: 56, height: 56, borderRadius: 16, flexShrink: 0,
      background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 50) % 360} 70% 38%))`,
      display: "flex", alignItems: "center", justifyContent: "center", color: "#fff",
    }}>
      {icon}
    </div>
  );
}

const catalogCache=new Map<string,{hits:ModHit[]; total:number; time:number}>();
export function DownloadView({instance,back,openDownloads}:{instance?:import("../data/types").GameVersion;back?:()=>void;openDownloads?:()=>void}={}) {
  const state = useLauncherStore();
  const [cat, setCat] = useState<Cat>(instance?"mod":"version");
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [remote, setRemote] = useState<{ id: string; type: string; url: string }[]>([]);
  const [busy, setBusy] = useState<Record<string, number>>({});
  const [manifestError, setManifestError] = useState("");
  const [downloadError, setDownloadError] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isDesktop() || instance) return;
    listRemoteVersions().then(setRemote).catch((error) => setManifestError(String(error)));
    const off = onDownloadProgress((d) => setBusy((b) => ({ ...b, [d.id]: Math.min(d.progress,.98) })));
    return () => off?.();
  }, []);

  const [setup,setSetup]=useState("");
  const [loader,setLoader]=useState<"vanilla"|"fabric"|"quilt"|"forge"|"neoforge">("vanilla");
  const [catalog,setCatalog]=useState<LoaderCatalog>();
  const [pin,setPin]=useState("");
  const [filter,setFilter]=useState("");
  const [reloadBuilds,setReloadBuilds]=useState(0);
  const [buildError,setBuildError]=useState("");
  const [boost,setBoost]=useState(false);
  const [uncapFps,setUncapFps]=useState(false);
  const current=catalog?.game===setup && catalog.loader===loader ? catalog : undefined;
  const selectedBuild=current?.builds.find(b=>b.version===pin);
  const availableBuilds=current?.builds.filter(b=>b.version.toLowerCase().includes(filter.trim().toLowerCase())) || [];
  useEffect(()=>{
    let live=true;
    setCatalog(undefined);setFilter("");setPin("");setBuildError("");
    if (setup && loader!=="vanilla") {
      window.lml!.loaderVersions(setup,loader,reloadBuilds>0)
        .then(data=>{if(live){setCatalog(data);setPin(data.recommended);}})
        .catch(e=>{if(live)setBuildError(String(e));});
    }
    return ()=>{live=false;};
  },[setup,loader,reloadBuilds]);
  const shader=cat==="shader";
  const [javaPath,setJavaPath]=useState("");
  const [memory,setMemory]=useState("");
  const [args,setArgs]=useState("");
  const [limit,setLimit]=useState(40);
  const [showSnapshots,setShowSnapshots]=useState(false);
  const [loadingList,setLoadingList]=useState(false);
  async function reload(){setLoadingList(true);try{setRemote(await listRemoteVersions(true));setManifestError("");}catch(e){setManifestError(String(e));}finally{setLoadingList(false);}}
  const q = query.trim().toLowerCase();

  async function dlRemote(id: string) {
    setDownloadError((previous) => ({ ...previous, [id]: "" }));
    setBusy((b) => ({ ...b, [id]: 0 }));
    try {
      if(loader!=="vanilla" && !selectedBuild) throw Error(t("請選擇載入器版本"));
      if(loader!=="forge" && loader!=="neoforge") await downloadVersion(id);
      const configured=await window.lml!.configureInstance(id,{loader,loaderVersion:selectedBuild?.version,javaPath,memoryMb:memory?Number(memory):null,args,uncapFps});
      actions.importVersion(numberedLabel(loader==="vanilla"?id:id+" · "+loader,configured),loader,configured);
      setSetup("");
      setBusy((b) => ({ ...b, [id]: 1 }));
    } catch (e) {
      setDownloadError((previous) => ({ ...previous, [id]: String(e) }));
      setBusy((b) => { const n = { ...b }; delete n[id]; return n; });
    }
  }

  const remoteList = remote.filter(v=>(showSnapshots || v.type==="release") && (!q || v.id.toLowerCase().includes(q)));
  const versionList = state.versions.filter((v) => !v.installed && (!q || v.label.toLowerCase().includes(q)));

  const packs: Record<Exclude<Cat, "version" | "mod">, PackItem[]> = {
    modpack: state.modpacks,
    resource: state.resourcePacks,
    shader: state.shaders,
    data: state.dataPacks,
  };

  const target=instanceGameVersion((instance?.id.startsWith("imp-")?instance.label:instance?.id) || "1.21.1");
  const [page,setPage]=useState(0), [total,setTotal]=useState(0), [refresh,setRefresh]=useState(0);
  const [library,setLibrary]=useState(true);
  const [fileError,setFileError]=useState("");
  const [filesReady,setFilesReady]=useState(false);
  const [files,setFiles]=useState<string[]>([]);
  const folder=instance?.id.startsWith("imp-")?target:instance?.id || target;
  const loadFiles=()=>{
    setFilesReady(false);
    setFileError("");
    window.lml?.instanceFiles(folder,shader).then(setFiles).catch(e=>setFileError(String(e))).finally(()=>setFilesReady(true));
  };
  const vanilla=instance?.loader==="vanilla";
  useEffect(()=>{if(instance && !vanilla)loadFiles();},[folder,shader,vanilla]);
  const browsing=!instance || (!library && !vanilla);
  const [hits, setHits] = useState<ModHit[]>([]);
  const [selected,setSelected]=useState<ModHit|null>(null);
  const [sort,setSort]=useState("relevance");
  const [onlySaved,setOnlySaved]=useState(false);
  const [saved,setSaved]=useState<ModHit[]>([]);
  useEffect(()=>{window.lml?.readFavorites().then(setSaved).catch(e=>setCatalogStatus(String(e)));},[]);
  async function bookmark(mod:ModHit) {
    try { if(window.lml) setSaved(await window.lml.toggleFavorite(mod)); }
    catch(e){setCatalogStatus(String(e));}
  }
  const [catalogStatus,setCatalogStatus] = useState("");
  const [modStatus,setModStatus] = useState<Record<string,string>>({});
  useEffect(() => {
    if (!browsing || (cat !== "mod" && !shader)) return;
    const controller = new AbortController();
    const key=JSON.stringify([cat,q,target,sort,page,instance?.loader]);
    const cached=catalogCache.get(key);
    if(cached){setHits(cached.hits);setTotal(cached.total);setCatalogStatus(t("快取")+" · "+new Date(cached.time).toLocaleTimeString(document.documentElement.lang));}
    else {setHits([]);setTotal(0);}
    if(!cached)setCatalogStatus(t("正在連接 Modrinth…"));
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({limit:"30",offset:String(page*30),index:sort,query:q, facets:JSON.stringify([[shader?"project_type:shader":"project_type:mod"],[shader?"categories:iris":"categories:"+(instance?.loader && instance.loader!=="vanilla"?instance.loader:"fabric")],["versions:"+target]])});
        const response = await fetch("https://api.modrinth.com/v2/search?"+params,{signal:controller.signal});
        if (!response.ok) throw new Error("HTTP "+response.status);
        const data = await response.json();
        if (!controller.signal.aborted) { catalogCache.set(key,{hits:data.hits,total:data.total_hits,time:Date.now()});setTotal(data.total_hits);setHits(data.hits); setCatalogStatus(data.hits.length ? "Modrinth · "+t("已更新")+" "+new Date().toLocaleTimeString(document.documentElement.lang) : t("沒有相符的模組")); }
      } catch (err) { if (!controller.signal.aborted) setCatalogStatus(String(err)); }
    },250);
    return () => {clearTimeout(timer);controller.abort();};
  },[browsing,cat,q,target,sort,page,refresh,instance?.loader]);
  const [modInstall,setModInstall]=useState(false);
  const [dest,setDest]=useState(folder);
  const [release,setRelease]=useState("");
  const [releases,setReleases]=useState<{id:string;version_number:string;files:{filename:string;primary:boolean}[]}[]>([]);
  const [releaseStatus,setReleaseStatus]=useState("");
  const [writing,setWriting]=useState(false);
  const candidates=state.versions.filter(v=>v.installed && v.loader!=="vanilla" && (!instance || v.id===instance.id));
  const destination=candidates.find(v=>v.id===dest);
  const destVersion=instanceGameVersion((destination?.id.startsWith("imp-")?destination.label:dest));
  const [installedFiles,setInstalledFiles]=useState<string[]>([]);
  const selectedRelease=releases.find(r=>r.id===release);
  const selectedFile=(selectedRelease?.files.find(f=>f.primary)||selectedRelease?.files[0])?.filename;
  const alreadyInstalled=!!selectedFile && installedFiles.includes(selectedFile);
  useEffect(()=>{
    if(!modInstall || !selected)return;
    setInstalledFiles([]);
    if(!destination){setRelease("");setReleases([]);setReleaseStatus("請選擇已安裝模組載入器的實例");return;}
    let active=true;
    window.lml?.instanceFiles(dest.startsWith("imp-")?destVersion:dest,shader).then(files=>{if(active)setInstalledFiles(files);}).catch(()=>{});
    const ctl=new AbortController();
    setRelease("");setReleases([]);setReleaseStatus(t("取得相容版本…"));
    const params=new URLSearchParams({game_versions:JSON.stringify([destVersion]),loaders:JSON.stringify([shader?"iris":destination.loader])});
    fetch("https://api.modrinth.com/v2/project/"+selected.project_id+"/version?"+params,{signal:ctl.signal})
      .then(async r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json();})
      .then(rows=>{if(ctl.signal.aborted)return;rows.sort((a:{date_published:string},b:{date_published:string})=>b.date_published.localeCompare(a.date_published));setReleases(rows);setRelease(rows[0]?.id || "");setReleaseStatus(rows.length?"":t("此實例沒有相容版本"));})
      .catch(e=>{if(!ctl.signal.aborted)setReleaseStatus(String(e));});
    return ()=>{active=false;ctl.abort();};
  },[modInstall,selected,destVersion,dest,shader]);
  async function fetchMod(id:string) {
    setWriting(true);
    try {
      const dir=dest.startsWith("imp-")?destVersion:dest;
      const filename=await window.lml!.downloadMod(id,destVersion,dir,release,shader);
      setModStatus(s=>({...s,[target+"/"+id]:t("已下載至")+" "+dir+" · "+filename}));setInstalledFiles(files=>[...files,filename]);setReleaseStatus("✓ "+t("已安裝"));loadFiles();
    } catch(e){setReleaseStatus(String(e));}finally{setWriting(false);}
  }  const packList = (packs[cat as Exclude<Cat, "version" | "mod">] ?? []).filter(
    (p) => !q || p.name.toLowerCase().includes(q) || p.author.toLowerCase().includes(q)
  );

  const sourceItems = [
    { value: "all", label: "全部来源" },
    { value: "modrinth", label: "Modrinth" },
    { value: "curseforge", label: "CurseForge" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {instance && boost && <Accelerator id={folder} close={()=>setBoost(false)} done={loadFiles}/>}
      {instance && <header className="instance-header">
        <Button onClick={back}>‹ {t("實例管理")}</Button>
        <div className="instance-heading"><span className="instance-icon"><CubeIcon width={27} height={27}/></span><div><h1>{instance.label}</h1><p>Minecraft {target} · {vanilla?t("原版"):instance.loader}</p></div></div>
        <div className="instance-tabs" aria-label={t("實例管理")}>
          <Button aria-pressed={library && !shader} onClick={()=>{setCat("mod");setLibrary(true);setSelected(null);setModInstall(false);setPage(0);}}>{t("已安裝模組")}</Button>
          <Button aria-pressed={!library && !shader} disabled={vanilla} onClick={()=>{setCat("mod");setLibrary(false);setSelected(null);setModInstall(false);setPage(0);}}>{t("探索模組")}</Button>
          <Button aria-pressed={shader} disabled={vanilla} onClick={()=>{setCat("shader");setLibrary(false);setSelected(null);setModInstall(false);setPage(0);}}>{t("探索光影")}</Button>
        </div>
      </header>}
      {instance && !browsing && <section className="mod-browser instance-library">
        <div className="mod-tools"><h2>{t("已安裝模組")}</h2>{!vanilla && <><Button onClick={loadFiles}>{t("重新整理")}</Button><Button onClick={()=>setBoost(true)}>{t("模組加速器")}</Button><Button variant="filled" onClick={()=>setLibrary(false)}>{t("探索模組")}</Button></>}</div>
        {vanilla ? <><p>{t("原版實例請從下載遊戲建立有模組載入器的實例。")}</p><Button variant="filled" onClick={openDownloads}>{t("下載遊戲")}</Button></> : fileError ? <p role="alert">{fileError}</p> : !filesReady ? <p role="status">{t("正在讀取檔案…")}</p> : files.length ? <ul>{files.map(f=><li key={f}>{f}</li>)}</ul> : <p>{t("此實例尚未安裝模組。")}</p>}
      </section>}
      {browsing && !selected && <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        {!instance && <SegmentedControl aria-label={t("下载分类")} items={CATS.filter(c=>c.value!=="mod").map((c) => ({ value: c.value, label: t(c.label) }))} value={cat} onValueChange={(v) => setCat(v as Cat)} />}
        <div style={{ flex: 1, minWidth: 180 }}>
          <SearchField aria-label={t("搜索")} placeholder={t("搜索名称、作者…")} value={query} onValueChange={v=>{setQuery(v);setPage(0);}} />
        </div>
        {!instance && cat !== "mod" && !shader && <Select aria-label={t("下载来源")} items={sourceItems} value={source} onValueChange={setSource} />}
      </div>}

      {cat==="version" && <div className="mod-tools"><Button onClick={reload} disabled={loadingList}>{loadingList?"更新中…":t("重新整理版本")}</Button><label className="check-label"><input className="launcher-check" type="checkbox" checked={showSnapshots} onChange={e=>setShowSnapshots(e.target.checked)}/> {t("包含快照與歷史版本")}</label>{manifestError && <span role="alert">{manifestError}</span>}</div>}
      {setup && <div className="install-shade"><section role="dialog" aria-label={t("安裝遊戲")} className="setup-form"><h2>{t("安裝 Minecraft")} {setup}</h2>
        <label>{t("模組框架")} <Select aria-label={t("模組框架")} value={loader} disabled={busy[setup]!=null} onValueChange={v=>{setReloadBuilds(0);setLoader(v as typeof loader);}} items={[{value:"vanilla",label:t("原版")},{value:"fabric",label:"Fabric Loader"},{value:"quilt",label:"Quilt Loader"},{value:"forge",label:"Forge"},{value:"neoforge",label:"NeoForge"}]}/></label>
        {loader!=="vanilla" && <div className="build-picker">
          <div className="mod-tools"><strong>{t("載入器版本")}</strong><small>{current?.builds.length}</small>
            <Button size="sm" disabled={busy[setup]!=null || (!buildError && !current)} onClick={()=>setReloadBuilds(n=>n+1)}>{t("重新整理")}</Button></div>
          {buildError ? <span role="alert">{buildError}</span> : !current ? <small role="status">{t("讀取版本中…")}</small> : <>
            <input aria-label={t("搜尋版本號")} placeholder={t("搜尋版本號")} value={filter} disabled={busy[setup]!=null}
              onChange={e=>{setFilter(e.target.value);setPin("");}}/>
            {availableBuilds.length ? <Select aria-label={t("載入器版本")} disabled={busy[setup]!=null} value={pin}
              onValueChange={setPin} items={availableBuilds.map(b=>({value:b.version,label:b.version+
                (b.version===current.recommended?" · "+t("建議"):"")+(b.stable?"":" · "+t("測試版"))}))}/> : <small>{t("找不到版本")}</small>}
            {current.stale && <small>{t("無法連線，顯示上次清單")}</small>}
          </>}
        </div>}
        <label>Java <Button onClick={async()=>{const file=await window.lml!.chooseJava();if(file)setJavaPath(file);}}>{javaPath || t("自動選擇 · 瀏覽…")}</Button></label>
        {javaPath && <Button onClick={()=>setJavaPath("")}>{t("使用自動選擇")}</Button>}
        <label>{t("實例記憶體（MB）")}<input type="number" min="512" max="65536" placeholder={t("設定使用的記憶體")} value={memory} onChange={e=>setMemory(e.target.value)}/></label>
        <label className="check-label"><input className="launcher-check" type="checkbox" checked={uncapFps} onChange={e=>setUncapFps(e.target.checked)}/> {t("解除 FPS 上限並關閉垂直同步")}</label><label>{t("額外 JVM 參數")}<textarea value={args} onChange={e=>setArgs(e.target.value)} placeholder={t("選填，每行一個參數")}/></label>
        {downloadError[setup] && <p role="alert">{downloadError[setup]}</p>}
        <div><Button disabled={busy[setup]!=null || (loader!=="vanilla" && !selectedBuild)} onClick={()=>dlRemote(setup)}>{busy[setup]!=null?t("安裝中…"):t("下載並安裝")}</Button> <Button disabled={busy[setup]!=null} onClick={()=>setSetup("")}>{t("取消")}</Button></div>
      </section></div>}
      {cat === "version" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {isDesktop() ? (
            remoteList.slice(0,limit).map((v) => {
              const p = busy[v.id];
              return (
                <Card key={v.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: 14 }}>
                  <Cover hue={v.type === "snapshot" ? 260 : v.type === "beta" ? 30 : 210} label={v.id} icon={<CubeIcon />} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700 }}>{v.id}</div>
                    <div style={{ fontSize: 12.5, opacity: 0.55 }}>{kindLabel(v.type)} · 原版</div>
                    {downloadError[v.id] && <div role="alert">下載失敗，請重試。{downloadError[v.id]}</div>}
                  </div>
                  {p != null && p < 1 ? (
                    <Button size="sm" loading>下载中 {Math.round(p * 100)}%</Button>
                  ) : p === 1 ? (
                    <Button size="sm" icon={<CheckIcon />} onClick={()=>{setBusy(b=>{const next={...b};delete next[v.id];return next;});setSetup(v.id);}}>安裝其他配置</Button>
                  ) : (
                    <Button size="sm" variant="filled" icon={<DownloadIcon />} onClick={() => {setSetup(v.id);setReloadBuilds(0);setUncapFps(false);setLoader("vanilla");setJavaPath("");setMemory("");setArgs("");}}>{t("下载")}</Button>
                  )}
                </Card>
              );
            })
          ) : (
            versionList.map((v) => {
              const task = state.tasks.find((t) => t.title.includes(v.label));
              return (
                <Card key={v.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: 14 }}>
                  <Cover hue={v.kind === "snapshot" ? 260 : v.kind === "beta" ? 30 : 210} label={v.label} icon={<CubeIcon />} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700 }}>{v.label}</div>
                    <div style={{ fontSize: 12.5, opacity: 0.55 }}>
                      {kindLabel(v.kind)} · {v.sizeMb} MB · {v.loader === "vanilla" ? "原版" : v.loader}
                    </div>
                  </div>
                  {task && !task.done ? (
                    <Button size="sm" loading>下载中 {Math.round(task.progress * 100)}%</Button>
                  ) : (
                    <Button size="sm" variant="filled" icon={<DownloadIcon />} onClick={() => actions.installVersion(v.id)}>{t("下载")}</Button>
                  )}
                </Card>
              );
            })
          )}
          {remoteList.length>limit && <Button onClick={()=>setLimit(limit+40)}>{t("顯示更多版本")}</Button>}
          {isDesktop() && remoteList.length === 0 && (
            manifestError ? <p role="alert">無法取得 Mojang 版本清單。{manifestError}</p> :
              remote.length === 0 ? <p role="status">正在載入 Mojang 版本清單…</p> : <Empty />
          )}
          {!isDesktop() && versionList.length === 0 && <Empty />}
        </div>
      )}

      {browsing && (cat === "mod" || shader) && (
        selected ? <ModPage key={selected.project_id} mod={selected} back={()=>{setSelected(null);setModInstall(false);}} action={<div className="mod-tools">
          <Button onClick={()=>bookmark(selected)}>{saved.some(m=>m.project_id===selected.project_id)?t("取消收藏"):t("收藏模組")}</Button>
          <Button onClick={()=>{setDest(candidates.find(v=>v.id===instance?.id)?.id || "");setInstalledFiles([]);setModInstall(true);}}>{t(instance?"選擇相容版本":"選擇實例與模組版本")}</Button>
          {modInstall && <div className="install-shade"><section className="setup-form" role="dialog" aria-label={t(shader?"安裝光影":"安裝模組")}><h2>{selected.title}</h2><label>{t("安裝至實例")}{instance ? <strong>{instance.label} · Minecraft {target} · {instance.loader}</strong> : <Select aria-label={t("安裝至實例")} value={dest} onValueChange={setDest} items={candidates.map(v=>({value:v.id,label:v.label}))}/>}</label><label>{t("相容版本")} <Select aria-label={t("相容版本")} value={release} onValueChange={setRelease} items={releases.map((r,i)=>({value:r.id,label:r.version_number+(i===0?" · "+t("最新相容版"):"")}))}/></label><p>{releaseStatus}</p><div><Button disabled={!release || writing || alreadyInstalled || !destination} onClick={()=>fetchMod(selected.project_id)}>{alreadyInstalled?"✓ "+t("已安裝"):writing?t("下載中…"):t("確認下載")}</Button> <Button disabled={writing} onClick={()=>setModInstall(false)}>{t("取消")}</Button></div></section></div>}
          <span role="status">{modStatus[target+"/"+selected.project_id]}</span>
        </div>}/> : <section className="mod-browser"><h1>{shader?t("探索光影"):t("探索模組")}</h1><div className="mod-tools">
          <span className="catalog-source">Modrinth</span>
          <Button onClick={()=>setRefresh(n=>n+1)}>{t("重新整理")}</Button>
          {!onlySaved && <Select aria-label={t("排序")} value={sort} onValueChange={v=>{setSort(v);setPage(0);}} items={[{value:"relevance",label:t("最相關")},{value:"downloads",label:t("下載最多")},{value:"updated",label:t("最近更新")},{value:"newest",label:t("最新發表")}]}/>}          <Button onClick={()=>setOnlySaved(!onlySaved)}>{onlySaved?t("瀏覽全部"):t("我的收藏")+" ("+saved.length+")"}</Button>
        </div>
        {!onlySaved && total>0 && <div className="mod-tools"><span>{total.toLocaleString()} {t("筆結果")} · {page+1} / {Math.ceil(total/30)}</span><Button disabled={!page} onClick={()=>setPage(page-1)}>{t("上一頁")}</Button><Button disabled={(page+1)*30>=total} onClick={()=>setPage(page+1)}>{t("下一頁")}</Button></div>}
        <p role="status">{onlySaved ? (saved.length?"":t("還沒有收藏模組")) : catalogStatus}</p>
        <div className="mod-grid">{(onlySaved?saved.filter(m=>m.title.toLowerCase().includes(q)):hits).map(m=><button className="mod-tile" key={m.project_id} onClick={()=>setSelected(m)}>
          {m.icon_url && <img src={m.icon_url} loading="lazy" alt=""/>}<small>{m.author}</small><h2>{m.title}</h2><p>{m.description}</p><footer>{formatCount(m.downloads)} {t("次下載")} · {t("查看介紹")} ›</footer>
        </button>)}</div></section>      )}

      {cat !== "version" && cat !== "mod" && !shader && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 14 }}>
          {packList.map((p) => {
            const kind = cat === "modpack" ? "modpacks" : cat === "resource" ? "resourcePacks" : "dataPacks";
            const task = state.tasks.find((t) => t.title.includes(p.name));
            return (
              <Card key={p.id} style={{ display: "flex", gap: 13 }}>
                <Cover hue={p.hue} label={p.name} icon={kindIcon(cat)} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{p.name}</div>
                  <div style={{ fontSize: 12, opacity: 0.55 }}>{p.author} · {mc(p.mcVersion)}</div>
                  <div style={{ fontSize: 12.5, opacity: 0.7, marginTop: 6, lineHeight: 1.5 }}>{p.description}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
                    <Stars rating={p.rating} />
                    <span style={{ fontSize: 12, opacity: 0.55 }}>▼ {formatCount(p.installs)}</span>
                    <div style={{ marginLeft: "auto" }}>
                      {p.installed ? (
                        <Button size="sm" icon={<CheckIcon />}>已安装</Button>
                      ) : task && !task.done ? (
                        <Button size="sm" loading>下载中</Button>
                      ) : (
                        <Button size="sm" variant="filled" icon={<DownloadIcon />} onClick={() => actions.installPack(kind, p)}>{t("下载")}</Button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
          {packList.length === 0 && <Empty />}
        </div>
      )}
    </div>
  );
}

function kindLabel(k: string) {
  return k === "release" ? "正式版" : k === "snapshot" ? "快照版" : k === "beta" ? "测试版" : "远古版";
}
function mc(v: string) { return v.replace(/\.x$/, "+"); }
function kindIcon(cat: Cat) {
  switch (cat) {
    case "modpack": return <GridIcon />;
    case "resource": return <PictureIcon />;
    case "shader": return <SunIcon />;
    default: return <LayersIcon />;
  }
}
function Empty() {
  return <Glass variant="regular" style={{ borderRadius: 18, padding: 32, textAlign: "center", opacity: 0.6 }}>没有匹配的结果，换个关键词试试。</Glass>;
}












import { simplify } from "./simplify";
import { numberedLabel } from "./data/instance";
import { t, useLocale } from "./locale";
import { SkinsView } from "./views/SkinsView";
import { useEffect, useState } from "react";
import { Button, Glass } from "@glisse";
import { actions, useLauncherStore } from "./data/store";
import { useSession } from "./auth";
import {
  PlayIcon, DownloadIcon, CubeIcon, UserIcon, ServerIcon, SettingsIcon, PackageIcon,
  HomeIcon, SyncIcon,
} from "./icons";
import { LoginView } from "./views/LoginView";
import { WizardView } from "./views/WizardView";
import { HomeView } from "./views/HomeView";
import { LaunchView } from "./views/LaunchView";
import { DownloadView } from "./views/DownloadView";
import { VersionsView } from "./views/VersionsView";
import { ModsView } from "./views/ModsView";
import { AccountsView } from "./views/AccountsView";
import { ServersView } from "./views/ServersView";
import { SyncView } from "./views/SyncView";
import { ToolboxView, type ToolboxEffect } from "./views/ToolboxView";
import { UpdatePanel } from "./components/UpdatePanel";
import { SettingsView } from "./views/SettingsView";

export type ViewKey =
  | "home" | "launch" | "download" | "versions" | "mods"
  | "skins" | "accounts" | "servers" | "sync" | "toolbox" | "settings";

const NAV: { key: ViewKey; label: string; icon: React.ReactNode }[] = [
  { key: "home", label: "首页", icon: <HomeIcon /> },
  { key: "launch", label: "启动", icon: <PlayIcon /> },
  { key: "download", label: "下载", icon: <DownloadIcon /> },
  { key: "versions", label: "實例管理", icon: <CubeIcon /> },
  { key: "skins", label: "皮膚管理", icon: <UserIcon /> },
  { key: "accounts", label: "账号", icon: <UserIcon /> },
  { key: "servers", label: "联机", icon: <ServerIcon /> },
  { key: "sync", label: "同步備份", icon: <SyncIcon /> },
  { key: "toolbox", label: "百寶箱", icon: <PackageIcon /> },
  { key: "settings", label: "设置", icon: <SettingsIcon /> },
];

export default function App() {
  const session = useSession();
  const [maximized, setMaximized] = useState(false);
  const desktop = !!window.lml?.windowControl;
  useEffect(() => window.lml?.onWindowMaximized(setMaximized), []);
  const controls = desktop && <div className="window-chrome">
    <div className="window-drag" onDoubleClick={() => window.lml?.windowControl("toggle-maximize")}>
      <span className="window-title">Leo Minecraft</span>
    </div>
    <div className="window-actions">
      <button type="button" aria-label={t("最小化")} title={t("最小化")} onClick={() => window.lml?.windowControl("minimize")}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10"/></svg></button>
      <button type="button" aria-label={t(maximized?"還原視窗":"最大化")} title={t(maximized?"還原視窗":"最大化")} onClick={() => window.lml?.windowControl("toggle-maximize")}><svg viewBox="0 0 16 16" aria-hidden="true">{maximized?<path d="M6 5V3h7v7h-2M3 6h7v7H3z"/>:<path d="M3 3h10v10H3z"/>}</svg></button>
      <button type="button" className="window-close" aria-label={t("關閉視窗")} title={t("關閉視窗")} onClick={() => window.lml?.windowControl("close")}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button>
    </div>
  </div>;
  const [wizardDone, setWizardDone] = useState(() => localStorage.getItem("lml-wizard-v1") === "1");
  const [toolboxEffect, setToolboxEffect] = useState<ToolboxEffect | null>(null);
  const [server,setServer]=useState("");
  const [view, setView] = useState<ViewKey>("home");
  const [websiteInvite,setWebsiteInvite]=useState("");
  useEffect(()=>{
    if(!session || !wizardDone || !window.lml?.relay)return;
    let active=true;
    const look=()=>window.lml!.relay("website-invite").then(invite=>{
      if(active&&invite){setWebsiteInvite(invite);setView("servers");}
    }).catch(()=>{});
    void look();
    const timer=setInterval(look,1000);
    return ()=>{active=false;clearInterval(timer);};
  },[!!session,wizardDone]);

  const state = useLauncherStore();
  const locale=useLocale();
  const [notice,setNotice]=useState<{message:string;kind:string}|null>(null);
  useEffect(()=>{
    let alive=true;
    const load=()=>window.lml?.notice().then(n=>{if(alive)setNotice(n)}).catch(()=>{});
    load();
    const timer=setInterval(load,60000);
    return ()=>{alive=false;clearInterval(timer)};
  },[]);
  const {theme,compactSidebar,reduceMotion}=state.settings;
  useEffect(()=>{
    const root=document.documentElement;
    root.lang=locale;
    root.dataset.motion=reduceMotion?"reduced":"full";
    const mode=matchMedia("(prefers-color-scheme: dark)");
    const apply=()=>{root.dataset.theme=theme==="auto"?(mode.matches?"dark":"light"):theme||"dark";};
    apply();
    mode.addEventListener("change",apply);
    return ()=>mode.removeEventListener("change",apply);
  },[theme,locale,reduceMotion]);
  const pending = state.tasks.filter((t) => !t.done);

  useEffect(()=>{
    window.lml?.discoverInstances().then(rows=>{
      for(const item of rows) if(!state.versions.some(v=>v.id===item.id && v.installed)) {
        actions.importVersion(numberedLabel(item.loader==="vanilla"?item.version:item.version+" · "+item.loader,item.id),item.loader,item.id);
      }
    }).catch(console.warn);
  },[]);
  if (!session) return <><LoginView />{controls}</>;
  if (!wizardDone) return <><WizardView onDone={() => setWizardDone(true)} />{controls}</>;

  return (
    <div className={"launcher-shell"+(compactSidebar?" compact-sidebar":"")} data-toolbox-effect={toolboxEffect ?? undefined}>
      <div data-glisse-backdrop="" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgb(64 120 255 / 0.45), transparent 65%)", top: -160, left: -120 }} />
        <div style={{ position: "absolute", width: 460, height: 460, borderRadius: "50%", background: "radial-gradient(circle, rgb(255 90 160 / 0.35), transparent 65%)", bottom: -140, right: -100 }} />
        <div style={{ position: "absolute", width: 380, height: 380, borderRadius: "50%", background: "radial-gradient(circle, rgb(80 220 180 / 0.28), transparent 65%)", top: "30%", right: "22%" }} />
      </div>

      {controls}
      <div className={desktop?"launcher-layout has-window-controls":"launcher-layout"}>
        <Glass variant="regular" className="launcher-sidebar" style={{ width: compactSidebar?64:216, borderRadius: 23, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="launcher-identity">
            <span className="launcher-mark" aria-hidden="true"><CubeIcon width={22} height={22} /></span>
            <div className="launcher-brand">
              <div style={{ fontWeight: 800, fontSize: 14 }}>Leo Minecraft</div>
              <div style={{ fontSize: 11, opacity: 0.55 }}>Launcher · LML</div>
            </div>
          </div>
          {NAV.map((item) => {
            const active = view === item.key;
            return (
              <Button
                key={item.key}
                onClick={() => {setServer("");setView(item.key)}}
                icon={item.icon}
                className="launcher-nav"
                aria-label={t(item.label)}
                title={t(item.label)}
                aria-current={active ? "page" : undefined}
                style={{
                  justifyContent: compactSidebar?"center":"flex-start",
                  width: "100%",
                  textAlign: "left",
                }}
              >
                {!compactSidebar && t(item.label)}
              </Button>
            );
          })}
          <div className="launcher-activity" style={{ marginTop: "auto", fontSize: 11, opacity: 0.5, padding: "8px 8px 2px" }}>
            {pending.length > 0 ? `正在下载 ${pending.length} 项…` : t("所有任务已完成")}
          </div>
        </Glass>

        <div className="launcher-content">
          {notice && <aside role="status" style={{padding:"11px 16px",margin:"4px 8px 10px",borderRadius:14,background:"rgba(68,157,245,.19)",whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:112,overflow:"auto",flexShrink:0}}>
            <strong>{t(notice.kind)}　</strong>{locale==="zh-CN"?simplify(notice.message):notice.message}
          </aside>}
          <div className="launcher-scroll">
            <div className="view-root">
              {view === "home" && <HomeView onNavigate={setView} />}
              {view === "launch" && <LaunchView onNavigate={setView} server={server} clearServer={()=>setServer("")} />}
              {view === "download" && <DownloadView />}
              {view === "versions" && <VersionsView openDownloads={()=>setView("download")} />}
              {view === "mods" && <ModsView onNavigate={() => setView("download")} />}
              {view === "skins" && <SkinsView />}
              {view === "accounts" && <AccountsView />}
              {view === "servers" && <ServersView websiteInvite={websiteInvite} connect={address=>{setServer(address);setView("launch")}} />}
              {view === "sync" && <SyncView />}
              {view === "toolbox" && <ToolboxView onPrank={setToolboxEffect} />}
              <div hidden={view !== "settings"}><UpdatePanel /></div>
              {view === "settings" && <SettingsView />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}







import { numberedLabel } from "./data/instance";
import { t, useLocale } from "./locale";
import { SkinsView } from "./views/SkinsView";
import { useEffect, useState } from "react";
import { Button, Glass, Toolbar, ToolbarTitle } from "@glisse";
import { actions, useLauncherStore } from "./data/store";
import { useSession } from "./auth";
import {
  PlayIcon, DownloadIcon, CubeIcon, UserIcon, ServerIcon, SettingsIcon, PackageIcon,
  HomeIcon, SyncIcon, GamepadIcon,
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
import { SettingsView } from "./views/SettingsView";

export type ViewKey =
  | "home" | "launch" | "download" | "versions" | "mods"
  | "skins" | "accounts" | "servers" | "sync" | "settings";

const NAV: { key: ViewKey; label: string; icon: React.ReactNode }[] = [
  { key: "home", label: "首页", icon: <HomeIcon /> },
  { key: "launch", label: "启动", icon: <PlayIcon /> },
  { key: "download", label: "下载", icon: <DownloadIcon /> },
  { key: "versions", label: "實例管理", icon: <CubeIcon /> },
  { key: "skins", label: "皮膚管理", icon: <UserIcon /> },
  { key: "accounts", label: "账号", icon: <UserIcon /> },
  { key: "servers", label: "联机", icon: <ServerIcon /> },
  { key: "sync", label: "同步備份", icon: <SyncIcon /> },
  { key: "settings", label: "设置", icon: <SettingsIcon /> },
];

export default function App() {
  const session = useSession();
  const [wizardDone, setWizardDone] = useState(() => localStorage.getItem("lml-wizard-v1") === "1");
  const [view, setView] = useState<ViewKey>("home");
  const state = useLauncherStore();
  const locale=useLocale();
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
  if (!session) return <LoginView />;
  if (!wizardDone) return <WizardView onDone={() => setWizardDone(true)} />;

  return (
    <div className={"launcher-shell"+(compactSidebar?" compact-sidebar":"")}>
      <div data-glisse-backdrop="" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgb(64 120 255 / 0.45), transparent 65%)", top: -160, left: -120 }} />
        <div style={{ position: "absolute", width: 460, height: 460, borderRadius: "50%", background: "radial-gradient(circle, rgb(255 90 160 / 0.35), transparent 65%)", bottom: -140, right: -100 }} />
        <div style={{ position: "absolute", width: 380, height: 380, borderRadius: "50%", background: "radial-gradient(circle, rgb(80 220 180 / 0.28), transparent 65%)", top: "30%", right: "22%" }} />
      </div>

      <div style={{ position: "relative", display: "flex", height: "100%", padding: 16, gap: 16 }}>
        <Glass variant="regular" className="launcher-sidebar" style={{ width: compactSidebar?64:216, borderRadius: 23, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px 14px" }}>
            <div style={{ width: 38, height: 38, borderRadius: 12, background: "linear-gradient(135deg,#38bdf8,#818cf8)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <GamepadIcon width={20} height={20} />
            </div>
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
                onClick={() => setView(item.key)}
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

        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Toolbar
            aria-label={t("启动器工具栏")}
            items={[
              [<ToolbarTitle key="t" title={t(NAV.find((n) => n.key === view)?.label ?? "")} />],
              "spacer",
              ...(pending.length > 0
                ? [[{ label: `下载中 ${pending.length}`, icon: <DownloadIcon />, pressed: true }]]
                : []),
            ]}
          />
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 4 }}>
            <div className="view-root">
              {view === "home" && <HomeView onNavigate={setView} />}
              {view === "launch" && <LaunchView onNavigate={setView} />}
              {view === "download" && <DownloadView />}
              {view === "versions" && <VersionsView />}
              {view === "mods" && <ModsView onNavigate={() => setView("download")} />}
              {view === "skins" && <SkinsView />}
              {view === "accounts" && <AccountsView />}
              {view === "servers" && <ServersView />}
              {view === "sync" && <SyncView />}
              {view === "settings" && <SettingsView />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}







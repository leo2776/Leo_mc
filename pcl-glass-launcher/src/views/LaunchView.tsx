import {configuredWorld} from "../components/WorldSavePanel";
import {useSession} from "../auth";
import {relayPathLabel,useRelayStatus} from "../relayStatus";
import { t } from "../locale";
import { useEffect, useRef, useState } from "react";
import { Button, Progress, Select, Slider, Spinner } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Avatar } from "../components/ui";
import { PlayIcon, CubeIcon, DownloadIcon, CoffeeIcon } from "../icons";
import {
  isDesktop, getJavaState, launchVersion, onLaunchLog, onLaunchExit, onDownloadProgress, onJavaProgress,
  type JavaState,
} from "../host";
import type { ViewKey } from "../App";

export function LaunchView({ onNavigate, server,clearServer }: {server:string;clearServer:()=>void; onNavigate: (v: ViewKey) => void }) {
  const session=useSession();
  const {guestPath} = useRelayStatus();
  const state = useLauncherStore();
  const installed = state.versions.filter((v) => v.installed);
  const account = state.accounts.find((a) => a.selected) ?? state.accounts[0];
  const [versionId, setVersionId] = useState(installed[0]?.id ?? "");
  const [launching, setLaunching] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [java, setJava] = useState<JavaState | null>(null);

  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!installed.some((v) => v.id === versionId) && installed[0]) setVersionId(installed[0].id);
  }, [installed, versionId]);

  useEffect(() => {
    getJavaState().then(setJava);
    const offLog = onLaunchLog((d) => setLog((l) => [...l.slice(-299), d.line].join("\n").slice(-32768).split("\n").slice(-300)));
    const offExit = onLaunchExit((d) => {
      setLaunching(false);
      setLog((l) => [...l, `进程退出，代码 ${d.code ?? "未知"}`]);
    });
    const offDl = onDownloadProgress((d) => setLog((l) => [...l.slice(-299), `[下载] ${d.stage} ${Math.round(d.progress * 100)}%`]));
    const offJava = onJavaProgress((d) => {
      setJava((j) => ({ ...(j ?? { available: false, source: "none", path: null, downloading: true, progress: 0 }), downloading: true, progress: d.progress }));
    });
    return () => {
      offLog?.(); offExit?.(); offDl?.(); offJava?.();
    };
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  const version = installed.find((v) => v.id === versionId);

  async function start() {
    if (launching) return;
    if (!isDesktop()) {
      setLog(["当前为网页演示环境，无法拉起本地游戏；请下载桌面客户端后启动。"]);
      return;
    }
    if (!version || !account) {
      setLog((l) => [...l, "请先选择版本并添加游戏账号。"]);
      return;
    }
    setLaunching(true);
    setLog(["— 启动会话 —"]);
    try {
      await launchVersion(version.id.startsWith("imp-") ? version.label : version.id, {
        server,username: account.username,
        uuid: account.type === "microsoft" ? account.uuid : undefined,
        type: account.type,
        memoryMb: state.settings.autoMemory?undefined:state.settings.memoryMb,
      },configuredWorld(session));
    } catch (e) {
      setLog((l) => [...l, `✕ ${e instanceof Error ? e.message : "启动失败"}`]);
      setLaunching(false);
    }
  }

  const javaLabel = !java
    ? "检测 Java 环境…"
    : java.available
      ? java.source === "portable"
        ? "便携 Java 已就绪"
        : "系统 Java 已就绪"
      : "未检测到 Java，启动时将自动下载便携版";

  return (
    <main className="play-page">
      <header className="play-heading">
        <h1>{t("遊玩 Minecraft")}</h1>
        <button type="button" className="play-account" onClick={() => onNavigate("accounts")}>
          <Avatar name={account?.username ?? "?"} hue={account?.hue ?? 0} size={32} />
          <span>{account?.username ?? t("帳號")}<small>{t(account?.type === "microsoft" ? "Microsoft 帳號" : "離線模式")}</small></span>
        </button>
      </header>

      <div className="play-columns">
        <div className="play-primary">
          {server&&<div className="play-panel" style={{overflowWrap:"anywhere"}}>啟動後連線至 {server}　{server.startsWith("127.0.0.1:") && guestPath && <span aria-live="polite">{relayPathLabel[guestPath]}　</span>}<Button onClick={clearServer}>取消連線</Button></div>}
          <section className="play-panel play-instance">
            <span className="instance-icon"><CubeIcon width={25} height={25}/></span>
            <div className="play-instance-copy"><h2>{version?.label ?? t("選擇實例")}</h2><p>{version?.loader === "vanilla" ? t("原版") : version?.loader}</p></div>
            {installed.length > 0
              ? <Select aria-label={t("選擇實例")} value={versionId} onValueChange={setVersionId}
                  items={installed.map(v => ({value:v.id,label:v.label}))}/>
              : <Button onClick={() => onNavigate("download")}>{t("下載遊戲")}</Button>}
          </section>

          <Button className="play-start" variant="filled" loading={launching} disabled={!version || !account} icon={<PlayIcon />} onClick={start}>
            {t(launching ? "啟動工作進行中…" : "開始遊玩")}
          </Button>

          <section className="play-panel play-log">
            <div className="play-section-heading"><h2>{t("遊戲輸出")}</h2>
              {log.length > 0 && <Button size="sm" onClick={() => navigator.clipboard.writeText(log.join("\n")).catch(console.warn)}>{t("複製")}</Button>}
            </div>
            <div ref={logRef} className="play-log-lines">
              {log.length ? log.map((line, i) => <div key={i}>{line}</div>) : t("啟動後會在這裡顯示遊戲輸出。")}
            </div>
          </section>
        </div>

        <aside className="play-secondary">
          <section className="play-panel">
            <h2>{t("執行環境")}</h2>
            <div className="play-java"><CoffeeIcon width={17} height={17}/><div>{t(javaLabel)}{java?.path && <small>{java.path}</small>}</div></div>
            {java?.downloading && <Progress aria-label="Java" value={java.progress}/>}
            <div className="play-memory">
              <div className="play-section-heading"><span>{t("内存分配")}</span><strong>{state.settings.autoMemory ? t("自動") : state.settings.memoryMb+" MB"}</strong></div>
              <label className="check-label"><input className="launcher-check" type="checkbox" checked={!!state.settings.autoMemory} onChange={e => actions.updateSettings({autoMemory:e.target.checked})}/> {t("依可用記憶體自動分配")}</label>
              {!state.settings.autoMemory && <Slider aria-label={t("内存分配")} min={512} max={16384} step={512}
                value={state.settings.memoryMb} onValueChange={memoryMb => actions.updateSettings({memoryMb})}/>}
            </div>
          </section>

          <section className="play-panel play-downloads">
            <div className="play-section-heading">
              <h2>{t("下載紀錄")}</h2>
              {state.tasks.some(task => task.done) && <Button size="sm" onClick={actions.clearFinishedTasks}>{t("清除已完成")}</Button>}
            </div>
            {state.tasks.length === 0 && <p>{t("目前沒有下載紀錄。")}</p>}
            {state.tasks.map(task => (
              <div className="play-task" key={task.id}>
                <div className="play-task-line">
                  {task.done ? <DownloadIcon width={15} height={15}/> : <Spinner size="sm" aria-label={t("下載中…")}/>}
                  <span>{task.title}</span>
                  <small>{task.done ? t("已完成") : Math.round(task.progress * 100)+"%"}</small>
                </div>
                {!task.done && <Progress aria-label={task.title} value={task.progress}/>}
              </div>
            ))}
          </section>
        </aside>
      </div>
    </main>
  );
}

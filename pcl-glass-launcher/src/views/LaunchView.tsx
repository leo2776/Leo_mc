import { t } from "../locale";
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Glass, Progress, Select, Slider, Spinner } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Avatar, Card, SectionTitle } from "../components/ui";
import { PlayIcon, ServerIcon, AlertIcon, DownloadIcon, CoffeeIcon } from "../icons";
import {
  isDesktop, getJavaState, launchVersion, onLaunchLog, onLaunchExit, onDownloadProgress, onJavaProgress,
  type JavaState,
} from "../host";
import type { ViewKey } from "../App";

export function LaunchView({ onNavigate }: { onNavigate: (v: ViewKey) => void }) {
  const state = useLauncherStore();
  const installed = state.versions.filter((v) => v.installed);
  const account = state.accounts.find((a) => a.selected) ?? state.accounts[0];
  const [versionId, setVersionId] = useState(installed[0]?.id ?? "");
  const [launching, setLaunching] = useState(false);
  const [log, setLog] = useState<string[]>(["欢迎使用 Leo Minecraft Launcher，选择版本后点击启动。"]);
  const [java, setJava] = useState<JavaState | null>(null);
  const [crashOpen, setCrashOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!installed.some((v) => v.id === versionId) && installed[0]) setVersionId(installed[0].id);
  }, [installed, versionId]);

  useEffect(() => {
    getJavaState().then(setJava);
    const offLog = onLaunchLog((d) => setLog((l) => [...l.slice(-299), d.line]));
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
        username: account.username,
        uuid: account.type === "microsoft" ? account.uuid : undefined,
        type: account.type,
        memoryMb: state.settings.autoMemory?undefined:state.settings.memoryMb,
      });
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
    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16, alignItems: "start" }}>
      <Card style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Avatar name={account?.username ?? "?"} hue={account?.hue ?? 0} size={64} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{account?.username ?? "未登录"}</div>
            <div style={{ fontSize: 13, opacity: 0.6 }}>
              {account?.type === "microsoft" ? "微软正版账号" : "离线模式"}
            </div>
          </div>
          <div style={{ marginLeft: "auto" }}>
            <Button onClick={() => onNavigate("accounts")}>管理账号</Button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontSize: 13, opacity: 0.65 }}>游戏版本</label>
          <Select
            aria-label="游戏版本"
            value={versionId}
            onValueChange={setVersionId}
            items={installed.map((v) => ({ value: v.id, label: `${v.label}${v.isDefault ? " · 默认" : ""}` }))}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, opacity: 0.65 }}>
            <span>{t("内存分配")}</span>
            <span style={{ fontWeight: 700, opacity: 1 }}>{state.settings.memoryMb} MB</span>
          </div>
          <label><input type="checkbox" checked={!!state.settings.autoMemory} onChange={e=>actions.updateSettings({autoMemory:e.target.checked})}/> 依可用記憶體自動分配</label>
          {!state.settings.autoMemory && <Slider
            aria-label={t("内存分配")}
            min={512}
            max={16384}
            step={512}
            value={state.settings.memoryMb}
            onValueChange={(mb) => actions.updateSettings({ memoryMb: mb })}
          />}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, opacity: 0.7 }}>
          <CoffeeIcon width={16} height={16} />
          {javaLabel}
          {java?.downloading && <Progress aria-label="Java 下载" value={java.progress} style={{ flex: 1 }} />}
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
          <Button variant="filled" loading={launching} icon={<PlayIcon />} onClick={start} style={{ flex: 1, height: 48, fontSize: 16 }}>
            {launching ? "正在启动…" : "启动游戏"}
          </Button>
          <Button icon={<AlertIcon />} aria-label="崩溃分析" onClick={() => setCrashOpen(true)} />
        </div>

        <div ref={logRef} style={{ maxHeight: 180, overflowY: "auto", borderRadius: 14, background: "rgb(0 0 0 / 0.28)", padding: 12, fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.7 }}>
          {log.map((line, i) => (
            <div key={i} style={{ opacity: line.startsWith("✕") ? 0.95 : 0.7 }}>{line}</div>
          ))}
        </div>
      </Card>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Card>
          <SectionTitle title="下载任务" sub={`${state.tasks.filter((t) => t.done).length} 已完成 / 共 ${state.tasks.length}`}
            action={state.tasks.some((t) => t.done) ? <Button size="sm" onClick={actions.clearFinishedTasks}>清理</Button> : undefined} />
          {state.tasks.length === 0 && <div style={{ fontSize: 13, opacity: 0.55, padding: 8 }}>暂无任务，去下载页面获取版本与模组。</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {state.tasks.map((t) => (
              <div key={t.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {t.done ? <DownloadIcon width={14} height={14} /> : <Spinner size="sm" aria-label="下载中" />}
                    {t.title}
                  </span>
                  <span style={{ opacity: 0.6 }}>{t.done ? "完成" : `${Math.round(t.progress * 100)}%`}</span>
                </div>
                <Progress aria-label={t.title} value={t.progress} />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <SectionTitle title="快捷服务器" sub={`${state.servers.length} 台`}
            action={<Button size="sm" onClick={() => onNavigate("servers")}>管理</Button>} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {state.servers.slice(0, 3).map((s) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <ServerIcon width={18} height={18} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{s.name}</div>
                  <div style={{ fontSize: 12, opacity: 0.55 }}>{s.address}</div>
                </div>
                <div style={{ marginLeft: "auto", fontSize: 12, opacity: 0.6 }}>{s.ping} ms</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Dialog
        open={crashOpen}
        onOpenChange={setCrashOpen}
        title="崩溃分析"
        description="若游戏退出异常，上方日志面板会记录进程输出，可复制供社区排查。"
        actions={<><Button onClick={() => setCrashOpen(false)}>关闭</Button><Button variant="filled" onClick={() => setCrashOpen(false)}>复制日志</Button></>}
      />
    </div>
  );
}




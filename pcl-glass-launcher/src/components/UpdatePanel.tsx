import { useEffect, useState } from "react";
import { Button, Progress } from "@glisse";
import { t } from "../locale";

export function UpdatePanel() {
  const host = window.lml;
  const [info, setInfo] = useState<Awaited<ReturnType<NonNullable<typeof host>["checkUpdate"]>>>();
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"checking" | "idle" | "downloading" | "ready" | "restarting">("checking");
  const [error, setError] = useState("");

  async function check() {
    setPhase("checking");
    setError("");
    try { setInfo(await host!.checkUpdate()); }
    catch (cause) { setError(String(cause)); }
    finally { setPhase("idle"); }
  }

  useEffect(() => {
    if (!host) return;
    void check();
    return host.onUpdateProgress(setProgress);
  }, [host]);

  async function download() {
    setError("");
    setProgress(0);
    setPhase("downloading");
    try { await host!.downloadUpdate(); setPhase("ready"); }
    catch (cause) {
      console.warn("Launcher update download failed", cause);
      setError("更新未完成。請重試，或從 GitHub 下載。");
      setPhase("idle");
    }
  }

  async function restart() {
    setPhase("restarting");
    try { await host!.restartUpdate(); }
    catch (cause) { setError(String(cause)); setPhase("ready"); }
  }

  if (!host) return null;
  const busy = phase === "checking" || phase === "downloading" || phase === "restarting";
  return <section className="play-panel update-panel" aria-label={t("啟動器更新")}>
    <h2>{t("啟動器更新")}{info && " · "+info.current}</h2>
    <p role="status">{phase === "checking" ? t("正在檢查更新…") : phase === "ready" ? t("更新已驗證") :
      phase === "downloading" ? t("下載中…")+" "+progress+"%" : info?.available ? t("可下載版本")+" "+info.available :
      info?.supported ? t("目前已是最新版") : info ? t("更新功能適用於 Windows 便攜版") : ""}</p>
    {phase === "downloading" && <Progress aria-label={t("啟動器更新")} value={progress/100}/>}
    {error && <p role="alert">{t(error)} {error === "更新未完成。請重試，或從 GitHub 下載。" &&
      <a href="https://github.com/leo2776/Leo_mc/releases/latest" target="_blank" rel="noreferrer">GitHub Releases ↗</a>}</p>}
    <div className="update-actions">
      {phase === "ready" || phase === "restarting" ? <Button variant="filled" disabled={busy} onClick={restart}>{t("重新啟動以更新")}</Button> :
        <><Button disabled={busy} onClick={check}>{t("檢查更新")}</Button>
          {info?.available && <Button variant="filled" disabled={busy} onClick={download}>{t("下載更新")}</Button>}</>}
    </div>
  </section>;
}

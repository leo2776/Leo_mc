import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Dialog } from "@glisse";
import { t, useLocale } from "../locale";

function dailyScore(date: Date) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
  let hash = 2166136261;
  for (const digit of day) hash = Math.imul(hash ^ digit.charCodeAt(0), 16777619);
  return (hash >>> 0) % 101;
}

export type ToolboxEffect = "shrink" | "grow" | "color" | "yellow";

const prankEvents = ["shrink", "grow", "color", "blue", "logo"] as const;

export function ToolboxView({ onPrank }: { onPrank: (effect: ToolboxEffect) => void }) {
  const locale = useLocale();
  const [date, setDate] = useState<Date | null>(null);
  const [prank, setPrank] = useState(false);
  const [logoVisible, setLogoVisible] = useState(false);
  const [logoClicks, setLogoClicks] = useState(0);
  const [yellowUnlocked, setYellowUnlocked] = useState(() => localStorage.getItem("leo.toolbox.yellow") === "1");
  const [blueScreen, setBlueScreen] = useState(false);
  const [blueProgress, setBlueProgress] = useState(0);
  const blueDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!blueScreen) return;
    const dialog = blueDialog.current!;
    const started = performance.now();
    dialog.showModal();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      setBlueProgress(Math.min(100, Math.floor(elapsed / 55)));
      if (elapsed >= 7800) setBlueScreen(false);
    }, 100);
    return () => {
      window.clearInterval(timer);
      dialog.close();
    };
  }, [blueScreen]);

  function confirmPrank() {
    setPrank(false);
    const event = prankEvents[Math.floor(Math.random() * prankEvents.length)];
    setLogoVisible(event === "logo");
    if (event === "blue") {
      setBlueProgress(0);
      setBlueScreen(true);
    } else if (event !== "logo") {
      onPrank(event);
    }
  }

  function clickLogo() {
    const clicks = logoClicks + 1;
    setLogoClicks(clicks);
    if (!yellowUnlocked && clicks < 75) return;
    setYellowUnlocked(true);
    localStorage.setItem("leo.toolbox.yellow", "1");
    setLogoVisible(false);
    onPrank("yellow");
  }

  return <main className="play-page toolbox-page">
    <header className="play-heading"><h1>{t("百寶箱")}</h1></header>
    <div className="toolbox-grid">
      <section className="play-panel toolbox-tool">
        <h2>{t("今日人品")}</h2>
        <p>{t("每天一個分數，依本機日期更新。")}</p>
        <div className="toolbox-result" aria-live="polite">
          {date && <><strong>{dailyScore(date)}<small> / 100</small></strong><span>{date.toLocaleDateString(locale)}</span></>}
        </div>
        <Button variant="filled" onClick={() => setDate(new Date())}>{t("查看今日人品")}</Button>
      </section>
      <section className="play-panel toolbox-tool">
        <h2>{t("千萬別點")}</h2>
        <Button onClick={() => setPrank(true)}>{t("千萬別點")}</Button>
      </section>
    </div>
    {logoVisible && createPortal(
      <div className="toolbox-random-logo">
        <Button onClick={clickLogo}><span key={logoClicks} className={logoClicks ? "toolbox-logo-tap" : undefined}>LML</span></Button>
        <span role="status">{logoClicks === 5 ? t("你還在點啊？") : logoClicks === 25 ? t("還有一點路。") : logoClicks === 50 ? t("快到了。") : ""}</span>
      </div>, document.body,
    )}
    <dialog ref={blueDialog} className="toolbox-blue-screen" aria-label={t("模擬藍屏")}
      onCancel={event => { event.preventDefault(); setBlueScreen(false); }}>
      <div className="toolbox-blue-content">
        <div className="toolbox-blue-face" aria-hidden="true">:(</div>
        <h2>{t("啟動器遇到了一點小狀況。")}</h2>
        <p>{t("正在整理提示訊息…")} {blueProgress}%</p>
        <code>LEO_LAUNCHER_HINTS_OVERFLOW</code>
      </div>
      <button type="button" className="toolbox-blue-exit" onClick={() => setBlueScreen(false)}>{t("離開模擬")} · Esc</button>
    </dialog>
    <Dialog open={prank} onOpenChange={setPrank}
      title={t("最後警告")}
      actions={<>
        <Button onClick={confirmPrank}>{t("確定")}</Button>
        <Button onClick={confirmPrank}>{t("確定")}</Button>
        <Button onClick={confirmPrank}>{t("確定")}</Button>
      </>} />
  </main>;
}

import { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "@glisse";
import { t, useLocale } from "../locale";

function dailyScore(date: Date) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
  let hash = 2166136261;
  for (const digit of day) hash = Math.imul(hash ^ digit.charCodeAt(0), 16777619);
  return (hash >>> 0) % 101;
}

export type ToolboxEffect = "shrink" | "grow" | "color" | "yellow";

export function ToolboxView({ onPrank }: { onPrank: (effect: ToolboxEffect) => void }) {
  const locale = useLocale();
  const [date, setDate] = useState<Date | null>(null);
  const [prank, setPrank] = useState(false);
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

  function clickLogo() {
    const clicks = logoClicks + 1;
    setLogoClicks(clicks);
    if (clicks !== 75 || yellowUnlocked) return;
    setYellowUnlocked(true);
    localStorage.setItem("leo.toolbox.yellow", "1");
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
      <section className="play-panel toolbox-tool">
        <h2>{t("初代 PCL 彩蛋")}</h2>
        <Button onClick={clickLogo}><span key={logoClicks} className={logoClicks ? "toolbox-logo-tap" : undefined}>PCL</span></Button>
        <span role="status">{logoClicks === 5 ? t("你還在點啊？") : logoClicks === 25 ? t("還有一點路。") : logoClicks === 50 ? t("快到了。") : ""}</span>
        {yellowUnlocked && <Button onClick={() => onPrank("yellow")}>{t("混亂黃")}</Button>}
        <Button onClick={() => { setBlueProgress(0); setBlueScreen(true); }}>{t("模擬藍屏")}</Button>
      </section>
    </div>
    <footer className="toolbox-credit">{t("初代彩蛋參考")} <a href="https://github.com/LTCatt/PCL1/tree/27e55fe" target="_blank" rel="noreferrer">PCL1 · LTCatt</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></footer>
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
        <Button onClick={() => { setPrank(false); onPrank("shrink"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("grow"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("color"); }}>{t("確定")}</Button>
      </>} />
  </main>;
}

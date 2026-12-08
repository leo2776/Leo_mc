import { useState } from "react";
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
        <Button onClick={() => setBlueScreen(true)}>{t("模擬藍屏")}</Button>
      </section>
    </div>
    <footer className="toolbox-credit">{t("初代彩蛋參考")} <a href="https://github.com/LTCatt/PCL1/tree/27e55fe" target="_blank" rel="noreferrer">PCL1 · LTCatt</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></footer>
    <Dialog open={blueScreen} onOpenChange={setBlueScreen} className="toolbox-blue-screen"
      title={t("模擬藍屏")} description={t("這是啟動器裡的彩蛋。")}
      actions={<Button onClick={() => setBlueScreen(false)}>{t("關閉")}</Button>}>
      <div className="toolbox-blue-meter" aria-hidden="true"><span /></div>
    </Dialog>
    <Dialog open={prank} onOpenChange={setPrank}
      title={t("最後警告")}
      actions={<>
        <Button onClick={() => { setPrank(false); onPrank("shrink"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("grow"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("color"); }}>{t("確定")}</Button>
      </>} />
  </main>;
}

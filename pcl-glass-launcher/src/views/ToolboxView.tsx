import { useState } from "react";
import { Button, Dialog } from "@glisse";
import { t, useLocale } from "../locale";

function dailyScore(date: Date) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
  let hash = 2166136261;
  for (const digit of day) hash = Math.imul(hash ^ digit.charCodeAt(0), 16777619);
  return (hash >>> 0) % 101;
}

export function ToolboxView() {
  const locale = useLocale();
  const [date, setDate] = useState<Date | null>(null);
  const [prank, setPrank] = useState(false);
  const [effect, setEffect] = useState<"shrink" | "grow" | "elastic" | null>(null);

  return <main className="play-page toolbox-page" data-prank={effect ?? undefined} onAnimationEnd={event => { if (event.target === event.currentTarget) setEffect(null); }}>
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
        <Button onClick={() => { setEffect(null); setPrank(true); }}>{t("千萬別點")}</Button>
      </section>
    </div>
    <Dialog open={prank} onOpenChange={setPrank}
      title={t("最後警告")}
      description={t("按下確定後，百寶箱的畫面會突然變大或變小。")}
      actions={<>
        <Button onClick={() => { setPrank(false); setEffect("shrink"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); setEffect("grow"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); setEffect("elastic"); }}>{t("確定")}</Button>
      </>} />
  </main>;
}

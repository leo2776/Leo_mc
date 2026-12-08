import { useState } from "react";
import { Button, Dialog } from "@glisse";
import { t, useLocale } from "../locale";

function dailyScore(date: Date) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
  let hash = 2166136261;
  for (const digit of day) hash = Math.imul(hash ^ digit.charCodeAt(0), 16777619);
  return (hash >>> 0) % 101;
}

export type ToolboxEffect = "shrink" | "grow" | "color";

export function ToolboxView({ onPrank }: { onPrank: (effect: ToolboxEffect) => void }) {
  const locale = useLocale();
  const [date, setDate] = useState<Date | null>(null);
  const [prank, setPrank] = useState(false);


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
    <Dialog open={prank} onOpenChange={setPrank}
      title={t("最後警告")}
      description={t("因為按下這個按鈕而遇到的怪事，恕不受理。確定要繼續嗎？")}
      actions={<>
        <Button onClick={() => { setPrank(false); onPrank("shrink"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("grow"); }}>{t("確定")}</Button>
        <Button onClick={() => { setPrank(false); onPrank("color"); }}>{t("確定")}</Button>
      </>} />
  </main>;
}

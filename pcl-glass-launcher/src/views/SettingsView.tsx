import {ContributionPanel} from "../components/ContributionPanel";
import { languages, setLocale, t, useLocale, type Locale } from "../locale";

import { Button, Dialog, Glass, Input, SegmentedControl, Select, Slider, Stepper, Switch } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, SectionTitle } from "../components/ui";
import { FolderIcon, AlertIcon } from "../icons";
import { useState } from "react";

const SOURCES = [
  { value: "mirror-bmcl", label: "BMCLAPI 镜像（国内推荐）" },
  { value: "mirror-mcbbs", label: "MCBBS 镜像" },
  { value: "official", label: "Minecraft 官方源" },
  { value: "modrinth", label: "Modrinth" },
];

function Row({ label, desc, control }: { label: string; desc?: string; control: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 0" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{label}</div>
        {desc && <div style={{ fontSize: 12.5, opacity: 0.55, marginTop: 2 }}>{desc}</div>}
      </div>
      <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>{control}</div>
    </div>
  );
}

export function SettingsView() {
  const { settings } = useLauncherStore();
  const [resetOpen, setResetOpen] = useState(false);

  const locale=useLocale();

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, alignItems: "start" }}>
      <ContributionPanel />
      <Card>
        <SectionTitle title={t("Java 与内存")} sub={t("按游戏版本自动匹配 8 / 17 / 21")} />
        <Row label={t("自动检测 Java")} desc="由启动器识别并绑定最合适的运行环境"
          control={<Switch aria-label={t("自动检测 Java")} checked={settings.javaAuto} onCheckedChange={(v) => actions.updateSettings({ javaAuto: v })} />} />
        {!settings.javaAuto && (
          <Row label={t("Java 路径")} control={<Input aria-label={t("Java 路径")} placeholder="C:\\Java\\jdk-17\\bin\\javaw.exe" value={settings.javaPath} onValueChange={(v) => actions.updateSettings({ javaPath: v })} />} />
        )}
        <div style={{ padding: "10px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span>{t("内存分配")}</span><span style={{ fontWeight: 700 }}>{settings.memoryMb} MB</span>
          </div>
          <Slider aria-label={t("内存分配")} min={512} max={16384} step={512} value={settings.memoryMb} onValueChange={(mb) => actions.updateSettings({ memoryMb: mb })} />
        </div>
        <Row label={t("JVM 启动参数")} desc="追加在内存参数之后"
          control={<Input aria-label="JVM 参数" style={{ width: 260 }} value={settings.jvmArgs} onValueChange={(v) => actions.updateSettings({ jvmArgs: v })} />} />
        <Glass variant="regular" style={{ borderRadius: 14, padding: 12, fontSize: 12.5, opacity: 0.7, marginTop: 6 }}>
          {settings.memoryMb >= 8192 ? "内存充足，可流畅运行大型整合包。" : settings.memoryMb >= 4096 ? "内存适中，适合中型模组与光影。" : "内存偏低，大型整合包可能卡顿。"}
        </Glass>
      </Card>

      <Card>
        <SectionTitle title={t("下载与版本")} />
        <Row label={t("下载源")} control={<Select aria-label={t("下载源")} items={SOURCES} value={settings.downloadSource} onValueChange={(v) => actions.updateSettings({ downloadSource: v })} />} />
        <Row label={t("版本隔离")} desc="每个版本使用独立的 mods、config 与存档目录"
          control={<Switch aria-label={t("版本隔离")} checked={settings.versionIsolation} onCheckedChange={(v) => actions.updateSettings({ versionIsolation: v })} />} />
        <Row label={t("显示启动器新闻")} desc="在主页展示版本更新与社区动态"
          control={<Switch aria-label="显示新闻" checked={settings.showNews} onCheckedChange={(v) => actions.updateSettings({ showNews: v })} />} />
      </Card>

      <Card>
        <SectionTitle title={t("游戏窗口")} />
        <Row label={t("全屏启动")} control={<Switch aria-label="全屏" checked={settings.fullscreen} onCheckedChange={(v) => actions.updateSettings({ fullscreen: v })} />} />
        <Row label={t("窗口宽度")} control={<Stepper aria-label={t("窗口宽度")} min={640} max={3840} step={80} value={settings.windowWidth} onValueChange={(n) => actions.updateSettings({ windowWidth: n })} />} />
        <Row label={t("窗口高度")} control={<Stepper aria-label={t("窗口高度")} min={480} max={2160} step={80} value={settings.windowHeight} onValueChange={(n) => actions.updateSettings({ windowHeight: n })} />} />
        <Row label={t("启动后关闭启动器")} desc="进入游戏后自动最小化或退出启动器"
          control={<Switch aria-label="启动后关闭" checked={settings.closeOnLaunch} onCheckedChange={(v) => actions.updateSettings({ closeOnLaunch: v })} />} />
      </Card>

      <Card>
        <SectionTitle title={t("外观与界面")} />
        <Row label={t("语系")} control={<Select aria-label={t("语系")} value={locale} items={languages} onValueChange={value=>setLocale(value as Locale)} />} />
        <Row label={t("精簡側欄")} control={<Switch aria-label={t("精簡側欄")} checked={!!settings.compactSidebar} onCheckedChange={value=>actions.updateSettings({compactSidebar:value})} />} />
        <Row label={t("減少動態效果")} control={<Switch aria-label={t("減少動態效果")} checked={!!settings.reduceMotion} onCheckedChange={value=>actions.updateSettings({reduceMotion:value})} />} />
        <Row label={t("主题外观")} control={
          <SegmentedControl aria-label={t("主题")} items={[{ value: "dark", label: t("深色") }, { value: "light", label: t("浅色") }, { value: "auto", label: t("跟随系统") }]} value={settings.theme} onValueChange={(v) => actions.updateSettings({ theme: v as typeof settings.theme })} />
        } />
        <Row label={t("背景音乐")} desc="在主界面循环播放环境音乐"
          control={<Switch aria-label={t("背景音乐")} checked={settings.backgroundMusic} onCheckedChange={(v) => actions.updateSettings({ backgroundMusic: v })} />} />
        <Row label={t("清空本地配置")} desc="恢复默认设置，保留已安装版本列表"
          control={<Button destructive icon={<AlertIcon />} onClick={() => setResetOpen(true)}>{t("重置")}</Button>} />
        <Glass variant="regular" style={{ borderRadius: 14, padding: 12, fontSize: 12.5, opacity: 0.7, marginTop: 6, display: "flex", gap: 10, alignItems: "center" }}>
          <FolderIcon width={16} height={16} /> Leo Minecraft Launcher · Liquid Glass，登录后配置可云端同步，离线时保存在本机。
        </Glass>
      </Card>

      <Card>
        <section aria-labelledby="launcher-credits">
          <h2 id="launcher-credits" className="launcher-credits-title">{t("感謝名單")}</h2>
          <dl className="launcher-credits">
            <div><dt>leo2776</dt><dd>{t("專案作者")}</dd></div>
            <div><dt>YT末影</dt><dd>{t("提供建議、找出 Bug")}</dd></div>
          </dl>
        </section>
      </Card>

      <Dialog open={resetOpen} onOpenChange={setResetOpen} title="恢复默认设置？" description="外观、内存、下载源与窗口配置将回到初始状态，已安装的版本、模组与账号不受影响。"
        actions={<>
          <Button onClick={() => setResetOpen(false)}>{t("取消")}</Button>
          <Button destructive onClick={() => { actions.updateSettings({ memoryMb: 4096, versionIsolation: true, fullscreen: false, windowWidth: 1280, windowHeight: 720, theme: "dark", compactSidebar:false, reduceMotion:false, backgroundMusic: true, showNews: true, closeOnLaunch: false, javaAuto: true, javaPath: "", jvmArgs: "-XX:+G1GC -XX:MaxGCPauseMillis=200 -Dfile.encoding=UTF-8", downloadSource: "mirror-bmcl" }); setResetOpen(false); }}>{t("重置")}</Button>
        </>} />
    </div>
  );
}



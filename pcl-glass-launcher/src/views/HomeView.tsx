import { t } from "../locale";
import {useState,useEffect} from "react";
import { Glass, Button } from "@glisse";
import { useLauncherStore } from "../data/store";
import { useSession } from "../auth";
import { Avatar, Card, SectionTitle } from "../components/ui";
import { PlayIcon, DownloadIcon, CubeIcon, PackageIcon, ServerIcon, SyncIcon, MemoryIcon } from "../icons";
import type { ViewKey } from "../App";

export function HomeView({ onNavigate }: { onNavigate: (v: ViewKey) => void }) {
  const state = useLauncherStore();
  const session = useSession();

  const [news,setNews]=useState<{title:string;date:string;text:string;readMoreLink?:string}[]>([]);
  const [newsError,setNewsError]=useState("");
  const refreshNews=()=>{setNewsError("");window.lml?.news().then(setNews).catch(e=>setNewsError(String(e)));};
  useEffect(()=>{if(state.settings.showNews)refreshNews();},[state.settings.showNews]);
  const stats = [
    { label: "已装版本", value: state.versions.filter((v) => v.installed).length, icon: <CubeIcon width={18} height={18} /> },
    { label: "启用模组", value: state.mods.filter((m) => m.enabled).length, icon: <PackageIcon width={18} height={18} /> },
    { label: "游戏账号", value: state.accounts.length, icon: <PlayIcon width={18} height={18} /> },
    { label: "联机服务器", value: state.servers.length, icon: <ServerIcon width={18} height={18} /> },
  ];

  const currentAccount = state.accounts.find((a) => a.selected) ?? state.accounts[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";

  return (
    <div className="view-root" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionTitle title={`${greeting}，${session?.username ?? "玩家"}`} sub={session?.mode === "online" ? "已连接账号 · 配置将云端同步" : "离线模式 · 数据保存在本机"} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
        {stats.map((s) => (
          <Card key={s.label} style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
            <span style={{ opacity: 0.6 }}>{s.icon}</span>
            <div style={{ fontSize: 24, fontWeight: 800 }}>{s.value}</div>
            <div style={{ fontSize: 12, opacity: 0.55 }}>{s.label}</div>
          </Card>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 12 }}>
        <Card>
          <SectionTitle title={t("当前账号")} sub="在账号页可切换或添加离线 / 正版账号" />
          {currentAccount ? (
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <Avatar name={currentAccount.username} hue={currentAccount.hue} size={48} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{currentAccount.username}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>{currentAccount.type === "microsoft" ? "正版 · Microsoft" : "离线账号"}</div>
              </div>
            </div>
          ) : (
            <div style={{ opacity: 0.55, fontSize: 13 }}>还没有游戏账号，前往账号页添加。</div>
          )}
        </Card>

        <Card>
          <SectionTitle title={t("运行内存")} sub="在设置中调整 JVM 参数" />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <MemoryIcon width={20} height={20} style={{ opacity: 0.6 }} />
            <div style={{ fontSize: 22, fontWeight: 800 }}>{state.settings.memoryMb} MB</div>
          </div>
        </Card>
      </div>

      <Card>
        <SectionTitle title={t("快速操作")} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <Button variant="filled" icon={<DownloadIcon width={16} height={16} />} onClick={() => onNavigate("download")}>{t("下載遊戲")}</Button>
          <Button icon={<CubeIcon width={16} height={16} />} onClick={() => onNavigate("versions")}>{t("實例管理")}</Button>
          <Button icon={<ServerIcon width={16} height={16} />} onClick={() => onNavigate("servers")}>{t("联机服务器")}</Button>
          <Button icon={<SyncIcon width={16} height={16} />} onClick={() => onNavigate("sync")}>{t("云端同步")}</Button>
        </div>
      </Card>

      <Card>
        <SectionTitle title="LML 官網" />
        <div className="website-links" style={{display:"flex",gap:14,flexWrap:"wrap"}}>
          <a href="https://leomc.leoapp.cc.cd/" target="_blank" rel="noreferrer">開啟官網</a>
          <a href="https://leomc.leoapp.cc.cd/account" target="_blank" rel="noreferrer">帳號管理</a>
          <a href="https://leomc.leoapp.cc.cd/#contributors" target="_blank" rel="noreferrer">貢獻排行榜</a>
        </div>
      </Card>
      {state.settings.showNews && <Card><SectionTitle title={t("Minecraft 新聞")} action={<Button onClick={refreshNews}>{t("重新整理")}</Button>}/>{news.map(n=><article key={n.title} className="news-row"><small>{n.date}</small><h3>{n.title}</h3><p>{n.text}</p>{n.readMoreLink?.startsWith("https://") && <a href={n.readMoreLink} target="_blank" rel="noreferrer">{t("閱讀全文")}</a>}</article>)}{!news.length && <p>{newsError || "載入官方新聞…"}</p>}</Card>}
    </div>
  );
}



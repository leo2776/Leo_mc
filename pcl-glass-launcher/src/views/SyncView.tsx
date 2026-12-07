import { t } from "../locale";
import { useEffect, useState } from "react";
import { Button } from "@glisse";
import { useLauncherStore } from "../data/store";
import { useSession, authActions } from "../auth";
import { Card, SectionTitle, Avatar } from "../components/ui";
import { SyncIcon, WifiIcon, OfflineIcon, LogoutIcon } from "../icons";

function formatTime(iso: string | null): string {
  if (!iso) return "尚未同步";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "尚未同步";
  return d.toLocaleString("zh-TW", { hour12: false });
}

export function SyncView() {
  const session = useSession();
  const state = useLauncherStore();
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (session?.mode === "online") {
      authActions.checkBackend().then((ok) => alive && setReachable(ok));
    } else {
      setReachable(false);
    }
    return () => { alive = false; };
  }, [session?.mode, session?.backendUrl]);

  async function syncNow() {
    setBusy(true);
    const ok = await authActions.checkBackend();
    if (session?.mode === "online" && ok) {
      authActions.markSynced();
    }
    setReachable(ok);
    setBusy(false);
  }

  const counts = [
    { label: "版本", value: state.versions.length },
    { label: "模組", value: state.mods.length },
    { label: "遊戲帳號", value: state.accounts.length },
    { label: "伺服器", value: state.servers.length },
  ];

  if (!session) return null;

  const isOnline = session.mode === "online";

  return (
    <div className="view-root sync-view">
      <div className="sync-header">
        <div className="sync-emblem"><SyncIcon width={30} height={30} /></div>
        <div>
          <h1>{t("同步備份")}</h1>
          <p>查看伺服器連線、帳號與本機資料。</p>
        </div>
        <span className="sync-status" data-connected={isOnline && reachable === true} role="status">
          {isOnline ? reachable == null ? "檢查中" : reachable ? "已連線" : "暫時無法連線" : "離線模式"}
        </span>
      </div>

      <div className="sync-grid">
        <Card>
          <SectionTitle title="帳號資訊" />
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
            <Avatar name={session.username} hue={isOnline ? 210 : 24} size={48} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{session.username}</div>
              <div style={{ fontSize: 12, opacity: 0.55 }}>
                {isOnline ? "線上帳號" : "離線帳號"}
              </div>
            </div>
          </div>

          <div className="sync-details">
            <Row label="登入方式" value={isOnline ? "伺服器帳號" : "本機離線"} icon={isOnline ? <WifiIcon width={15} height={15} /> : <OfflineIcon width={15} height={15} />} />
            <Row label="伺服器位址" value={session.backendUrl} />
            <Row label="上次記錄" value={formatTime(session.lastSyncAt)} />
          </div>

          <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
            <Button variant="filled" icon={<SyncIcon width={16} height={16} />} loading={busy} onClick={syncNow}>
              檢查連線
            </Button>
            <Button destructive icon={<LogoutIcon width={16} height={16} />} onClick={() => authActions.logout()}>
              登出
            </Button>
          </div>
        </Card>

        <Card>
          <SectionTitle title="本機資料概覽" />
          <div className="sync-counts">
            {counts.map((c) => (
              <div key={c.label} className="sync-count">
                <div style={{ fontSize: 22, fontWeight: 800 }}>{c.value}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>{c.label}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="sync-detail">
      <span>{label}</span>
      <strong>{icon}{value}</strong>
    </div>
  );
}

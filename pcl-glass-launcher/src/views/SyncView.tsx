import {WorldSavePanel} from "../components/WorldSavePanel";
import { upload,restore } from "../cloud";
import { t } from "../locale";
import { useEffect, useState } from "react";
import { Button } from "@glisse";
import { useLauncherStore } from "../data/store";
import { useSession, authActions, cloud } from "../auth";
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

  const [remote,setRemote]=useState<{time:string|null;revision:string;size:number}|null>(null);
  const [message,setMessage]=useState("");
  async function run(op:string){
    if(!session||busy)return;
    setBusy(true);setMessage("");
    try{
      if(op==="check"){
        const ok=await authActions.checkBackend();setReachable(ok);
        if(!ok)throw Error("官網儲存服務無法連線");
        if(session.mode==="online")setRemote(await cloud("status"));
        setMessage("官網儲存服務可用");
      }else if(op==="push"&&remote){
        if(remote.revision&&!confirm("將以這台電腦的設定與清單取代上一次雲端備份，是否繼續？"))return;
        setRemote(await upload(session,state,remote.revision));setMessage("已寫入雲端並讀回驗證");
      }else if(op==="pull")await restore(session,state);
    }catch(e){setMessage(e instanceof Error?e.message:"同步失敗")}
    finally{setBusy(false)}
  }
  useEffect(()=>{void run("check")},[session?.token]);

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
      <WorldSavePanel />
      <div className="sync-header">
        <div className="sync-emblem"><SyncIcon width={30} height={30} /></div>
        <div>
          <h1>{t("同步備份")}</h1>
          <p>查看伺服器連線、帳號與本機資料。</p>
        </div>
        <span className="sync-status" data-connected={reachable === true} role="status">
          {reachable == null ? "檢查中" : reachable ? "儲存服務可用" : "暫時無法連線"}
        </span>
      </div>

      <Card>
        <SectionTitle title="LML 加密備份" />
        <p>同步設定、語言、版本、模組與資源清單、伺服器、遊戲帳號顯示資料和皮膚。房間會隨帳號同步。世界存檔、遊戲檔案、登入憑證及本機執行參數留在本機。</p>
        {isOnline?<><p>雲端版本　{formatTime(remote?.time||null)} {remote?.size?Math.ceil(remote.size/1024)+" KB":""}</p>
        <div style={{display:"flex",gap:10}}>
          <Button variant="filled" disabled={!remote||busy} onClick={()=>run("push")}>備份到官網</Button>
          <Button disabled={!remote?.revision||busy} onClick={()=>run("pull")}>從官網還原</Button>
        </div></>:<p>目前為離線模式。登出後使用 LML 官網帳號即可備份與還原。</p>}
        <p role="status">{busy?"處理中…":message}</p>
      </Card>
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
            <Row label="上次同步" value={formatTime(session.lastSyncAt)} />
          </div>

          <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
            <Button variant="filled" icon={<SyncIcon width={16} height={16} />} loading={busy} onClick={()=>run("check")}>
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

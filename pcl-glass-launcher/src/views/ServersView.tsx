import { t } from "../locale";
import {cloud,useSession} from "../auth";
import { useState,useEffect } from "react";
import { Button, Dialog, Input, Modal, ModalClose } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, SectionTitle } from "../components/ui";
import { PlusIcon, TrashIcon, ServerIcon, UsersIcon } from "../icons";

export function ServersView({connect}:{connect:(address:string)=>void}) {
  const state = useLauncherStore();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [hostOpen, setHostOpen] = useState(false);
  const session=useSession();
  const [rooms,setRooms]=useState<{name:string;address:string;code:string;members:string[];host:boolean;until:number}[]>([]);
  const [feedback,setFeedback]=useState("");
  const [busy,setBusy]=useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [port, setPort] = useState("");
  const [relayState, setRelayState] = useState<{code:string;requests:string[]}>({code:"",requests:[]});
  const [relayNote, setRelayNote] = useState("");
  useEffect(() => {
    const relay = window.lml?.relay;
    if (!relay) return;
    let active = true;
    const refresh = () => relay("status").then(status => { if (active) setRelayState(status); }).catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 650);
    return () => { active = false; clearInterval(timer); };
  }, []);
  async function remote(action:string, value?:string|number) {
    const relay = window.lml?.relay;
    if (!relay || busy) return;
    setBusy(true);
    setRelayNote("");
    try {
      const result = await relay(action,value);
      setRelayState(await relay("status"));
      if (action === "start") setRemoteOpen(false);
      if (action === "join") {
        setJoinOpen(false);
        setRoomCode("");
        connect(result);
      }
    } catch (error) {
      setRelayNote(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, "") : "遠端連線失敗");
    } finally {
      setBusy(false);
    }
  }
  const online=!!session?.key;
  async function room(op:string,code=""){
    if(!online||busy)return;
    setBusy(true);setFeedback("");
    try{
      if(op!=="rooms")await cloud(op,op==="create"?{name,address:address.trim()}:{code});
      setRooms((await cloud("rooms")).rooms);
      setJoinOpen(false);setHostOpen(false);setRoomCode("");setAddress("");setName("");
    }catch(e){setFeedback(e instanceof Error?e.message:"房間操作失敗")}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!online)return;
    let live=true;
    const refresh=()=>cloud("rooms").then(d=>{if(live)setRooms(d.rooms)}).catch(e=>{if(live)setFeedback(e.message)});
    refresh();const timer=setInterval(refresh,30000);return ()=>{live=false;clearInterval(timer)}
  },[session?.token]);
  async function copy(s:string){try{await navigator.clipboard.writeText(s);setFeedback("已複製")}catch{setFeedback(s)}}
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle title="分享本機世界" sub="在 Minecraft 選擇「開放區域網路」，再輸入遊戲顯示的連接埠。" />
        {relayState.code ? <>
          <p><strong>{relayState.code}</strong></p>
          <Button onClick={() => copy(relayState.code)}>複製邀請碼</Button>
          <Button disabled={busy} onClick={() => remote("stop")}>停止分享</Button>
          {relayState.requests.map((id, index) => <div key={id} style={{marginTop:12}}>
            <span>遠端連線請求 {index + 1}　</span>
            <Button disabled={busy} variant="filled" onClick={() => remote("accept", id)}>允許</Button>
            <Button disabled={busy} onClick={() => remote("decline", id)}>拒絕</Button>
          </div>)}
        </> : <Button disabled={busy || !window.lml?.relay} onClick={() => {setRelayNote("");setRemoteOpen(true);}}>分享本機世界</Button>}
        <p role="status">{relayNote}</p>
      </Card>
      <Card>
       <SectionTitle title="LML 聯機房間" sub={online?"房間保留 24 小時，可分享現有伺服器位址。":"請使用 LML 官網帳號登入，離線仍可管理伺服器。"} />
       <div style={{display:"flex",gap:10}}>
        <Button disabled={!online||busy} variant="filled" icon={<UsersIcon />} onClick={()=>{setFeedback("");setName("");setAddress("");setHostOpen(true)}}>建立房間</Button>
        <Button disabled={busy} onClick={()=>{setFeedback("");setRelayNote("");setJoinOpen(true)}}>輸入房間碼</Button>
        <Button disabled={!online||busy} onClick={()=>room("rooms")}>重新整理</Button>
       </div>
       <p role="status">{feedback}</p>
       {rooms.map(r=><div key={r.code} style={{padding:"14px 0",borderTop:"1px solid #8885"}}>
        <strong>{r.name} · {r.code.match(/.{4}/g)?.join("-")}</strong>
        <p>{r.address}　·　{new Date(r.until).toLocaleString()} 到期</p>
        <p>成員　{r.members.join("、")}</p>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
         <Button variant="filled" onClick={()=>connect(r.address)}>選擇版本並連線</Button><Button onClick={()=>copy(r.code)}>複製邀請碼</Button><Button onClick={()=>copy(r.address)}>複製位址</Button>
         <Button disabled={state.servers.some(s=>s.address===r.address)} onClick={()=>actions.addServer(r.name,r.address)}>加入伺服器清單</Button>
         <Button destructive disabled={busy} onClick={()=>{if(confirm(r.host?"解散此房間？":"離開此房間？"))void room("leave",r.code)}}>{r.host?"解散":"離開"}</Button>
        </div>
       </div>)}
      </Card>

      <Card>
        <SectionTitle title={`服务器列表 · ${state.servers.length}`} sub="複製位址後，在 Minecraft 多人遊戲中加入"
          action={<Button icon={<PlusIcon />} onClick={() => setAddOpen(true)}>添加服务器</Button>} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {state.servers.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 14, borderRadius: 16, background: "rgb(255 255 255 / 0.06)", padding: "12px 14px" }}>
              <ServerIcon width={22} height={22} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>{s.address} · {s.motd}</div>
              </div>
              <Button size="sm" onClick={()=>connect(s.address)}>連線</Button><Button size="sm" onClick={()=>copy(s.address)}>複製位址</Button>
              <Button size="sm" disabled={!online} onClick={()=>{setFeedback("");setAddress(s.address);setName(s.name);setHostOpen(true)}}>開房</Button>
              <Button size="sm" destructive icon={<TrashIcon />} aria-label="删除服务器" onClick={() => setDeleteTarget(s.id)} />
            </div>
          ))}
        </div>
      </Card>

      <Modal open={addOpen} onOpenChange={setAddOpen} size="sm" title="添加服务器"
        footer={<>
          <ModalClose onClick={() => setAddOpen(false)}>{t("取消")}</ModalClose>
          <Button variant="filled" onClick={() => { actions.addServer(name, address); setAddOpen(false); setName(""); setAddress(""); }}>{t("添加")}</Button>
        </>}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Input aria-label="服务器名称" placeholder="例如 我的生存服" value={name} onValueChange={setName} />
          <Input aria-label="服务器地址" placeholder="例如 mc.example.cn:25565" value={address} onValueChange={setAddress} />
        </div>
      </Modal>

      <Modal open={remoteOpen} onOpenChange={setRemoteOpen} size="sm" title="分享本機世界"
        footer={<Button disabled={busy || !/^\d{4,5}$/.test(port)} onClick={() => remote("start", Number(port))}>
          {busy ? "正在驗證通道" : "建立邀請碼"}
        </Button>}>
        <Input aria-label="本機連接埠" placeholder="例如 25565" value={port} onValueChange={setPort} />
        <p>分享期間請保持啟動器開啟。朋友連線時，需要在這裡允許請求。</p>
        <p role="status">{relayNote}</p>
      </Modal>
      <Modal open={joinOpen} onOpenChange={setJoinOpen} size="sm" title="加入房間"
        footer={<Button disabled={busy || !roomCode.trim()} onClick={() => {
          const code = roomCode.trim().toLowerCase();
          if (code.startsWith("leo-sub-")) void remote("join",code);
          else if (online) void room("join",roomCode);
          else setFeedback("官網房間碼需要登入後使用");
        }}>加入</Button>}>
        <Input aria-label="房間碼" placeholder="leo-sub-xxxxxx 或官網房間碼" value={roomCode} onValueChange={setRoomCode} />
        <p>啟動遊戲後，請房主在 LML 允許連線。</p>
        <p role="status">{relayNote || feedback}</p>
      </Modal>
      <Modal open={hostOpen} onOpenChange={setHostOpen} size="sm" title="建立房間" footer={<Button disabled={busy||!address.trim()} onClick={()=>room("create")}>建立並取得邀請碼</Button>}>
        <p>知道邀請碼的人可以查看伺服器位址和成員名稱。</p>
        <Input aria-label="房間名稱" placeholder="房間名稱" value={name} onValueChange={setName}/>
        <Input aria-label="伺服器位址" placeholder="mc.example.com:25565" value={address} onValueChange={setAddress}/><p>{feedback}</p>
      </Modal>
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)} title="移除服务器？" description="仅从列表移除，不会卸载任何文件。"
        actions={<>
          <Button onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
          <Button destructive onClick={() => { if (deleteTarget) actions.removeServer(deleteTarget); setDeleteTarget(null); }}>{t("移除")}</Button>
        </>} />
    </div>
  );
}

import { t } from "../locale";
import { useState } from "react";
import { Button, Dialog, Input, Modal, ModalClose } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, SectionTitle } from "../components/ui";
import { PlusIcon, TrashIcon, ServerIcon, UsersIcon } from "../icons";

export function ServersView() {
  const state = useLauncherStore();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [hostOpen, setHostOpen] = useState(false);
  const [connected, setConnected] = useState<string | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 12 }}>
        <Button variant="filled" icon={<UsersIcon />} onClick={() => setHostOpen(true)}>创建联机房间</Button>
        <Button icon={<ServerIcon />} onClick={() => setJoinOpen(true)}>输入房间码加入</Button>
      </div>

      <Card>
        <SectionTitle title={`服务器列表 · ${state.servers.length}`} sub="双击即可连接，ping 越低延迟越小"
          action={<Button icon={<PlusIcon />} onClick={() => setAddOpen(true)}>添加服务器</Button>} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {state.servers.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 14, borderRadius: 16, background: "rgb(255 255 255 / 0.06)", padding: "12px 14px" }}>
              <ServerIcon width={22} height={22} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>{s.address} · {s.motd}</div>
              </div>
              <div style={{ fontSize: 12, opacity: 0.6 }}>{s.players}</div>
              <div style={{ fontSize: 12, width: 64, textAlign: "right" }}>{s.ping} ms</div>
              <Button size="sm" variant={connected === s.id ? "filled" : "glass"} onClick={() => setConnected(s.id)}>
                {connected === s.id ? "已连接" : "连接"}
              </Button>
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

      <Dialog open={joinOpen} onOpenChange={setJoinOpen} title="加入联机房间" description="输入好友分享的 6 位房间码。"
        actions={<>
          <Button onClick={() => setJoinOpen(false)}>{t("取消")}</Button>
          <Button variant="filled" onClick={() => setJoinOpen(false)}>加入</Button>
        </>}>
        <Input aria-label="房间码" placeholder="ABC-123" value={roomCode} onValueChange={setRoomCode} />
      </Dialog>

      <Dialog open={hostOpen} onOpenChange={setHostOpen} title="创建联机房间" description="房间已就绪，把下面的房间码分享给好友即可。"
        actions={<Button variant="filled" onClick={() => setHostOpen(false)}>完成</Button>}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 4, textAlign: "center", padding: "8px 0" }}>GLS-2048</div>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)} title="移除服务器？" description="仅从列表移除，不会卸载任何文件。"
        actions={<>
          <Button onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
          <Button destructive onClick={() => { if (deleteTarget) actions.removeServer(deleteTarget); setDeleteTarget(null); }}>{t("移除")}</Button>
        </>} />
    </div>
  );
}

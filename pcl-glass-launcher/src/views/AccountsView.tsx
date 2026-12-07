import { t } from "../locale";
import { accountSkin } from "./SkinsView";
import { useState } from "react";
import { Button, Dialog, Modal, ModalClose, Select, Input, SegmentedControl } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Avatar, Card, SectionTitle } from "../components/ui";
import { PlusIcon, TrashIcon, UserIcon } from "../icons";

export function AccountsView() {
  const state = useLauncherStore();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"microsoft" | "offline">("offline");
  const [username, setUsername] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle title={`账号 · ${state.accounts.length}`} sub="管理本機離線帳號"
          action={<Button icon={<PlusIcon />} onClick={() => setOpen(true)}>{t("添加账号")}</Button>} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {state.accounts.map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 14, borderRadius: 16, background: "rgb(255 255 255 / 0.06)", padding: "12px 14px" }}>
              {accountSkin(a.id) ? <span className="skin-face" style={{backgroundImage:"url("+accountSkin(a.id)?.image+")"}}/> : <Avatar name={a.username} hue={a.hue} size={44} />}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700 }}>{a.username}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>{a.type === "microsoft" ? "Microsoft · 未授權" : "離線模式"} · {a.uuid}</div>
              </div>
              {a.selected ? (
                <Button size="sm" icon={<UserIcon />}>当前使用</Button>
              ) : (
                <Button size="sm" onClick={() => actions.selectAccount(a.id)}>{t("切换")}</Button>
              )}
              <Button size="sm" destructive icon={<TrashIcon />} aria-label="删除账号" onClick={() => setDeleteTarget(a.id)} />
            </div>
          ))}
        </div>
      </Card>

      <Modal open={open} onOpenChange={setOpen} size="sm" title={t("添加账号")}
        footer={<>
          <ModalClose onClick={() => setOpen(false)}>{t("取消")}</ModalClose>
          <Button variant="filled" disabled={type!=="offline"} onClick={() => { actions.addAccount("offline", username); setOpen(false); setUsername(""); }}>{t("添加")}</Button>
        </>}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <SegmentedControl
            aria-label="账号类型"
            items={[{ value: "offline", label: "离线账号" }, { value: "microsoft", label: "微软正版" }]}
            value={type}
            onValueChange={(v) => setType(v as "microsoft" | "offline")}
          />
          {type === "offline" ? (
            <Input aria-label={t("玩家昵称")} placeholder="输入离线昵称" value={username} onValueChange={setUsername} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ fontSize: 13, opacity: 0.65, margin: 0 }}>此版尚未支援 Microsoft 遊戲帳號授權。</p>
              
            </div>
          )}
        </div>
      </Modal>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="移除该账号？"
        description="仅从启动器中移除登录信息，不会删除游戏内档案。"
        actions={<>
          <Button onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
          <Button destructive onClick={() => { if (deleteTarget) actions.removeAccount(deleteTarget); setDeleteTarget(null); }}>{t("移除")}</Button>
        </>}
      />
    </div>
  );
}



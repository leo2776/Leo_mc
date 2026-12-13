import { t } from "../locale";
import { accountSkin } from "./SkinsView";
import { authActions, cloud, DEFAULT_BACKEND, useSession } from "../auth";
import { useEffect, useState } from "react";
import { Button, Dialog, Modal, Input } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Avatar, Card, SectionTitle } from "../components/ui";
import { PlusIcon, TrashIcon, UserIcon } from "../icons";

export function AccountsView() {
  const state = useLauncherStore();
  const [open, setOpen] = useState(false);
  const session = useSession();
  const [profileAvatar,setProfileAvatar]=useState("");
  useEffect(()=>{
    let current=true;
    setProfileAvatar("");
    if(session?.token){
      void cloud("profile").then(profile=>{if(current&&profile.avatar)setProfileAvatar(profile.avatar);}).catch(()=>{});
    }
    return ()=>{current=false;};
  },[session?.token]);

  const [type, setType] = useState<"lml" | "offline">("offline");
  const [register, setRegister] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function changeType(next: "lml" | "offline") {
    setType(next);
    setUsername("");
    setPassword("");
    setRegister(false);
    setError("");
  }
  async function submit() {
    if (busy || !username.trim() || (type === "lml" && !password)) return;
    if (type === "offline") {
      actions.addAccount("offline", username.trim());
      setOpen(false);
      changeType("offline");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const authenticate = register ? authActions.registerOnline : authActions.loginOnline;
      await authenticate(username, password, DEFAULT_BACKEND);
      setOpen(false);
      changeType("offline");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "無法連線到 LML 官網");
    } finally { setBusy(false); }
  }
  const [username, setUsername] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        {profileAvatar&&<img width={52} height={52} style={{borderRadius:16,objectFit:"cover"}} alt="LML 帳號頭像" src={"data:image/png;base64,"+profileAvatar}/>}
        <SectionTitle title="LML 帳號"
          sub={session?.mode === "online" ? `已登入 ${session.username} · 可使用同步備份與官網房間` : "登入 LML 帳號即可使用同步備份與官網房間"}
          action={<Button onClick={() => {changeType("lml");setOpen(true);}}>{session?.mode === "online" ? "切換 LML 帳號" : "登入 LML"}</Button>} />
        {session?.token&&<a href="https://leomc.leoapp.cc.cd/account" target="_blank" rel="noreferrer">在官網設定頭像</a>}
      </Card>
      <Card>
        <SectionTitle title={`遊戲帳號 · ${state.accounts.length}`} sub="管理 Minecraft 的本機玩家名稱"
          action={<Button icon={<PlusIcon />} onClick={() => {changeType("offline");setOpen(true);}}>{t("添加账号")}</Button>} />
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

      <Modal open={open} onOpenChange={next => {if (!busy) {setOpen(next);if (!next) changeType("offline");}}} size="sm" title={t("添加账号")}
        footer={<>
          <Button disabled={busy} onClick={() => {setOpen(false);changeType("offline");}}>{t("取消")}</Button>
          <Button form="lml-add-account" type="submit" variant="filled" disabled={busy || !username.trim() || (type === "lml" && !password)}>
            {busy ? "連線中…" : type === "offline" ? t("添加") : register ? "註冊並登入" : "登入 LML"}
          </Button>
        </>}>
        <form id="lml-add-account" onSubmit={event => {event.preventDefault();void submit();}} style={{display:"grid",gap:14}}>
          <div role="group" aria-label="帳號類型" style={{display:"flex",gap:8}}>
            <Button type="button" disabled={busy} aria-pressed={type === "offline"} variant={type === "offline" ? "filled" : "glass"} onClick={() => changeType("offline")}>離線帳號</Button>
            <Button type="button" disabled={busy} aria-pressed={type === "lml"} variant={type === "lml" ? "filled" : "glass"} onClick={() => changeType("lml")}>LML 帳號</Button>
          </div>
          <Input aria-label={type === "offline" ? t("玩家昵称") : "LML 帳號名稱"} placeholder={type === "offline" ? "輸入離線暱稱" : "LML 帳號名稱"} autoComplete={type === "lml" ? "username" : "off"} value={username} onValueChange={setUsername} disabled={busy} />
          {type === "lml" && <>
            <Input aria-label="LML 密碼" placeholder={register ? "設定密碼" : "LML 密碼"} type="password" autoComplete={register ? "new-password" : "current-password"} value={password} onValueChange={setPassword} disabled={busy} />
            <Button type="button" disabled={busy} onClick={() => {setRegister(!register);setPassword("");setError("");}}>{register ? "已有帳號，返回登入" : "註冊 LML 帳號"}</Button>
          </>}
          {error && <p role="alert" style={{margin:0}}>{error}</p>}
        </form>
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



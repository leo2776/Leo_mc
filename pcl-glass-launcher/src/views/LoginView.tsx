import { languages, setLocale, t, useLocale, type Locale } from "../locale";
import { useState } from "react";
import { Button, Glass, Input, Select } from "@glisse";
import { GamepadIcon, UserIcon, LockIcon, WifiIcon, OfflineIcon } from "../icons";
import { authActions, DEFAULT_BACKEND } from "../auth";

type Mode = "online" | "offline";

export function LoginView() {
  const locale=useLocale();
  const [mode, setMode] = useState<Mode>("online");
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND);
  const [showBackend, setShowBackend] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitOnline() {
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (isRegister) await authActions.registerOnline(username, password, backendUrl);
      else await authActions.loginOnline(username, password, backendUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "连接服务器失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  }

  function submitOffline() {
    authActions.loginOffline(nickname);
  }

  return (
    <div className="launcher-shell">
      <div style={{position:"absolute",top:20,right:24,zIndex:2}}>
        <Select aria-label={t("语系")} items={languages} value={locale} onValueChange={value=>setLocale(value as Locale)}/>
      </div>
      <div data-glisse-backdrop="" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgb(64 120 255 / 0.45), transparent 65%)", top: -160, left: -120 }} />
        <div style={{ position: "absolute", width: 460, height: 460, borderRadius: "50%", background: "radial-gradient(circle, rgb(255 90 160 / 0.35), transparent 65%)", bottom: -140, right: -100 }} />
        <div style={{ position: "absolute", width: 380, height: 380, borderRadius: "50%", background: "radial-gradient(circle, rgb(80 220 180 / 0.28), transparent 65%)", top: "30%", right: "22%" }} />
      </div>

      <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Glass variant="regular" style={{ width: 400, maxWidth: "100%", borderRadius: 28, padding: 28, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 46, height: 46, borderRadius: 16, background: "linear-gradient(135deg,#38bdf8,#818cf8)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <GamepadIcon width={24} height={24} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 19, letterSpacing: 0.2 }}>Leo Minecraft Launcher</div>
              <div style={{ fontSize: 12, opacity: 0.55 }}>LML · 账号与配置云端同步</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, padding: 4, borderRadius: 16, background: "rgb(255 255 255 / 0.06)" }}>
            <Button
              variant={mode === "online" ? "filled" : "glass"}
              size="md"
              style={{ flex: 1, justifyContent: "center" }}
              icon={<WifiIcon width={16} height={16} />}
              onClick={() => { setMode("online"); setError(null); }}
            >
              {t("账号登录")}
            </Button>
            <Button
              variant={mode === "offline" ? "filled" : "glass"}
              size="md"
              style={{ flex: 1, justifyContent: "center" }}
              icon={<OfflineIcon width={16} height={16} />}
              onClick={() => { setMode("offline"); setError(null); }}
            >
              {t("离线游玩")}
            </Button>
          </div>

          {mode === "online" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Input
                size="lg"
                placeholder={t("用户名")}
                icon={<UserIcon width={16} height={16} />}
                value={username}
                onValueChange={setUsername}
                autoComplete="username"
              />
              <Input
                size="lg"
                type="password"
                placeholder={t("密码")}
                icon={<LockIcon width={16} height={16} />}
                value={password}
                onValueChange={setPassword}
                autoComplete="current-password"
              />

              {showBackend ? (
                <Input size="md" placeholder="服务器地址" value={backendUrl} onValueChange={setBackendUrl} />
              ) : (
                <button
                  onClick={() => setShowBackend(true)}
                  style={{ alignSelf: "flex-start", fontSize: 12, opacity: 0.55, background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0 }}
                >
                  高级：修改服务器地址
                </button>
              )}

              {error && (
                <div style={{ fontSize: 12, color: "#ff8080", padding: "8px 12px", borderRadius: 12, background: "rgb(255 80 80 / 0.12)" }}>
                  {error}
                </div>
              )}

              <Button variant="filled" size="lg" loading={busy} onClick={submitOnline} style={{ justifyContent: "center" }}>
                {isRegister ? "注册并进入" : "登录"}
              </Button>
              <button
                onClick={() => { setIsRegister((v) => !v); setError(null); }}
                style={{ alignSelf: "center", fontSize: 12, opacity: 0.6, background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 4 }}
              >
                {isRegister ? "已有账号？点击登录" : "没有账号？点击注册"}
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Input
                size="lg"
                placeholder={t("输入你的游戏昵称")}
                icon={<UserIcon width={16} height={16} />}
                value={nickname}
                onValueChange={setNickname}
              />
              <Button variant="filled" size="lg" onClick={submitOffline} style={{ justifyContent: "center" }}>
                {t("以离线身份进入")}
              </Button>
              <div style={{ fontSize: 12, opacity: 0.5, lineHeight: 1.6 }}>
                离线模式下，面板与设置仅保存在本机；登录账号后可将配置云端同步，换设备也能还原。
              </div>
            </div>
          )}
        </Glass>
      </div>
    </div>
  );
}


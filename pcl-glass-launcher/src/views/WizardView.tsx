import { t } from "../locale";
import { useState } from "react";
import { Button, Glass, Input } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { FolderIcon, CubeIcon, GamepadIcon } from "../icons";

export function WizardView({ onDone }: { onDone: () => void }) {
  const state = useLauncherStore();
  const [mode, setMode] = useState<"portable" | "custom">(state.settings.profileMode ?? "portable");
  const [dir, setDir] = useState(state.settings.profileDir);

  function finish() {
    actions.updateSettings({
      profileMode: mode,
      profileDir: mode === "custom" ? dir.trim() : "",
    });
    localStorage.setItem("lml-wizard-v1", "1");
    onDone();
  }

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "linear-gradient(160deg,#0b1020 0%,#131a2e 45%,#1d1430 100%)" }}>
      <div data-glisse-backdrop="" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgb(64 120 255 / 0.45), transparent 65%)", top: -160, left: -120 }} />
        <div style={{ position: "absolute", width: 460, height: 460, borderRadius: "50%", background: "radial-gradient(circle, rgb(255 90 160 / 0.35), transparent 65%)", bottom: -140, right: -100 }} />
      </div>

      <div style={{ position: "relative", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Glass variant="regular" style={{ width: 460, maxWidth: "100%", borderRadius: 28, padding: 28, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 46, height: 46, borderRadius: 16, background: "linear-gradient(135deg,#38bdf8,#818cf8)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <GamepadIcon width={24} height={24} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 19 }}>初次使用 · 选择档案位置</div>
              <div style={{ fontSize: 12, opacity: 0.55 }}>游戏版本、模组与存档的存放方式</div>
            </div>
          </div>

          <OptionCard
            active={mode === "portable"}
            icon={<CubeIcon width={22} height={22} />}
            title="便携模式"
            desc="所有档案都放在启动器自身目录内，绿色免安装，移动文件夹即可带走全部数据。"
            onClick={() => setMode("portable")}
          />
          <OptionCard
            active={mode === "custom"}
            icon={<FolderIcon width={22} height={22} />}
            title="自定义目录"
            desc="将游戏档案保存到你指定的文件夹，适合单独管理大型版本与模组库。"
            onClick={() => setMode("custom")}
          />

          {mode === "custom" && (
            <Input size="lg" placeholder="例如：D:\\Minecraft\\Instances" value={dir} onValueChange={setDir} icon={<FolderIcon width={16} height={16} />} />
          )}

          <Button variant="filled" size="lg" onClick={finish} style={{ justifyContent: "center" }}>
            {t("完成设置，进入启动器")}
          </Button>
        </Glass>
      </div>
    </div>
  );
}

function OptionCard({ active, icon, title, desc, onClick }: { active: boolean; icon: React.ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex",
        gap: 14,
        textAlign: "left",
        borderRadius: 20,
        padding: 16,
        cursor: "pointer",
        color: "inherit",
        border: active ? "1px solid rgb(129 140 248 / 0.7)" : "1px solid rgb(255 255 255 / 0.1)",
        background: active ? "rgb(129 140 248 / 0.14)" : "rgb(255 255 255 / 0.05)",
      }}
    >
      <span style={{ opacity: 0.8, flexShrink: 0 }}>{icon}</span>
      <span>
        <span style={{ display: "block", fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{title}</span>
        <span style={{ display: "block", fontSize: 12.5, opacity: 0.6, lineHeight: 1.6 }}>{desc}</span>
      </span>
    </button>
  );
}

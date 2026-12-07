import { t } from "../locale";
import { useState } from "react";
import { Button, Dialog, Switch } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, EmptyState, SectionTitle, formatCount } from "../components/ui";
import { PackageIcon, PlusIcon, TrashIcon } from "../icons";

export function ModsView({ onNavigate }: { onNavigate: () => void }) {
  const state = useLauncherStore();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const enabled = state.mods.filter((m) => m.enabled).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle
          title={`已装模组 · ${state.mods.length}`}
          sub={`已启用 ${enabled} 个 · 随当前版本的 mods 目录加载`}
          action={<Button icon={<PlusIcon />} onClick={onNavigate}>获取更多模组</Button>}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {state.mods.map((m) => (
            <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 14, borderRadius: 16, background: "rgb(255 255 255 / 0.06)", padding: "12px 14px", opacity: m.enabled ? 1 : 0.6 }}>
              <PackageIcon width={22} height={22} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{m.name}</div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>
                  {m.author} · {mc(m.mcVersion)} · {m.loader} · v{m.version}
                </div>
                <div style={{ fontSize: 12.5, opacity: 0.7, marginTop: 4 }}>{m.description}</div>
              </div>
              <div style={{ fontSize: 12, opacity: 0.5, whiteSpace: "nowrap" }}>▼ {formatCount(m.downloads)}</div>
              <Switch aria-label={`启用 ${m.name}`} checked={m.enabled} onCheckedChange={() => actions.toggleMod(m.id)} />
              <Button size="sm" destructive icon={<TrashIcon />} aria-label="删除模组" onClick={() => setDeleteTarget(m.id)} />
            </div>
          ))}
          {state.mods.length === 0 && (
            <EmptyState icon={<PackageIcon width={28} height={28} />} text="还没有安装模组，去下载页面搜索喜欢的 Mod。" />
          )}
        </div>
      </Card>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="移除该模组？"
        description="将从当前版本的 mods 目录中删除，禁用仅为临时关闭，不会移除文件。"
        actions={<>
          <Button onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
          <Button destructive onClick={() => { if (deleteTarget) actions.removeMod(deleteTarget); setDeleteTarget(null); }}>{t("移除")}</Button>
        </>}
      />
    </div>
  );
}

function mc(v: string) { return v.replace(/\.x$/, "+"); }

import { t } from "../locale";
import { DownloadView } from "./DownloadView";
import { useEffect, useState } from "react";
import { Button, Dialog, Glass, Input, Modal, ModalClose, Select, Switch } from "@glisse";
import { actions, useLauncherStore } from "../data/store";
import { Card, SectionTitle } from "../components/ui";
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon, CubeIcon } from "../icons";
import type { GameVersion, Loader } from "../data/types";

const LOADERS: { value: Loader; label: string }[] = [
  { value: "vanilla", label: "原版 Vanilla" },
  { value: "forge", label: "Forge" },
  { value: "fabric", label: "Fabric" },
  { value: "quilt", label: "Quilt" },
  { value: "neoforge", label: "NeoForge" },
];

export function VersionsView({openDownloads}:{openDownloads:()=>void}) {
  const state = useLauncherStore();
  const [builds,setBuilds]=useState<Record<string,string>>({});
  useEffect(()=>{
    window.lml?.discoverInstances().then(rows=>setBuilds(Object.fromEntries(rows.map(row=>[row.id,row.loaderVersion || ""])))).catch(()=>{});
  },[state.versions.length]);
  const [renameTarget, setRenameTarget] = useState<GameVersion | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<GameVersion | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState("");
  const [importLoader, setImportLoader] = useState<Loader>("vanilla");

  const [instance,setInstance]=useState<GameVersion|null>(null);
  if(instance) return <DownloadView key={instance.id} instance={instance} openDownloads={openDownloads} back={()=>setInstance(null)}/>;
  const openRename = (v: GameVersion) => {
    setRenameTarget(v);
    setRenameValue(v.label);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle
          title={`${t("已安裝實例")} · ${state.versions.filter((v) => v.installed).length}`}
          sub={t("選擇一個實例來管理模組與光影。")}
          action={<Button icon={<PlusIcon />} onClick={() => setImportOpen(true)}>{t("导入版本")}</Button>}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {state.versions.filter((v) => v.installed).map((v) => (
            <div key={v.id} className="instance-row">
              <CubeIcon width={22} height={22} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
                  {v.label}
                  {v.isDefault && <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: "hsl(140 70% 60%)" }}><CheckIcon width={13} height={13} />{t("默认")}</span>}
                </div>
                <div style={{ fontSize: 12, opacity: 0.55 }}>
                  {loaderLabel(v.loader)} {builds[v.id]} · {v.sizeMb} MB · {t("上次遊玩")} {v.lastPlayed ?? "—"}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, opacity: 0.7 }}>
                {t("隔離")}
                <Switch aria-label={`版本隔离 ${v.label}`} checked={v.isolated} onCheckedChange={() => actions.toggleIsolation(v.id)} />
              </div>
              <Button onClick={()=>setInstance(v)}>{t("管理實例")}</Button>
              {!v.isDefault && <Button size="sm" onClick={() => actions.selectVersion(v.id)}>{t("设为默认")}</Button>}
              <Button size="sm" icon={<PencilIcon />} aria-label="重命名" onClick={() => openRename(v)} />
              <Button size="sm" destructive icon={<TrashIcon />} aria-label="删除" onClick={() => setDeleteTarget(v)} />
            </div>
          ))}
        </div>
      </Card>

      <Dialog
        open={!!renameTarget}
        onOpenChange={(o) => !o && setRenameTarget(null)}
        title="重命名版本"
        description="仅修改启动器内的显示名称，不影响游戏文件。"
        actions={
          <>
            <Button onClick={() => setRenameTarget(null)}>{t("取消")}</Button>
            <Button variant="filled" onClick={() => { if (renameTarget) actions.renameVersion(renameTarget.id, renameValue.trim() || renameTarget.label); setRenameTarget(null); }}>{t("保存")}</Button>
          </>
        }
      >
        <Input aria-label="版本名称" value={renameValue} onValueChange={setRenameValue} />
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`删除版本 ${deleteTarget?.label ?? ""}？`}
        description="将移除该版本及其独立目录，存档与模组不会被自动备份，无法撤销。"
        actions={
          <>
            <Button onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
            <Button destructive onClick={() => { if (deleteTarget) actions.removeVersion(deleteTarget.id); setDeleteTarget(null); }}>删除</Button>
          </>
        }
      />

      <Modal open={importOpen} onOpenChange={setImportOpen} size="sm" title="导入本地版本"
        footer={<>
          <ModalClose onClick={() => setImportOpen(false)}>{t("取消")}</ModalClose>
          <Button variant="filled" onClick={() => { actions.importVersion(importName, importLoader); setImportOpen(false); setImportName(""); }}>导入</Button>
        </>}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Input aria-label="版本名称" placeholder="例如 1.20.1 · 我的整合包" value={importName} onValueChange={setImportName} />
          <Select aria-label="加载器" items={LOADERS} value={importLoader} onValueChange={(v) => setImportLoader(v as Loader)} />
          <Glass variant="regular" style={{ borderRadius: 14, padding: 14, fontSize: 13, opacity: 0.7 }}>
            将版本文件夹拖入窗口，或选择包含 version.json 的目录；启动器会自动识别依赖。
          </Glass>
        </div>
      </Modal>
    </div>
  );
}

function loaderLabel(l: Loader) {
  return LOADERS.find((x) => x.value === l)?.label ?? l;
}


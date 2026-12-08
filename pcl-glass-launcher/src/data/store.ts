import { useSyncExternalStore } from "react";
import { seedState } from "./seed";
import type { AppState, Loader, ModEntry, PackItem, Settings } from "./types";

const STORAGE_KEY = "lml-launcher-v1";

const obsoletePackKinds: Record<string, PackKind> = {
  modpack: "modpacks",
  resource: "resourcePacks",
  shader: "shaders",
  data: "dataPacks",
};

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = { ...seedState(), ...(JSON.parse(raw) as AppState) };
      saved.tasks = saved.tasks.map(task => {
        if (!task.title.startsWith("下载undefined ")) return task;
        const kind = obsoletePackKinds[task.kind] ?? task.kind;
        const label = kind in packCollections ? labelFor(kind as PackKind) : "資源";
        return { ...task, kind, title: task.title.replace("下载undefined ", "下載"+label+" ") };
      });
      return saved;
    }
  } catch {
    /* ignore */
  }
  return seedState();
}


const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

function emit() {
  listeners.forEach((l) => l());
}

function update(mut: (draft: AppState) => void) {
  const draft: AppState = JSON.parse(JSON.stringify(state));
  mut(draft);
  state = draft;
  persist();
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot() {
  return state;
}

export function useLauncherStore(): AppState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

type PackKind = "modpacks" | "resourcePacks" | "shaders" | "dataPacks";

const packCollections: Record<PackKind, (s: AppState) => PackItem[]> = {
  modpacks: (s) => s.modpacks,
  resourcePacks: (s) => s.resourcePacks,
  shaders: (s) => s.shaders,
  dataPacks: (s) => s.dataPacks,
};

/** 模拟下载：推进进度，完成后把对应条目标记为已安装。 */
let state: AppState = load();

function simulateDownload(taskId: string, title: string, kind: PackKind | "version" | "mod", itemId: string, onDone?: () => void) {
  const timer = setInterval(() => {
    const current = state.tasks.find((t) => t.id === taskId);
    if (!current || current.done) {
      clearInterval(timer);
      return;
    }
    const next = Math.min(1, current.progress + 0.08 + Math.random() * 0.12);
    update((d) => {
      const t = d.tasks.find((x) => x.id === taskId);
      if (t) t.progress = next;
      if (next >= 1 && t) t.done = true;
    });
    if (next >= 1) {
      clearInterval(timer);
      update((d) => {
        if (kind === "version") {
          const v = d.versions.find((x) => x.id === itemId);
          if (v) v.installed = true;
        } else if (kind !== "mod") {
          const list = packCollections[kind](d);
          const p = list.find((x) => x.id === itemId);
          if (p) p.installed = true;
        }
      });
      onDone?.();
      void title;
    }
  }, 320);
}

export const actions = {
  selectVersion(id: string) {
    update((d) => d.versions.forEach((v) => (v.isDefault = v.id === id)));
  },
  installVersion(id: string) {
    const v = state.versions.find((x) => x.id === id);
    if (!v || v.installed) return;
    const taskId = `task-${Date.now()}-${id}`;
    update((d) => {
      d.tasks.unshift({ id: taskId, title: `下载游戏版本 ${v.label}`, kind: "version", progress: 0, done: false });
    });
    simulateDownload(taskId, v.label, "version", id);
  },
  removeVersion(id: string) {
    update((d) => {
      d.versions = d.versions.filter((v) => v.id !== id);
      if (d.versions.every((v) => !v.isDefault) && d.versions.length) d.versions[0].isDefault = true;
    });
  },
  renameVersion(id: string, label: string) {
    update((d) => {
      const v = d.versions.find((x) => x.id === id);
      if (v) v.label = label;
    });
  },
  toggleIsolation(id: string) {
    update((d) => {
      const v = d.versions.find((x) => x.id === id);
      if (v) v.isolated = !v.isolated;
    });
  },
  importVersion(name: string, loader: Loader, instanceId?:string) {
    const label = name.trim() || `自定义版本 ${state.versions.length + 1}`;
    const id = instanceId ?? (loader === "vanilla" ? label : `imp-${Date.now()}`);
    update((d) => {
      const existing = d.versions.find(v => v.id === id); if (existing) { existing.installed = true; existing.loader=loader; return; }
      d.versions.unshift({ id, label, kind: "release", loader, installed: true, isDefault: false, sizeMb: 0, isolated: true });
    });
  },

  addAccount(type: "microsoft" | "offline", username: string) {
    const name = username.trim() || "未命名玩家";
    update((d) => {
      d.accounts.forEach((a) => (a.selected = false));
      d.accounts.push({
        id: `acc-${Date.now()}`,
        type,
        username: name,
        uuid: `${type}:${name}`,
        selected: true,
        hue: Math.floor(Math.random() * 360),
      });
    });
  },
  removeAccount(id: string) {
    update((d) => {
      d.accounts = d.accounts.filter((a) => a.id !== id);
      if (d.accounts.every((a) => !a.selected) && d.accounts.length) d.accounts[0].selected = true;
    });
  },
  selectAccount(id: string) {
    update((d) => d.accounts.forEach((a) => (a.selected = a.id === id)));
  },

  toggleMod(id: string) {
    update((d) => {
      const m = d.mods.find((x) => x.id === id);
      if (m) m.enabled = !m.enabled;
    });
  },
  removeMod(id: string) {
    update((d) => {
      d.mods = d.mods.filter((m) => m.id !== id);
    });
  },
  installMod(mod: { id: string; name: string; loader: ModEntry["loader"]; version: string; mcVersion: string; author: string; description: string; date: string }) {
    if (state.mods.some((m) => m.id === mod.id)) return;
    const taskId = `task-${Date.now()}-${mod.id}`;
    update((d) => {
      d.tasks.unshift({ id: taskId, title: `安装模组 ${mod.name}`, kind: "mod", progress: 0, done: false });
    });
    simulateDownload(taskId, mod.name, "mod", mod.id, () => {
      update((d) => {
        if (!d.mods.some((m) => m.id === mod.id)) {
          d.mods.unshift({ ...mod, enabled: true, downloads: 0 });
        }
      });
    });
  },

  installPack(kind: PackKind, item: PackItem) {
    if (item.installed) return;
    const taskId = `task-${Date.now()}-${item.id}`;
    update((d) => {
      d.tasks.unshift({ id: taskId, title: `下載${labelFor(kind)} ${item.name}`, kind, progress: 0, done: false });
    });
    simulateDownload(taskId, item.name, kind, item.id);
  },
  removePack(kind: PackKind, id: string) {
    update((d) => {
      const list = packCollections[kind](d);
      const p = list.find((x) => x.id === id);
      if (p) p.installed = false;
    });
  },

  addServer(name: string, address: string) {
    update((d) => {
      d.servers.push({
        id: `sv-${Date.now()}`,
        name: name.trim() || address,
        address: address.trim(),
        players: "0 / 100",
        ping: Math.floor(20 + Math.random() * 160),
        motd: "新添加的服务器",
      });
    });
  },
  removeServer(id: string) {
    update((d) => {
      d.servers = d.servers.filter((s) => s.id !== id);
    });
  },

  updateSettings(patch: Partial<Settings>) {
    update((d) => {
      d.settings = { ...d.settings, ...patch };
    });
  },
  clearFinishedTasks() {
    update((d) => {
      d.tasks = d.tasks.filter((t) => !t.done);
    });
  },
};

function labelFor(kind: PackKind): string {
  switch (kind) {
    case "modpacks": return "整合包";
    case "resourcePacks": return "資源包";
    case "shaders": return "光影包";
    case "dataPacks": return "資料包";
  }
}



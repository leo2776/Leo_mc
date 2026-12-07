import { useSyncExternalStore } from "react";

export type SessionMode = "online" | "offline";

export interface Session {
  mode: SessionMode;
  username: string;
  token: string | null;
  backendUrl: string;
  online: boolean;
  lastSyncAt: string | null;
}

const KEY = "lml-session-v1";
export const DEFAULT_BACKEND = "https://4m2v9btjzxrh1.doubaoapps.com/app/app_17kf76s62ht";
function backendBase(input:string) {
  const base=(input.trim() || DEFAULT_BACKEND).replace(/\/+$/, "");
  return base === new URL(DEFAULT_BACKEND).origin ? DEFAULT_BACKEND : base;
}

function load(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const data=JSON.parse(raw) as Session; return {...data,backendUrl:backendBase(data.backendUrl)}; }
  } catch {
    /* ignore */
  }
  return null;
}

let session: Session | null = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot() {
  return session;
}

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSnapshot);
}

async function postJson(url: string, body: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const msg = json?.message || json?.error || `请求失败（${res.status}）`;
      throw new Error(msg);
    }
    if (!json) throw new Error("伺服器未回傳登入 API 資料"); return json;
  } finally {
    clearTimeout(timer);
  }
}

export const authActions = {
  loginOffline(name: string) {
    const username = name.trim() || "离线玩家";
    session = {
      mode: "offline",
      username,
      token: null,
      backendUrl: DEFAULT_BACKEND,
      online: false,
      lastSyncAt: null,
    };
    persist();
    emit();
  },

  async loginOnline(username: string, password: string, backendUrl: string) {
    const base = backendBase(backendUrl);
    const json = await postJson(`${base}/api/auth/login`, { username, password });
    const token: string | null = json.token || json.accessToken || json.access_token || null;
    session = {
      mode: "online",
      username: json.username || json.name || username,
      token,
      backendUrl: base,
      online: true,
      lastSyncAt: json.syncedAt || new Date().toISOString(),
    };
    persist();
    emit();
  },

  async registerOnline(username: string, password: string, backendUrl: string) {
    const base = backendBase(backendUrl);
    const json = await postJson(`${base}/api/auth/register`, { username, password });
    const token: string | null = json.token || json.accessToken || json.access_token || null;
    session = {
      mode: "online",
      username: json.username || json.name || username,
      token,
      backendUrl: base,
      online: true,
      lastSyncAt: json.syncedAt || new Date().toISOString(),
    };
    persist();
    emit();
  },

  logout() {
    session = null;
    persist();
    emit();
  },

  markSynced() {
    if (session) {
      session = { ...session, lastSyncAt: new Date().toISOString() };
      persist();
      emit();
    }
  },

  async checkBackend(): Promise<boolean> {
    if (!session) return false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${session.backendUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      return res.ok && !!res.headers.get("content-type")?.includes("json");
    } catch {
      return false;
    }
  },
};



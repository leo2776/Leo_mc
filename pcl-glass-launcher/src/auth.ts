import { useSyncExternalStore } from "react";

export type SessionMode = "online" | "offline";

export interface Session {
  mode: SessionMode;
  username: string;
  token: string | null;
  backendUrl: string;
  online: boolean;
  key?:string;
  expires?:number;
  lastSyncAt: string | null;
}

const KEY = "lml-session-v1";
export const DEFAULT_BACKEND="https://leomc.leoapp.cc.cd";
function load(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const data=JSON.parse(raw) as Session; if(data.mode==="online" && (!data.key||data.backendUrl!==DEFAULT_BACKEND||Number(data.expires)<Date.now()))return null;
    return {...data,backendUrl:DEFAULT_BACKEND}; }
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

async function login(op:string,name:string,password:string){
 const username=name.trim().normalize("NFKC");
 const host=window.lml!;
 const data=await host.cloud(op,{username,password});
 if(data.error)throw Error(data.error);
 const bytes=new TextEncoder();
 const material=await crypto.subtle.importKey("raw",bytes.encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:bytes.encode("LML backup v1:"+data.username.toLowerCase()),iterations:600000,hash:"SHA-256"},material,256);
 const key=await host.cloudKey(btoa(String.fromCharCode(...new Uint8Array(bits))),true);
 session={mode:"online",username:data.username,token:data.token,backendUrl:DEFAULT_BACKEND,online:true,lastSyncAt:null,key,expires:data.expires};
 persist();emit();
}
export async function cloud(op:string,body:unknown={}){
 const who=session;
 if(!who?.key||!who.token)throw Error("請先登入 LML 官網帳號");
 const data=await window.lml!.cloud(op,body,who.token);
 if(session?.token!==who.token)throw Error("帳號已切換");
 if(data.error)throw Error(data.error);
 return data;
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

  loginOnline:(name:string,pw:string,_base:string)=>login("login",name,pw),
  registerOnline:(name:string,pw:string,_base:string)=>login("register",name,pw),
  logout(){
    if(session?.token)void window.lml?.cloud("logout",{},session.token).catch(()=>{});
    session=null;persist();emit();
  },
  markSynced(time:string){
    if(session){session={...session,lastSyncAt:time};persist();emit()}
  },
  async checkBackend(){try{return !!(await window.lml?.cloud("health",{})).storage}catch{return false}}
};

export interface LoaderCatalog {
  game:string; loader:string; recommended:string; stale?:boolean;
  builds:{version:string;stable:boolean}[];
}
export interface AcceleratorItem {
  id:string; title:string; focus:string; status:string; version?:string; filename?:string;
}

export interface JavaState {
  available: boolean;
  source: "system" | "portable" | "none";
  path: string | null;
  downloading: boolean;
  progress: number;
}

export interface WorldSlot {slot:string;size:number;revision:string;updated:string|null;name:string}
export interface WorldCredentials {token:string;key:string}
export interface WorldChoice extends WorldCredentials {id:string;slot:string;world:string}

export interface LaunchAccount {
  server?:string;
  username: string;
  uuid?: string;
  type: "microsoft" | "offline";
  accessToken?: string;
  memoryMb?: number;
}

declare global {
  interface Window {
    lml?: {
      world:(action:"slots"|"worlds"|"redeem"|"restore",value:unknown,credentials:WorldCredentials)=>Promise<any>;
      cloud:(op:string,body:unknown,token?:string)=>Promise<any>;
      volunteer:(action:"status"|"start"|"stop"|"ranking",input?:{mib:number;ticket:string})=>Promise<any>;
      relay:(action:string,value?:string|number|{port?:number;code?:string;mode:"auto"|"official";ticket?:string|null})=>Promise<any>;
      cloudKey:(value:string,seal:boolean)=>Promise<string>;
      notice: () => Promise<{message:string;kind:string}|null>;
      checkUpdate: () => Promise<{current:string; supported:boolean; available:string|null}>;
      downloadUpdate: () => Promise<void>;
      restartUpdate: () => Promise<void>;
      onUpdateProgress: (listener:(progress:number)=>void) => () => void;
      windowControl: (action: "minimize" | "toggle-maximize" | "close") => Promise<void>;
      onWindowMaximized: (listener: (maximized: boolean) => void) => () => void;
      discoverInstances:()=>Promise<{id:string;version:string;loader:import("./data/types").Loader;loaderVersion?:string}[]>;
      lookupSkin:(name:string)=>Promise<{name:string;image:string}>;
      importSkin:()=>Promise<{name:string;image:string}|null>;
      readFavorites:()=>Promise<import("./views/ModPage").ModHit[]>;
      toggleFavorite:(mod:import("./views/ModPage").ModHit)=>Promise<import("./views/ModPage").ModHit[]>;
      news:()=>Promise<{title:string;date:string;text:string;readMoreLink?:string}[]>;
      installFabric:(version:string,instance:string)=>Promise<string>;
      instanceFiles:(instance:string,shader?:boolean)=>Promise<string[]>;
      downloadMod: (project: string, version: string, instance?:string,release?:string,shader?:boolean) => Promise<string>;
      getJavaState: () => Promise<JavaState>;
      ensureJava: () => Promise<JavaState>;
      chooseJava:()=>Promise<string>;
      loaderVersions:(game:string,loader:string,refresh:boolean)=>Promise<LoaderCatalog>;
      acceleratorPlan:(id:string,refresh?:boolean)=>Promise<{items:AcceleratorItem[]}>;
      applyAccelerator:(id:string,items:string[])=>Promise<{installed:string[]}>;
      undoAccelerator:(id:string)=>Promise<{removed:string[];unchanged:string[]}>;
      configureInstance:(version:string,settings:{loader:string;loaderVersion?:string;javaPath:string;memoryMb:number|null;args:string;uncapFps?:boolean})=>Promise<string>;
      listVersions: (force?:boolean) => Promise<{ id: string; type: string; url: string }[]>;
      downloadVersion: (id: string) => Promise<unknown>;
      launchVersion: (id: string, account: LaunchAccount, worldChoice?:WorldChoice) => Promise<{ pid: number; gameDir: string }>;
      onJavaProgress: (cb: (d: { progress: number; stage: string }) => void) => () => void;
      onDownloadProgress: (cb: (d: { id: string; stage: string; progress: number }) => void) => () => void;
      onLaunchLog: (cb: (d: { line: string }) => void) => () => void;
      onLaunchExit: (cb: (d: { code: number | null }) => void) => () => void;
    };
  }
}

const lml = () => window.lml;

export const isDesktop = () => typeof window !== "undefined" && !!window.lml;

export async function getJavaState(): Promise<JavaState | null> {
  return lml()?.getJavaState?.() ?? null;
}

export async function listRemoteVersions(force=false) {
  return (await lml()?.listVersions?.(force)) ?? [];
}

export async function downloadVersion(id: string) {
  return lml()?.downloadVersion?.(id);
}

export async function launchVersion(id: string, account: LaunchAccount, worldChoice?:WorldChoice) {
  return lml()?.launchVersion?.(id, account, worldChoice);
}

export function onLaunchLog(cb: (d: { line: string }) => void) {
  return lml()?.onLaunchLog?.(cb);
}

export function onLaunchExit(cb: (d: { code: number | null }) => void) {
  return lml()?.onLaunchExit?.(cb);
}

export function onDownloadProgress(cb: (d: { id: string; stage: string; progress: number }) => void) {
  return lml()?.onDownloadProgress?.(cb);
}

export function onJavaProgress(cb: (d: { progress: number; stage: string }) => void) {
  return lml()?.onJavaProgress?.(cb);
}









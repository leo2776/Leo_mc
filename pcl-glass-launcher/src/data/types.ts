export type Loader = "vanilla" | "forge" | "fabric" | "quilt" | "neoforge";
export type VersionKind = "release" | "snapshot" | "beta" | "old_alpha";
export type AccountType = "microsoft" | "offline";

export interface GameVersion {
  id: string;
  label: string;
  kind: VersionKind;
  loader: Loader;
  installed: boolean;
  isDefault: boolean;
  lastPlayed?: string;
  sizeMb: number;
  isolated: boolean;
}

export interface Account {
  id: string;
  type: AccountType;
  username: string;
  uuid: string;
  selected: boolean;
  hue: number;
}

export interface ModEntry {
  id: string;
  name: string;
  loader: Exclude<Loader, "vanilla">;
  version: string;
  mcVersion: string;
  enabled: boolean;
  author: string;
  downloads: number;
  description: string;
  date: string;
}

export interface PackItem {
  id: string;
  name: string;
  mcVersion: string;
  loader: string;
  author: string;
  installs: number;
  rating: number;
  hue: number;
  description: string;
  date: string;
  installed: boolean;
}

export interface ServerEntry {
  id: string;
  name: string;
  address: string;
  players: string;
  ping: number;
  motd: string;
}

export interface DownloadTask {
  id: string;
  title: string;
  kind: "version" | "mod" | "pack" | "modpack" | "resource" | "shader" | "data" | "modpacks" | "resourcePacks" | "shaders" | "dataPacks";
  progress: number; // 0..1
  done: boolean;
}

export interface Settings {
  profileMode: "portable" | "custom";
  profileDir: string;
  memoryMb: number;
  jvmArgs: string;
  javaPath: string;
  javaAuto: boolean;
  downloadSource: string;
  versionIsolation: boolean;
  fullscreen: boolean;
  windowWidth: number;
  windowHeight: number;
  theme: "dark" | "light" | "auto";
  compactSidebar?: boolean;
  autoMemory?: boolean;
  reduceMotion?: boolean;
  backgroundMusic: boolean;
  showNews: boolean;
  closeOnLaunch: boolean;
}

export interface AppState {
  versions: GameVersion[];
  accounts: Account[];
  mods: ModEntry[];
  modpacks: PackItem[];
  resourcePacks: PackItem[];
  shaders: PackItem[];
  dataPacks: PackItem[];
  servers: ServerEntry[];
  tasks: DownloadTask[];
  settings: Settings;
}



const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFile, spawn } = require("node:child_process");
const https = require("node:https");
const { URL } = require("node:url");
const { promisify } = require("node:util");
const { pipeline } = require("node:stream/promises");
const AdmZip = require("adm-zip");
const { eachLimit, concurrency, verify, rememberDownload, readAssetCache, heapMb } = require("./launch-cache.cjs");

const MANIFEST_URL = "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json";
const javaDownloads=new Map();
const loaders = require("./loader-builds.cjs");

let userData = "";
let send = () => {};

function init(deps) {
  userData = deps.userData;
  send = deps.send || (() => {});
}

const dirs = {
  versions: (id) => path.join(userData, "versions", id),
  libraries: () => path.join(userData, "libraries"),
  assets: () => path.join(userData, "assets"),
  natives: (id) => path.join(userData, "natives", id),
  instances: (id) => path.join(userData, "instances", id),
  jre: () => path.join(userData, "jre"),
};

function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

/* ------------------------------ 网络工具 ------------------------------ */

function getJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "LML/1.0" } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(getJson(new URL(res.headers.location, url).href));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let body = "";
        res.on("error", reject);
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      })
      .setTimeout(15000,function(){this.destroy(new Error("伺服器連線逾時"));}).on("error", reject);
  });
}

const transfers = new Map();
function downloadFile(url, dest, onProgress, expected, cache) {
  const key = dest + "\0" + (expected?.sha1 || url);
  if (!transfers.has(key)) {
    transfers.set(key, retryDownload(url, dest, onProgress, expected, cache).finally(() => transfers.delete(key)));
  }
  return transfers.get(key);
}

async function retryDownload(url, dest, onProgress, expected, cache) {
  for (let attempt = 0; ; attempt++) {
    try { return await downloadOnce(url, dest, onProgress, expected, cache); }
    catch (error) {
      if (attempt >= 2 || /HTTP 40[134]/.test(error.message)) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}
async function downloadOnce(url, dest, onProgress, expected, cache) {
  if (expected && await verify(dest, expected, cache)) return dest;
  const hash = expected && crypto.createHash("sha1");
  let received = 0;
  const partial = `${dest}.${crypto.randomUUID()}.part`;
  try {
    await new Promise((resolve, reject) => {
    const doGet = (u, redirects = 0) => {
      https
        .get(u, { headers: { "User-Agent": "LML/1.0" } }, (res) => {
          if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
            res.resume();
            if (redirects > 5) return reject(new Error("Too many redirects"));
            return doGet(new URL(res.headers.location, u).href, redirects + 1);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`HTTP ${res.statusCode}`));
          }
          ensureDir(path.dirname(dest));
          const total = Number(res.headers["content-length"] || 0);
          let lastReport = 0;
          const ws = fs.createWriteStream(partial);
          res.on("data", (c) => {
            received += c.length;
            hash?.update(c);
            if (onProgress && (Date.now() - lastReport >= 80 || received === total)) {
              onProgress(total ? received / total : 0);
              lastReport = Date.now();
            }
          });
          pipeline(res, ws).then(resolve, reject);
        })
        .setTimeout(30000, function () { this.destroy(new Error("下载连接逾时")); })
        .on("error", reject);
    };
    doGet(url);
    });
    if (expected && ((expected.size !== undefined && received !== expected.size) || hash.digest("hex") !== expected.sha1)) {
      throw new Error("檔案校驗失敗 " + path.basename(dest));
    }
    await fs.promises.rename(partial, dest);
    if (expected) await rememberDownload(dest, expected, cache);
    return dest;
  } finally {
    await fs.promises.rm(partial, { force: true });
  }
}

/* ------------------------------ Java 管理 ------------------------------ */

function javaExe() {
  return process.platform === "win32" ? "java.exe" : "java";
}

function scanJava(root) {
  if (!fs.existsSync(root)) return null;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "bin") {
          const exe = path.join(full, javaExe());
          if (fs.existsSync(exe)) return exe;
        } else {
          stack.push(full);
        }
      }
    }
  }
  return null;
}

function systemJava() {
  const home = process.env.JAVA_HOME;
  if (home) {
    const exe = path.join(home, "bin", javaExe());
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

function javaState() {
  const portable = scanJava(dirs.jre());
  if (portable) return { available: true, source: "portable", path: portable, downloading: false, progress: 1 };
  const sys = systemJava();
  if (sys) return { available: true, source: "system", path: sys, downloading: false, progress: 1 };
  return { available: false, source: "none", path: null, downloading: false, progress: 0 };
}

function javaMajor(exe) {
  return new Promise(resolve=>{
    if(!exe) return resolve(0);
    const consoleExe=exe.replace(/javaw\.exe$/i,"java.exe");
    execFile(consoleExe,["-version"],{windowsHide:true,timeout:8000},(_err,out,stderr)=>{
      const match=(stderr+out).match(/version "(?:1\.)?(\d+)/);
      resolve(match?Number(match[1]):0);
    });
  });
}

async function ensureJava(major=21, explicit="") {
  if(explicit) {
    const actual=await javaMajor(explicit);
    if(actual!==major) throw Error("此版本需要 Java "+major+"，指定的 Java 為 "+(actual||"無法執行")+"。請改用自動選擇或指定相容版本。");
    return {available:true,path:explicit,source:"custom",downloading:false,progress:1};
  }
  const root=path.join(dirs.jre(),String(major));
  for(const candidate of [scanJava(root),scanJava(dirs.jre()),systemJava()]){
    if(candidate && await javaMajor(candidate)===major) return {available:true,path:candidate,source:"available",downloading:false,progress:1};
  }
  if(!javaDownloads.has(root)) javaDownloads.set(root,downloadJava(root,major).finally(()=>javaDownloads.delete(root)));
  return javaDownloads.get(root);
}

async function downloadJava(root,major) {
  const arch=process.arch==="arm64"?"aarch64":"x64";
  const url="https://api.adoptium.net/v3/binary/latest/"+major+"/ga/windows/"+arch+"/jre/hotspot/normal/eclipse?project=jdk";
  const archive=path.join(root,"runtime.zip");
  send("lml:java:progress",{progress:0,stage:"下載 Java "+major+"…"});
  await downloadFile(url,archive,p=>send("lml:java:progress",{progress:p*.8,stage:"下載 Java "+major+"…"}));
  try {new AdmZip(archive).extractAllTo(root,true);}
  finally {fs.rmSync(archive,{force:true});}
  const exe=scanJava(root);
  if(await javaMajor(exe)!==major) throw Error("未找到可執行的 Java "+major);
  send("lml:java:progress",{progress:1,stage:"Java "+major+" 已就緒"});
  return {available:true,source:"portable",path:exe,downloading:false,progress:1};
}
/* ------------------------------ 版本清单 ------------------------------ */

let manifestRequest;
async function fetchManifest(force=false) {
  const cache=path.join(userData,"version-list.json");
  let previous;
  try {previous=JSON.parse(fs.readFileSync(cache,"utf8"));} catch {}
  if (!force && previous?.versions?.length && Date.now()-previous.time < 600000) return previous.versions;
  if (!manifestRequest) manifestRequest=readManifest().then(versions=>{
    if(!versions.length) throw Error("版本清單是空的");
    ensureDir(userData);
    fs.writeFileSync(cache+".tmp",JSON.stringify({time:Date.now(),versions}));
    fs.renameSync(cache+".tmp",cache);
    return versions;
  }).catch(error=>{if(previous?.versions?.length && !force)return previous.versions;throw error;}).finally(()=>{manifestRequest=null;});
  if(previous?.versions?.length && !force){manifestRequest.catch(()=>{});return previous.versions;}
  return manifestRequest;
}
async function readManifest() {
  const json = await getJson(MANIFEST_URL);
  return (json.versions || []).map((v) => ({
    id: v.id,
    type: v.type,
    url: v.url,
    releaseTime: v.releaseTime,
  }));
}

async function fetchVersion(id) {
  const cache=path.join(dirs.versions(id),"official-version.json");
  try {const cached=JSON.parse(fs.readFileSync(cache,"utf8"));if(cached.id===id && cached.downloads?.client?.sha1) return cached;} catch {}
  const manifest = await fetchManifest();
  const entry = manifest.find((v) => v.id === id);
  if (!entry) throw new Error(`未找到版本 ${id}`);
  const version=await getJson(entry.url);
  if(version.id!==id || !version.downloads?.client?.sha1) throw Error("官方版本資料不完整");
  ensureDir(path.dirname(cache));
  const temp=cache+"."+crypto.randomUUID();
  fs.writeFileSync(temp,JSON.stringify(version));
  fs.renameSync(temp,cache);
  return version;
}

/* ------------------------------ 规则判定 ------------------------------ */

function arch() {
  return process.arch === "ia32" ? "x86" : process.arch;
}

function libApplies(lib) {
  const rules = lib.rules;
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    const os = r.os || {};
    let match = true;
    const osName = { win32: "windows", darwin: "osx" }[process.platform] || process.platform;
    if (os.name && os.name !== osName) match = false;
    if (os.arch && os.arch !== arch()) match = false;
    if (match) allowed = r.action === "allow";
  }
  return allowed;
}

/* ------------------------------ 版本下载 ------------------------------ */

function libPath(lib) {
  if (lib.downloads?.artifact?.path) return lib.downloads.artifact.path;
  const parts = lib.name.split(":");
  const [group, name, version] = parts;
  const groupPath = group.replace(/\./g, "/");
  const file = `${name}-${version}.jar`;
  return path.join(groupPath, name, version, file);
}

const activeDownloads = new Map();

function downloadVersion(id, force = false) { return prepareVersion(id, force); }
function prepareVersion(id, force, metadata) {
  if (force && activeDownloads.has(id)) return activeDownloads.get(id).then(() => downloadVersion(id, true));
  if (!activeDownloads.has(id)) {
    activeDownloads.set(id, installVersion(id, force, metadata).finally(() => activeDownloads.delete(id)));
  }
  return activeDownloads.get(id);
}

async function installVersion(id, force, metadata) {
  if(!/^[\w][\w.-]*$/.test(id)) throw Error("無效的 Minecraft 版本");
  const version = metadata?.id === id ? metadata : await fetchVersion(id);
  let previousStage, lastReport = 0;
  const report = (stage, p) => {
    if (stage === previousStage && Date.now() - lastReport < 100 && p < 1) return;
    previousStage = stage;
    lastReport = Date.now();
    send("lml:download:progress", { id, stage, progress: Math.min(1, p) });
  };

  // 1. 客户端 jar
  ensureDir(dirs.versions(id));
  const clientJar = path.join(dirs.versions(id), `${id}.jar`);
  report("下载游戏核心文件…", 0.05);
  const client = version.downloads.client;
  await downloadFile(client.url, clientJar, (p) => report("下载游戏核心文件…", 0.05 + p * 0.2), client);

  // 2. 库与 natives
  ensureDir(dirs.libraries());
  const nativesDir = dirs.natives(id);
  ensureDir(nativesDir);
  const libs = (version.libraries || []).filter(libApplies);
  let li = 0;
  await eachLimit(libs, concurrency.libraries, async lib => {
    if (lib.downloads && lib.downloads.artifact) {
      const jarPath = path.join(dirs.libraries(), libPath(lib));
      const artifact = lib.downloads.artifact;
      await downloadFile(artifact.url, jarPath, undefined, artifact);
    }
    const nativesKey = { win32: "windows", darwin: "osx" }[process.platform] || process.platform;
    if (lib.natives && lib.natives[nativesKey] && lib.downloads && lib.downloads.classifiers) {
      const classifier = lib.natives[nativesKey].replace("${arch}", process.arch === "ia32" ? "32" : "64");
      const native = lib.downloads.classifiers[classifier];
      if (native) {
        const archive = path.join(dirs.libraries(), native.path);
        await downloadFile(native.url, archive, undefined, native);
        const zip=new AdmZip(archive);
        for(const entry of zip.getEntries()){
          if(entry.isDirectory || entry.entryName.startsWith("META-INF/")) continue;
          const target=path.resolve(nativesDir,entry.entryName);
          if(!target.startsWith(path.resolve(nativesDir)+path.sep))throw Error("無效的原生程式庫路徑");
          // Windows locks loaded DLLs. Only replace changed bytes.
          if(fs.existsSync(target) && fs.readFileSync(target).equals(entry.getData()))continue;
          zip.extractEntryTo(entry,nativesDir,true,true);
        }
      }
    }
    report("下载依赖库…", 0.25 + (++li / libs.length) * 0.35);
  });

  // 3. 资源索引与资产
  if (version.assetIndex) {
    ensureDir(path.join(dirs.assets(), "indexes"));
    const indexFile = path.join(dirs.assets(), "indexes", `${version.assetIndex.id}.json`);
    await downloadFile(version.assetIndex.url, indexFile, undefined, version.assetIndex);
    const index = JSON.parse(await fs.promises.readFile(indexFile, "utf8"));
    const objects = [...new Map(Object.values(index.objects || {}).map((obj) => [obj.hash, obj])).values()];
    const cache = await readAssetCache(dirs.assets(), version.assetIndex.sha1, force);
    let done = 0;
    await eachLimit(objects, concurrency.assets, async ({ hash, size }) => {
      if (!/^[a-f0-9]{40}$/.test(hash)) throw Error("資源索引不完整");
      const subdir = hash.slice(0, 2);
      const dest = path.join(dirs.assets(), "objects", subdir, hash);
      const url = "https://resources.download.minecraft.net/" + subdir + "/" + hash;
      await downloadFile(url, dest, undefined, { sha1: hash, size }, cache);
      if (++done % 10 === 0) report("下载游戏资源…", 0.6 + (done / objects.length) * 0.39);
    });
    await cache.save();
  }

  report("完成", 1);
  return version;
}

/* ------------------------------ 离线账号 ------------------------------ */

function offlineUUID(name) {
  const hash = crypto.createHash("md5").update(`OfflinePlayer:${name}`, "utf8").digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return hash.toString("hex").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}

/* ------------------------------ 启动 ------------------------------ */

function buildClasspath(version, clientJar, fabricJars=[], gameDir="", loaderRoot=path.join(gameDir,"fabric-libraries")) {
  const entries=new Map();
  function add(relative,root) {
    const parts=relative.replaceAll("\\","/").split("/");
    const file=parts.pop();
    const versionPart=parts.pop();
    const artifact=parts.at(-1);
    const stem=artifact+"-"+versionPart;
    const key=file.startsWith(stem) ? parts.join("/") + file.slice(stem.length) : relative;
    if(!entries.has(key)) entries.set(key,path.join(root,relative));
  }
  for(const jar of fabricJars) add(jar,loaderRoot);
  for(const lib of (version.libraries||[]).filter(libApplies)){
    if(lib.downloads?.artifact) add(libPath(lib),dirs.libraries());
  }
  return [...entries.values(),clientJar].join(path.delimiter);
}
function replaceArgs(args, map) {
  return args.map((a) =>
    Object.entries(map).reduce((acc, [k, v]) => acc.split(`\${${k}}`).join(String(v ?? "")), a)
  );
}

const activeGames = new Set();
const accelerator = require("./accelerator.cjs").createAccelerator({
  instanceDir, getJson, downloadFile, running:id=>activeGames.has(id)
});

async function launchVersion(id, account, afterExit) {
  if (accelerator.busy(id) || activeGames.has(id)) throw Error("此實例正在更新或執行中");
  activeGames.add(id);
  try { return await startGame(id, account, afterExit); }
  catch (error) { activeGames.delete(id); throw error; }
}

async function startGame(id, account, afterExit) {
  if(account.type==="microsoft" && !account.accessToken) throw Error("此 Microsoft 帳號尚未授權，請使用離線帳號或官方 Minecraft Launcher。");
  const gameDir = instanceDir(id);
  const settingsFile=path.join(gameDir,"launch-settings.json");
  const settings=fs.existsSync(settingsFile)?JSON.parse(fs.readFileSync(settingsFile,"utf8")):{};
  const marker=path.join(gameDir,"fabric.json");
  const fabric=(!settings.loader || ["fabric","quilt"].includes(settings.loader)) && fs.existsSync(marker)?JSON.parse(fs.readFileSync(marker,"utf8")):null;
  const game = settings.version || fabric?.version || id;
  if (!/^[\w][\w.-]*$/.test(game)) throw Error("無效的 Minecraft 版本");
  const meta = await fetchVersion(game);
  const [version, java] = await Promise.all([
    prepareVersion(game, false, meta), ensureJava(meta.javaVersion?.majorVersion || 8, settings.javaPath)
  ]);

  const clientJar = path.join(dirs.versions(version.id), `${version.id}.jar`);

  ensureDir(gameDir);
  const assetsDir = dirs.assets();
  const assetIndex = version.assetIndex ? version.assetIndex.id : "legacy";
  const forge=settings.forgeProfile?JSON.parse(fs.readFileSync(path.join(dirs.versions(settings.forgeProfile),settings.forgeProfile+".json"),"utf8")):null;
  const forgeJars=(forge?.libraries || []).filter(lib=>libApplies(lib) && lib.downloads?.artifact).map(lib=>libPath(lib)).filter(relative=>fs.existsSync(path.join(dirs.libraries(),relative)));
  const loaderRoot = fabric?.shared ? path.join(dirs.libraries(), "lml-meta") : path.join(gameDir, "fabric-libraries");
  if (fabric?.shared) {
    if (!fabric.jars?.length || fabric.jars.some(jar => !fs.existsSync(path.join(loaderRoot,jar)))) {
      await installFabric(version.id,id,fabric.framework,fabric.loader);
    }
  }
  const classpath=forge?buildClasspath(version,clientJar,forgeJars,gameDir,dirs.libraries()):buildClasspath(version,clientJar,fabric?.jars,gameDir,loaderRoot);
  const uuid = account.uuid || offlineUUID(account.username);

  const map = {
    natives_directory: dirs.natives(version.id),
    classpath,
    "classpath_separator": process.platform === "win32" ? ";" : ":",
    launcher_name: "LML",
    launcher_version: "1.13.1",
    library_directory: dirs.libraries(),
    assets_root: assetsDir,
    assets_index_name: assetIndex,
    auth_player_name: account.type === "offline" && !/^[A-Za-z0-9_]{1,16}$/.test(account.username) ? "Leo_" + offlineUUID(account.username).slice(0, 8) : account.username,
    auth_uuid: uuid,
    clientid: "",
    auth_xuid: "",
    auth_access_token: account.accessToken || "offline",
    auth_session: account.accessToken || "offline",
    user_type: account.type === "microsoft" ? "msa" : "legacy",
    version_name: forge?.id || version.id,
    game_directory: gameDir,
    version_type: version.type,
    resolution_width: "1280",
    resolution_height: "720",
    quickPlayPath: "",
    quickPlaySingleplayer: "",
    quickPlayMultiplayer: "",
    quickPlayRealms: "",
  };

  let jvmArgs = [];
  let gameArgs = [];
  if (version.arguments) {
    jvmArgs = replaceArgs([...(version.arguments.jvm || []),...(forge?.arguments.jvm || [])].filter((x) => typeof x === "string"), map);
    if(forge) jvmArgs=jvmArgs.map(arg=>arg.startsWith("-DignoreList=")?arg+","+path.basename(clientJar):arg);
    gameArgs = replaceArgs([...(version.arguments.game || []),...(forge?.arguments.game || [])].filter((x) => typeof x === "string"), map);
  } else if (version.minecraftArguments) {
    jvmArgs = ["-Djava.library.path="+dirs.natives(version.id), "-cp", classpath];
    gameArgs = replaceArgs(version.minecraftArguments.split(" "), map);
  }

  if(account.server){
    const match=/^([a-zA-Z0-9_][a-zA-Z0-9._-]{0,252}|\[[0-9a-fA-F:]+\])(?::([0-9]{1,5}))?$/.exec(account.server);
    if(!match||Number(match[2]||25565)>65535||Number(match[2]||25565)<1)throw Error("伺服器位址不正確");
    const [major,minor]=version.id.split(".").map(Number);
    if(major>1||major===1&&minor>=20||version.arguments?.game?.some(x=>JSON.stringify(x).includes("--quickPlayMultiplayer")))gameArgs.push("--quickPlayMultiplayer",account.server);
    else gameArgs.push("--server",match[1],"--port",match[2]||"25565");
  }
  const maximum=settings.memoryMb || account.memoryMb || heapMb(instanceFiles(id).length);
  send("lml:launch:log", { line: "JVM 記憶體上限 " + maximum + " MiB" });
  const memory=[`-Xms${Math.min(maximum,512)}M`,`-Xmx${maximum}M`];
  const cmd = [
    ...memory,
    ...jvmArgs,
    ...(settings.jvmArgs || []),
    forge?.mainClass || fabric?.mainClass || version.mainClass,
    ...gameArgs,
  ];

  send("lml:launch:log", { line: `启动：${java.path}` });
  send("lml:launch:log", { line: `Minecraft ${version.id} · Java ${version.javaVersion?.majorVersion || 8}` });

  // Keep Java independent of the launcher window. Use the matching GUI runtime on Windows.
  const gui=java.path.replace(/java[.]exe$/i,"javaw.exe");
  const exe=process.platform==="win32" && fs.existsSync(gui)?gui:java.path;
  const child=spawn(exe,cmd,{cwd:gameDir,env:process.env,detached:true,windowsHide:true,stdio:["ignore","pipe","pipe"]});
  let buffer="",timer=null,dropped=false;
  function flush(){
    clearTimeout(timer);
    timer=null;
    const line=buffer.trimEnd();
    buffer="";
    if(line)send("lml:launch:log",{line:(dropped?"… 部分輸出已省略，完整遊戲紀錄請查看 logs/latest.log\n":"")+line});
    dropped=false;
  }
  function collect(text){
    buffer+=text;
    if(buffer.length>8192){buffer=buffer.slice(-8192);dropped=true;}
    timer??=setTimeout(flush,350);
  }
  child.on("error",error=>collect(error.message));
  for(const stream of [child.stdout,child.stderr]){
    stream.setEncoding("utf8");
    stream.on("data",collect);
    stream.on("error",error=>collect(error.message));
  }
  child.on("close", (code) => {
    activeGames.delete(id);
    flush();
    send("lml:launch:exit", { code });
    if(code===0 && afterExit)void Promise.resolve().then(afterExit).catch(error=>send("lml:launch:log",{line:"存檔備份失敗："+error.message}));
  });
  return { pid: child.pid, gameDir };
}

function instanceDir(id) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)) throw Error("無效的實例");
  return dirs.instances(id);
}
function instanceFiles(id,shader=false) {
  const folder=path.join(instanceDir(id),shader?"shaderpacks":"mods");
  return fs.existsSync(folder)?fs.readdirSync(folder).filter(name=>name.endsWith(shader?".zip":".jar")).sort():[];
}
function loaderVersions(game, loader, refresh = false) {
  return loaders.catalog(userData, game, loader, refresh);
}

async function checksum(url) {
  const res = await fetch(url + ".sha1", {signal:AbortSignal.timeout(15000)});
  if (!res.ok) throw Error("無法取得檔案校驗碼 HTTP " + res.status);
  const value = (await res.text()).trim().split(/\s/)[0].toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(value)) throw Error("無效的檔案校驗碼");
  return value;
}

async function installFabric(version,id,framework="fabric",pinned="") {
  if (!["fabric","quilt"].includes(framework)) throw Error("無效的模組載入器");
  const folder = instanceDir(id);
  const loader = await loaders.resolveBuild(userData,version,framework,pinned);
  const base = loaders.base[framework] + version;
  const profileFile = path.join(userData,".lml-loaders",framework + "-" + version + "-" + loader + ".profile");
  let profile;
  try {
    const prior = JSON.parse(await fs.promises.readFile(profileFile,"utf8"));
    if (prior.inheritsFrom === version && prior.libraries?.length && prior.libraries.every(x=>x.sha1)) profile=prior;
  } catch { /* Cache is optional. */ }
  const cached = !!profile;
  if (!profile) profile = await getJson(base + "/" + loader + "/profile/json");
  if (profile.inheritsFrom !== version || !profile.mainClass || !profile.libraries?.length)
    throw Error("載入器設定不符合所選遊戲版本");
  const files = profile.libraries.map(lib => {
    const parts = lib.name.split(":");
    if (parts.length !== 3 || !parts.every(part => /^[\w+.-]+$/.test(part) && !part.includes("..") && !part.startsWith(".")))
      throw Error("不支援的程式庫格式 " + lib.name);
    const [group, name, v] = parts;
    const relative = group.replaceAll(".","/") + "/" + name + "/" + v + "/" + name + "-" + v + ".jar";
    const url = new URL(relative, lib.url);
    if (url.protocol !== "https:" || !["maven.fabricmc.net","maven.quiltmc.org","libraries.minecraft.net","repo.maven.apache.org"].includes(url.hostname))
      throw Error("無效的程式庫網址");
    return { relative, url:url.href, sha1:lib.sha1, size:lib.size };
  });
  if (!files.some(f => f.relative.includes("/" + framework + "-loader/" + loader + "/")))
    throw Error("回傳的載入器與指定版本不同");
  await eachLimit(files, concurrency.libraries, async file => {
    const dest = path.join(dirs.libraries(), "lml-meta", file.relative);
    file.sha1 ||= await checksum(file.url);
    await downloadFile(file.url, dest, undefined, {sha1:file.sha1, size:file.size});
  });
  if (!cached) {
    const part = profileFile + "." + crypto.randomUUID();
    try {
      const libraries = profile.libraries.map((lib,i)=>({...lib,sha1:files[i].sha1}));
      await fs.promises.mkdir(path.dirname(profileFile),{recursive:true});
      await fs.promises.writeFile(part,JSON.stringify({...profile,libraries}));
      await fs.promises.rename(part,profileFile);
    } catch { await fs.promises.rm(part,{force:true}).catch(()=>{}); }
  }
  await fs.promises.mkdir(folder,{recursive:true});
  const marker = path.join(folder,"fabric.json");
  const temp = marker + "." + crypto.randomUUID();
  const info = {version,loader,framework,shared:true,jars:files.map(f=>f.relative),mainClass:profile.mainClass};
  await fs.promises.writeFile(temp,JSON.stringify(info));
  await fs.promises.rename(temp,marker);
  return loader;
}

async function downloadMod(project, version, instance=version, releaseId, shader=false) {
  if (!/^[a-zA-Z0-9]+$/.test(project) || !/^[0-9][a-zA-Z0-9.-]+$/.test(version)) throw new Error("無效的版本");
  const dir=instanceDir(instance);
  const marker=path.join(dir,"fabric.json");
  const settingsFile=path.join(dir,"launch-settings.json");
  const settings=fs.existsSync(settingsFile)?JSON.parse(fs.readFileSync(settingsFile,"utf8")):null;
  if(!fs.existsSync(marker) && !settings?.forgeProfile) throw Error("原版無法載入模組或光影。請先安裝模組框架。");
  const profile=settings?.forgeProfile?{framework:settings.loader,version:settings.version}:JSON.parse(fs.readFileSync(marker,"utf8"));
  if(profile.version!==version) throw Error("目標實例的遊戲版本不符");
  if(shader && !instanceFiles(instance).some(name=>/^iris[-_]/i.test(name))) throw Error("請先在此實例安裝相容的 Iris Shaders");
  const platforms=shader ? ["iris"] : [profile.framework || "fabric"];
  const releases = await getJson("https://api.modrinth.com/v2/project/" + project + "/version?game_versions=" + encodeURIComponent(JSON.stringify([version])) + "&loaders=" + encodeURIComponent(JSON.stringify(platforms)));
  const release=releaseId ? releases.find(r=>r.id===releaseId) : releases[0];
  const file = release?.files.find(f => f.primary) || release?.files[0];
  if (!file || new URL(file.url).hostname !== "cdn.modrinth.com" || !(shader?/^[\w.+ -]+\.zip$/i:/^[\w.+ -]+\.jar$/i).test(file.filename)) throw new Error("找不到相容的 Fabric 模組");
  await downloadFile(file.url, path.join(dir,shader?"shaderpacks":"mods", file.filename), undefined, {size:file.size,sha1:file.hashes.sha1});
  return file.filename;
}
let installerQueue=Promise.resolve();

async function installForgeFamily(version,id,framework,settings) {
  const isNeo = framework === "neoforge";
  const origin = isNeo ? "https://maven.neoforged.net/releases/" : "https://maven.minecraftforge.net/";
  const group = isNeo ? "net/neoforged/neoforge" : "net/minecraftforge/forge";
  const build = isNeo ? settings.loaderVersion : version + "-" + settings.loaderVersion;
  const game = await downloadVersion(version);
  const known = isNeo ? "neoforge-" + build : version + "-forge-" + settings.loaderVersion;
  try {
    const profile = JSON.parse(await fs.promises.readFile(path.join(dirs.versions(known),known+".json"),"utf8"));
    if (profile.id === known && profile.inheritsFrom === version && profile.mainClass && profile.arguments && profile.libraries?.length) {
      const jars = profile.libraries.filter(libApplies).map(lib=>lib.downloads?.artifact).filter(Boolean);
      if (jars.length && jars.every(jar => {
        const info = fs.statSync(path.join(dirs.libraries(),jar.path), {throwIfNoEntry:false});
        return info?.isFile() && info.size && (!jar.size || info.size === jar.size);
      })) return known;
    }
  } catch { /* An incomplete loader installation must be repaired. */ }
  const java=await ensureJava(game.javaVersion?.majorVersion || 21,settings.javaPath);
  const artifact=group.split("/").at(-1);
  const installer = path.join(userData,".lml-installers",artifact+"-"+build+"-installer.jar");
  const location = origin + group + "/" + build + "/" + path.basename(installer);
  await downloadFile(location, installer, undefined, {sha1:await checksum(location)});
  const archive=new AdmZip(installer);
  const loader=JSON.parse(archive.readAsText("version.json"));
  if(loader.inheritsFrom!==version || loader.id!==known || !/^[\w.-]+$/.test(loader.id)) throw Error("安裝檔的目標 Minecraft 版本不符");
  const officialProfiles=path.join(userData,"launcher_profiles.json");
  if(!fs.existsSync(officialProfiles)) fs.writeFileSync(officialProfiles,JSON.stringify({profiles:{},version:3}),{flag:"wx"});
  const baseFile=path.join(dirs.versions(version),version+".json");
  if(!fs.existsSync(baseFile)) fs.writeFileSync(baseFile,JSON.stringify(game));
  await promisify(execFile)(java.path,["-jar",installer,"--installClient",userData],{cwd:path.dirname(installer),windowsHide:true,timeout:240000,maxBuffer:12*1024*1024});
  const output=path.join(dirs.versions(loader.id),loader.id+".json");
  if(!fs.existsSync(output)) throw Error("安裝程式未產生可啟動的 "+framework+" 設定");
  const profile=JSON.parse(fs.readFileSync(output,"utf8"));
  if(!profile.mainClass || !profile.arguments) throw Error("此框架版本的啟動格式不受支援");
  return profile.id;
}
async function configureInstance(version,settings) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(version) || !["fabric","quilt","vanilla","forge","neoforge"].includes(settings.loader)) throw Error("無效的安裝設定");
  if(settings.javaPath && (!path.isAbsolute(settings.javaPath) || !/^javaw?\.exe$/i.test(path.basename(settings.javaPath)) || !fs.existsSync(settings.javaPath))) throw Error("請選擇有效的 Java 執行檔");
  if(settings.memoryMb!=null && (!Number.isInteger(settings.memoryMb)||settings.memoryMb<512||settings.memoryMb>65536)) throw Error("記憶體範圍為 512–65536 MB");
  const jvmArgs=(settings.args || "").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(jvmArgs.some(x=>!x.startsWith("-") || /^-Xm[xs]/i.test(x))) throw Error("每行請輸入一個 JVM 參數，記憶體請使用專屬欄位");
  const base=settings.loader==="vanilla"?version:version+"-"+settings.loader;
  ensureDir(path.join(userData,"instances"));
  let id=base, number=0, dir;
  while(true) {
    dir=instanceDir(id);
    try {fs.mkdirSync(dir);break;}
    catch(error) {
      if(error.code!=="EEXIST")throw error;
      id=base+"-copy-"+(++number);
    }
  }
  try {
  const pending=path.join(dir,".installing");
  fs.writeFileSync(pending,"");
  let forgeProfile;
  const loaderVersion = settings.loader === "vanilla" ? undefined :
    await loaders.resolveBuild(userData,version,settings.loader,settings.loaderVersion || "");
  if(["forge","neoforge"].includes(settings.loader)) {
    const install=installerQueue.then(()=>installForgeFamily(version,id,settings.loader,{...settings,loaderVersion}));
    installerQueue=install.catch(()=>{});
    forgeProfile=await install;
  }
  else if(loaderVersion) await installFabric(version,id,settings.loader,loaderVersion);
  if(settings.uncapFps) {
    const options=path.join(dir,"options.txt");
    const before=fs.existsSync(options)?fs.readFileSync(options,"utf8"):"";
    const lines=before.split(/\r?\n/).filter(line=>line && !/^(maxFps|enableVsync):/.test(line));
    fs.writeFileSync(options,[...lines,"maxFps:260","enableVsync:false",""].join("\n"));
  }
  const filename=path.join(dir,"launch-settings.json");
  const temp=filename+"."+crypto.randomUUID();
  fs.writeFileSync(temp,JSON.stringify({version,loader:settings.loader,loaderVersion,forgeProfile,javaPath:settings.javaPath,memoryMb:settings.memoryMb,jvmArgs}));
  fs.renameSync(temp,filename);
  fs.rmSync(pending,{force:true});
  return id;
  } catch (error) {
    // Only quarantine the directory exclusively created above. Preserve files for recovery.
    try {
      const failed=path.join(userData,"failed-installs");
      ensureDir(failed);
      fs.renameSync(dir,path.join(failed,id+"-"+crypto.randomUUID()));
    } catch (cleanup) { throw Error(error.message+"（未完成的安裝保留在 "+dir+"）",{cause:error}); }
    throw error;
  }
}
function discoverInstances() {
  const root=path.join(userData,"instances");
  if(!fs.existsSync(root)) return [];
  const found=[];
  for(const entry of fs.readdirSync(root,{withFileTypes:true})) {
    if(!entry.isDirectory() || !/^[\w][\w.-]*$/.test(entry.name)) continue;
    const folder=path.join(root,entry.name);
    const read=name=>{try{return JSON.parse(fs.readFileSync(path.join(folder,name),"utf8"));}catch{return null;}};
    const settings=read("launch-settings.json");
    if(!settings && fs.existsSync(path.join(folder,".installing"))) continue;
    const loaderProfile=read("fabric.json");
    const version=settings?.version || loaderProfile?.version || entry.name.replace(/-(fabric|quilt|forge|neoforge)$/,"");
    if(!/^[\w][\w.-]*$/.test(version)) continue;
    const loader=settings?.loader || (loaderProfile ? loaderProfile.framework || "fabric" : "vanilla");
    if(!["vanilla","fabric","quilt","forge","neoforge"].includes(loader)) continue;
    if(!settings && !loaderProfile && !fs.existsSync(path.join(dirs.versions(version),version+".jar"))) continue;
    const loaderVersion=settings?.loaderVersion || loaderProfile?.loader ||
      settings?.forgeProfile?.replace(/^neoforge-|^.+?-forge-/,"");
    found.push({id:entry.name,version,loader,...(loaderVersion?{loaderVersion}:{})});
  }
  return found;
}
module.exports = {
  instanceDir,
  loaderVersions,
  acceleratorPlan:accelerator.plan,
  applyAccelerator:accelerator.apply,
  undoAccelerator:accelerator.undo,
  discoverInstances,
  configureInstance,
  installFabric,instanceFiles,news:async()=> (await getJson("https://launchercontent.mojang.com/v2/news.json")).entries.slice(0,6),
  downloadMod,
  init,
  javaState,
  ensureJava,
  fetchManifest,
  downloadVersion,
  launchVersion,
  offlineUUID,
};

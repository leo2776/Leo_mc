const { app, BrowserWindow, Menu, shell, ipcMain, protocol, session } = require("electron");
protocol.registerSchemesAsPrivileged([{scheme:"leo",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const fs = require("node:fs");
const path = require("node:path");
const launcher = require("./launcher.cjs");

const dataRoot = path.join(
  process.env.PORTABLE_EXECUTABLE_DIR || (app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..")),
  "LeoLauncher-data"
);
const profile = path.join(dataRoot, "profile");
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);

// 打包后：resources/app/electron/main.cjs -> resources/app/dist
// 开发时：electron/main.cjs -> ./dist
const DIST = path.join(__dirname, "..", "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const launcherOrigin="leo://launcher";
const storageKeys=["lml-session-v1","lml-launcher-v1","lml-wizard-v1"];
function legacyOrigins() {
  const directory=path.join(profile,"Local Storage","leveldb");
  const origins=new Set();
  if(!fs.existsSync(directory)) return origins;
  const files=fs.readdirSync(directory).filter(name=>/^\d+\.(ldb|log)$/.test(name)).sort().reverse();
  for(const name of files) {
    try {
      const bytes=fs.readFileSync(path.join(directory,name)).toString("latin1");
      for(const origin of bytes.matchAll(/http:\/\/127\.0\.0\.1:(\d{1,5})/g)) {
        if(Number(origin[1])<=65535 && Number(origin[1])>=1024) origins.add(origin[0]);
      }
    } catch {}
  }
  return origins;
}

async function restoreStorage(window) {
  await window.loadURL(launcherOrigin+"/_restore");
  const marker=await window.webContents.executeJavaScript('localStorage.getItem("lml-storage-migrated")');
  if(marker) return;
  const values={};
  const origins=legacyOrigins();
  if(origins.size) {
    const chromium=session.defaultSession.protocol;
    chromium.handle("http",request=>origins.has(new URL(request.url).origin)
      ? new Response("<!doctype html>",{headers:{"Content-Type":"text/html"}})
      : new Response(null,{status:404}));
    try {
      for(const origin of origins) {
        await window.loadURL(origin+"/_restore");
        const old=await window.webContents.executeJavaScript("Object.fromEntries("+JSON.stringify(storageKeys)+".map(k=>[k,localStorage.getItem(k)]))");
        for(const key of storageKeys) if(!values[key] && old[key]) values[key]=old[key];
      }
    } finally {chromium.unhandle("http");}
    if(Object.keys(values).length) {
      const backup=path.join(profile,"legacy-settings-backup.json");
      if(!fs.existsSync(backup)) fs.writeFileSync(backup,JSON.stringify(values));
    }
    await window.loadURL(launcherOrigin+"/_restore");
  }
  await window.webContents.executeJavaScript("for(const [k,v] of Object.entries("+JSON.stringify(values)+")){if(localStorage.getItem(k)===null)localStorage.setItem(k,v);} localStorage.setItem('lml-storage-migrated','1');");
}

function serveLauncher(request) {
  const url=new URL(request.url);
  if(url.hostname!=="launcher") return new Response(null,{status:404});
  if(url.pathname==="/_restore") return new Response("<!doctype html>",{headers:{"Content-Type":"text/html"}});
  const file=path.resolve(DIST,"."+decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname));
  if(!file.startsWith(DIST+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response(null,{status:404});
  return new Response(fs.readFileSync(file),{headers:{"Content-Type":MIME[path.extname(file)]||"application/octet-stream"}});
}let win = null;

const updater = require("./updater.cjs").createUpdater({
  app, shell,
  portableExe: process.env.PORTABLE_EXECUTABLE_FILE,
  send: progress => { if (win && !win.isDestroyed()) win.webContents.send("update:progress", progress); },
});

const relay = require("./relay.cjs").createRelay();
function parseInvite(args) {
  const invite=args.find(arg=>/^lml:\/\/join\/(?:leo-sub-[a-f0-9]{6}|[a-f0-9]{12})\/?$/i.test(arg));
  return invite ? new URL(invite).pathname.replaceAll("/","").toLowerCase() : "";
}
let websiteInvite=parseInvite(process.argv);
let volunteer;
let volunteerStarting=false;
let volunteerStopRequested=false;
async function ticketFor(operation,ticket){
  if(typeof ticket!=="string" || !ticket || ticket.length>2048)throw Error("請先登入 LML");
  const safeStorage=require("electron").safeStorage;
  const token=safeStorage.decryptString(Buffer.from(ticket,"base64"));
  const response=await require("./site.cjs").siteFetch("/api/cloud/"+operation,{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:"{}",
  });
  const data=await response.json();
  if(!response.ok||!data.ticket)throw Error(data.error||"中繼票證暫時無法取得");
  return data.ticket;
}
app.on("before-quit", () => {
  volunteerStopRequested=true;
  volunteer?.stop();
  relay.stopHost(); relay.stopGuest();
});

function registerIpc() {
  ipcMain.handle("volunteer:request",async(event,action,input)=>{
    if(event.sender!==win?.webContents || event.senderFrame?.url!==launcherOrigin+"/")throw Error("無效請求");
    if(action==="ranking"){
      const response=await fetch("https://relay.leoapp.cc.cd/volunteer/ranking",{signal:AbortSignal.timeout(5500),redirect:"error"});
      if(!response.ok)throw Error("排行榜暫時無法讀取");
      return response.json();
    }
    if(action==="start"){
      const mib=input?.mib;
      if(!Number.isInteger(mib)||mib<1||mib>102400)throw Error("流量上限請填 1 到 102400 MiB");
      if(volunteerStarting||volunteer?.status().accepting)throw Error("已開啟贊助流量");
      volunteerStarting=true;
      volunteerStopRequested=false;
      try{
        const ticket=await ticketFor("volunteer-ticket",input.ticket);
        volunteer?.stop();
        const next=await require("./volunteer.cjs").startVolunteer(mib*1048576,ticket);
        if(volunteerStopRequested){next.stop();return next.status();}
        volunteer=next;
        return volunteer.status();
      }finally{volunteerStarting=false;}
    }
    if(action==="stop"){volunteerStopRequested=true;volunteer?.stop();}
    else if(action!=="status")throw Error("無效操作");
    return volunteer?.status()||null;
  });
  ipcMain.handle("relay:room", async (event, action, value) => {
    if (event.sender !== win?.webContents || event.senderFrame?.url !== launcherOrigin + "/") {
      throw Error("無效請求");
    }
    switch (action) {
      case "start": {
        if (typeof value === "number") return relay.start(value);
        let relayTicket="";
        if(value?.ticket){
          try{relayTicket=await ticketFor("relay-ticket",value.ticket);}
          catch(error){if(value?.mode==="official")throw error;}
        }
        const getVolunteerTicket=value?.mode==="auto" && relayTicket
          ? ()=>ticketFor("volunteer-ticket",value.ticket)
          : undefined;
        return relay.start(value?.port,value?.mode,relayTicket,getVolunteerTicket);
      }
      case "join": return typeof value === "string" ? relay.join(value) : relay.join(value?.code,value?.mode);
      case "status": return relay.status();
      case "website-link": {
        const executable=process.env.PORTABLE_EXECUTABLE_FILE;
        if (!app.isPackaged || !executable || !app.setAsDefaultProtocolClient("lml",executable)) {
          throw Error("此視窗無法開啟官網連結支援，請用便攜版 EXE 啟動");
        }
        return true;
      }
      case "website-invite": {
        const invite=websiteInvite;
        websiteInvite="";
        return invite;
      }
      case "stop": return relay.stopHost();
      case "accept": return relay.decide(value, true);
      case "decline": return relay.decide(value, false);
      default: throw Error("無效操作");
    }
  });
  const {safeStorage}=require("electron");
  ipcMain.handle("cloud:request",async(event,op,body={},ticket="")=>{
    if(event.sender!==win?.webContents || !/^(health|register|login|logout|pull|push|rooms|create|join|leave|status|profile)$/.test(op))throw Error("無效請求");
    if(!safeStorage.isEncryptionAvailable())throw Error("系統未啟用安全儲存");
    const headers={"Content-Type":"application/json"};
    if(ticket)headers.Authorization="Bearer "+safeStorage.decryptString(Buffer.from(ticket,"base64"));
    const res=await require("./site.cjs").siteFetch("/api/cloud/"+op,{method:"POST",headers,body:JSON.stringify(body)});
    const result=await res.json();
    if(!res.ok)return {error:result.error||"連線失敗"};
    if(result.token)result.token=safeStorage.encryptString(result.token).toString("base64");
    return result;
  });
  ipcMain.handle("cloud:key",(event,value,seal)=>{
    if(event.sender!==win?.webContents||typeof value!=="string"||value.length>2048)throw Error("無效請求");
    const {safeStorage}=require("electron");
    if(seal)return safeStorage.encryptString("LML1:"+value).toString("base64");
    const clear=safeStorage.decryptString(Buffer.from(value,"base64"));
    if(!clear.startsWith("LML1:"))throw Error("無效金鑰");
    return clear.slice(5);
  });
  ipcMain.handle("site:notice", async () => {
    const res=await require("./site.cjs").siteFetch("/api/notice?channel=launcher");
    if(!res.ok) throw Error("公告暫時無法載入");
    const n=await res.json();
    return typeof n?.message==="string" ? {message:n.message.slice(0,500),kind:String(n.kind||"公告").slice(0,12)} : null;
  });
  ipcMain.handle("update:check", updater.check);
  ipcMain.handle("update:download", updater.download);
  ipcMain.handle("update:restart", updater.restart);
  ipcMain.handle("window:control", (event, action) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window !== win || !window) return;
    if (action === "minimize") window.minimize();
    if (action === "toggle-maximize") {
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
    }
    if (action === "close") window.close();
  });
  ipcMain.handle("instances:discover",()=>launcher.discoverInstances());
  const skinImage=bytes=>{
    const image=require("electron").nativeImage.createFromBuffer(bytes);
    const {width,height}=image.getSize();
    if(image.isEmpty() || width!==64 || ![32,64].includes(height)) throw Error("請使用 64×64 或 64×32 的 Minecraft PNG 皮膚");
    return image.toDataURL();
  };
  ipcMain.handle("skin:import",async()=>{
    const result=await require("electron").dialog.showOpenDialog(win,{properties:["openFile"],filters:[{name:"Minecraft PNG",extensions:["png"]}]});
    if(result.canceled) return null;
    const file=result.filePaths[0];
    if(fs.statSync(file).size>1024*1024) throw Error("PNG 檔案過大");
    return {name:path.basename(file,".png"),image:skinImage(fs.readFileSync(file))};
  });
  ipcMain.handle("skin:lookup",async(_event,name)=>{
    if(typeof name!=="string" || !/^[\w]{1,16}$/.test(name)) throw Error("請輸入有效的 Minecraft 玩家名稱");
    async function fetchSkin(url) {
      const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
      if(!response.ok) throw Error("查詢失敗（"+response.status+"）");
      return response;
    }
    const player=await (await fetchSkin("https://api.mojang.com/users/profiles/minecraft/"+encodeURIComponent(name))).json();
    const profile=await (await fetchSkin("https://sessionserver.mojang.com/session/minecraft/profile/"+player.id)).json();
    const texture=profile.properties.find(p=>p.name==="textures");
    const skin=texture && JSON.parse(Buffer.from(texture.value,"base64").toString("utf8")).textures?.SKIN;
    if(!skin) throw Error("這位玩家沒有公開自訂皮膚");
    const url=new URL(skin.url);
    if(url.hostname!=="textures.minecraft.net") throw Error("無效的皮膚來源");
    url.protocol="https:";
    return {name:player.name,image:skinImage(Buffer.from(await (await fetchSkin(url)).arrayBuffer()))};
  });
  ipcMain.handle("loader:versions",(_e,v,l,refresh)=>launcher.loaderVersions(v,l,refresh));
  ipcMain.handle("accelerator:plan",(_e,id,refresh)=>launcher.acceleratorPlan(id,refresh));
  ipcMain.handle("accelerator:apply",(_e,id,items)=>launcher.applyAccelerator(id,items));
  ipcMain.handle("accelerator:undo",(_e,id)=>launcher.undoAccelerator(id));
  ipcMain.handle("instance:configure",(_e,v,s)=>launcher.configureInstance(v,s));
  ipcMain.handle("java:choose",async()=>{const result=await require("electron").dialog.showOpenDialog(win,{title:"選擇 Java",properties:["openFile"],filters:[{name:"Java",extensions:["exe"]}]});return result.filePaths[0] || "";});
  ipcMain.handle("fabric:install",(_e,v,id)=>launcher.installFabric(v,id));
  ipcMain.handle("instance:files",(_e,id,shader)=>launcher.instanceFiles(id,shader));
  ipcMain.handle("news:list",()=>launcher.news());
  const file = path.join(profile,"mod-favorites.json");
  const read = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,"utf8")) : [];
  ipcMain.handle("mods:favorites",read);
  ipcMain.handle("mods:bookmark",(_event,mod)=>{
    if(!mod || typeof mod.project_id!=="string" || typeof mod.title!=="string") throw Error("無效的模組");
    const previous=read();
    const next=previous.some(m=>m.project_id===mod.project_id)?previous.filter(m=>m.project_id!==mod.project_id):[mod,...previous];
    fs.writeFileSync(file+".tmp",JSON.stringify(next));
    fs.renameSync(file+".tmp",file);
    return next;
  });
  ipcMain.handle("lml:mod:download", (_e, project, version, instance, release, shader) => launcher.downloadMod(project, version, instance, release, shader));
  ipcMain.handle("lml:java:state", () => launcher.javaState());
  ipcMain.handle("lml:java:ensure", () => launcher.ensureJava());
  ipcMain.handle("lml:manifest:list", (_e,force) => launcher.fetchManifest(force===true));
  ipcMain.handle("lml:version:download", (_e, id) => launcher.downloadVersion(id));
  function worldClient(credentials){
    const token=safeStorage.decryptString(Buffer.from(credentials.token,"base64"));
    const clear=safeStorage.decryptString(Buffer.from(credentials.key,"base64"));
    if(!clear.startsWith("LML1:"))throw Error("無效的備份金鑰");
    return require("./world-client.cjs").createWorldClient(launcher,token,Buffer.from(clear.slice(5),"base64"));
  }
  function worldLog(message){
    if(win&&!win.isDestroyed())win.webContents.send("lml:launch:log",{line:message});
  }
  ipcMain.handle("world:request",async(event,action,value,credentials)=>{
    if(event.sender!==win?.webContents||event.senderFrame?.url!==launcherOrigin+"/")throw Error("無效請求");
    const client=worldClient(credentials);
    switch(action){
      case "slots":return client.slots();
      case "worlds":return client.worlds(value.id);
      case "redeem":return client.redeem(value.code);
      case "restore":return client.restore(value.id,value.slot);
      default:throw Error("無效操作");
    }
  });
  ipcMain.handle("lml:version:launch", async (event,id,account,worldChoice) => {
    if(event.sender!==win?.webContents||event.senderFrame?.url!==launcherOrigin+"/")throw Error("無效請求");
    let save;
    if(worldChoice?.id===id){
      try{
        const client=worldClient(worldChoice);
        const slot=(await client.slots()).find(entry=>entry.slot===worldChoice.slot);
        if(!slot||!client.worlds(id).includes(worldChoice.world))throw Error("找不到選取的世界或欄位");
        save=async()=>{
          await client.save(id,worldChoice.world,slot.slot,slot.revision);
          worldLog("已備份世界："+worldChoice.world);
        };
      }catch(error){worldLog("本次未安排存檔備份："+error.message);}
    }
    return launcher.launchVersion(id,account,save);
  });
}

async function createWindow() {


  launcher.init({
    userData: path.join(dataRoot, "game"),
    send: (channel, data) => win?.webContents.send(channel, data),
  });
  registerIpc();

  win = new BrowserWindow({
    show:false,
    frame:false,
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: "#0b1020",
    autoHideMenuBar: true,
    title: "Leo Minecraft Launcher",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  const reportMaximized = () => win.webContents.send("window:maximized", win.isMaximized());
  win.on("maximize", reportMaximized);
  win.on("unmaximize", reportMaximized);
  Menu.setApplicationMenu(null);
  await restoreStorage(win);
  await win.loadURL(launcherOrigin+"/");
  win.show();

  win.webContents.on("did-finish-load", () => {
    console.log("[main] window loaded:", win.getTitle());
  });
  win.webContents.on("did-fail-load", (_e, code, desc) => {
    console.error("[main] failed to load:", code, desc);
  });
  win.webContents.on("console-message", (_e, level, message) => {
    if (level >= 2) console.error("[renderer]", message);
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("closed", () => {
    win = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event,args) => {
    websiteInvite=parseInvite(args) || websiteInvite;
    if (win) { win.show(); win.focus(); }
  });

  app.whenReady().then(()=>{protocol.handle("leo",serveLauncher);return createWindow();}).catch(error=>{require("electron").dialog.showErrorBox("LeoLauncher",error.message);app.quit();});

  app.on("window-all-closed", () => {

    if (process.platform !== "darwin") app.quit();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}










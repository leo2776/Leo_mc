const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("lml", {
  world:(action,value,credentials)=>ipcRenderer.invoke("world:request",action,value,credentials),
  cloud:(op,body,token)=>ipcRenderer.invoke("cloud:request",op,body,token),
  volunteer:(action,input)=>ipcRenderer.invoke("volunteer:request",action,input),
  relay:(action,value)=>ipcRenderer.invoke("relay:room",action,value),
  cloudKey:(value,seal)=>ipcRenderer.invoke("cloud:key",value,seal),
  notice: () => ipcRenderer.invoke("site:notice"),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  restartUpdate: () => ipcRenderer.invoke("update:restart"),
  onUpdateProgress: listener => {
    const handler = (_event, value) => listener(value);
    ipcRenderer.on("update:progress", handler);
    return () => ipcRenderer.removeListener("update:progress", handler);
  },
  windowControl: action => ipcRenderer.invoke("window:control", action),
  onWindowMaximized: listener => {
    const handler = (_event, value) => listener(value);
    ipcRenderer.on("window:maximized", handler);
    return () => ipcRenderer.removeListener("window:maximized", handler);
  },
  discoverInstances:()=>ipcRenderer.invoke("instances:discover"),
  lookupSkin:name=>ipcRenderer.invoke("skin:lookup",name),
  importSkin:()=>ipcRenderer.invoke("skin:import"),
  readFavorites:()=>ipcRenderer.invoke("mods:favorites"),
  toggleFavorite:(mod)=>ipcRenderer.invoke("mods:bookmark",mod),
  installFabric:(v,id)=>ipcRenderer.invoke("fabric:install",v,id),
  instanceFiles:(id,shader)=>ipcRenderer.invoke("instance:files",id,shader),
  news:()=>ipcRenderer.invoke("news:list"),
  downloadMod: (project, version, instance, release, shader) => ipcRenderer.invoke("lml:mod:download", project, version, instance, release, shader),
  getJavaState: () => ipcRenderer.invoke("lml:java:state"),
  ensureJava: () => ipcRenderer.invoke("lml:java:ensure"),
  chooseJava:()=>ipcRenderer.invoke("java:choose"),
  loaderVersions:(v,l,refresh)=>ipcRenderer.invoke("loader:versions",v,l,refresh),
  acceleratorPlan:(id,refresh)=>ipcRenderer.invoke("accelerator:plan",id,refresh),
  applyAccelerator:(id,items)=>ipcRenderer.invoke("accelerator:apply",id,items),
  undoAccelerator:id=>ipcRenderer.invoke("accelerator:undo",id),
  configureInstance:(v,s)=>ipcRenderer.invoke("instance:configure",v,s),
  listVersions: force => ipcRenderer.invoke("lml:manifest:list",force),
  downloadVersion: (id) => ipcRenderer.invoke("lml:version:download", id),
  launchVersion: (id, account, worldChoice) => ipcRenderer.invoke("lml:version:launch", id, account, worldChoice),

  onJavaProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("lml:java:progress", handler);
    return () => ipcRenderer.removeListener("lml:java:progress", handler);
  },
  onDownloadProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("lml:download:progress", handler);
    return () => ipcRenderer.removeListener("lml:download:progress", handler);
  },
  onLaunchLog: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("lml:launch:log", handler);
    return () => ipcRenderer.removeListener("lml:launch:log", handler);
  },
  onLaunchExit: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("lml:launch:exit", handler);
    return () => ipcRenderer.removeListener("lml:launch:exit", handler);
  },
});









"use strict";
// This module runs only on explicit request. No network or mod scan on game start.
const path = require("node:path");
const fs = require("node:fs");
const fsp = fs.promises;
const crypto = require("node:crypto");
const StreamZip = require("node-stream-zip");
const { eachLimit, digest } = require("./launch-cache.cjs");

const modules = [
  { id:"ferritecore", project:"uXXizFIs", title:"FerriteCore", focus:"memory" },
  { id:"modernfix", project:"nmDcB62a", title:"ModernFix", focus:"loading" },
  { id:"lithium", project:"gvQqBUqZ", title:"Lithium", focus:"simulation", conflicts:["radium","canary"] },
  { id:"immediatelyfast", project:"5ZwdcRci", title:"ImmediatelyFast", focus:"drawing", conflicts:["optifine","optifabric"] },
  { id:"sodium", project:"AANobbMI", title:"Sodium", focus:"renderer", conflicts:["embeddium","rubidium","optifine","optifabric","iris","oculus","vulkanmod"] }
];
const jarName = /^[a-zA-Z0-9_][\w.+() -]{0,170}\.jar$/i;
const metadata = ["fabric.mod.json","quilt.mod.json","META-INF/neoforge.mods.toml","META-INF/mods.toml"];

async function modIds(file) {
  const ids = new Set();
  const stem = path.basename(file).toLowerCase().replace(/\.jar(?:\.disabled)?$/,"");
  for (const id of ["optifine","optifabric","oculus","iris","rubidium","embeddium","vulkanmod","canary","radium","fabric-api",...modules.map(m=>m.id)]) {
    if (stem === id || stem.startsWith(id+"-") || stem.startsWith(id+"_")) ids.add(id);
  }
  const zip = new StreamZip.async({file});
  try {
    for (const name of metadata) {
      const entry = await zip.entry(name);
      if (!entry) continue;
      if (entry.size > 512 * 1024) throw Error("metadata size");
      const stream = await zip.stream(entry);
      let bytes = 0, chunks = [];
      for await (const chunk of stream) {
        bytes += chunk.length;
        if (bytes > 512 * 1024) throw Error("metadata size");
        chunks.push(chunk);
      }
      const text = Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/,"");
      if (name.endsWith(".json")) {
        const json = JSON.parse(text);
        const id = json.id || json.quilt_loader?.id;
        if (id) ids.add(id.toLowerCase());
      } else {
        for (const block of text.split(/^\s*\[\[\s*mods\s*\]\]/m).slice(1)) {
          const match = block.split(/^\s*\[/m)[0].match(/^\s*modId\s*=\s*["']([\w.-]+)["']/m);
          if (match) ids.add(match[1].toLowerCase());
        }
      }
    }
    return [...ids];
  } finally { await zip.close().catch(() => {}); }
}

async function folder(dir, create = false) {
  if (create) await fsp.mkdir(dir, {recursive:true});
  const st = await fsp.lstat(dir).catch(e => { if (e.code !== "ENOENT") throw e; });
  if (st && (!st.isDirectory() || st.isSymbolicLink())) throw Error("請使用獨立的實例資料夾");
  return !!st;
}

async function scan(dir) {
  const files = new Map();
  if (!await folder(dir)) return files;
  const entries = (await fsp.readdir(dir,{withFileTypes:true})).filter(e=>/\.jar(?:\.disabled)?$/i.test(e.name));
  await eachLimit(entries, 3, async entry => {
    if (!entry.isFile()) throw Error("模組資料夾含連結或非檔案項目 " + entry.name);
    try {
      const ids = await modIds(path.join(dir,entry.name));
      for (const id of ids) files.set(id, entry.name);
    } catch { throw Error("無法確認模組內容，已保留原檔 " + entry.name); }
  });
  return files;
}

const manifest = ".lml-accelerator.json";
async function owned(dir) {
  let data;
  try { data = JSON.parse(await fsp.readFile(path.join(dir,manifest),"utf8")); }
  catch (e) { if (e.code === "ENOENT") return []; throw Error("加速模組紀錄損壞，已停止變更"); }
  if (!Array.isArray(data) || data.some(row => !row || !modules.some(m=>m.id===row.id) ||
      !jarName.test(row.filename) || !/^[a-f0-9]{128}$/i.test(row.sha512)))
    throw Error("無法辨識加速模組紀錄，已停止變更");
  return data;
}
async function save(dir, data) {
  const file = path.join(dir,manifest);
  const tmp = file+"."+crypto.randomUUID();
  try {
    await fsp.writeFile(tmp,JSON.stringify(data),{flag:"wx"});
    await fsp.rename(tmp,file);
  } finally { await fsp.rm(tmp,{force:true}).catch(()=>{}); }
}

function installedByLauncher(data, files) {
  return data.filter(row=>files.get(row.id)===row.filename);
}

function createAccelerator({instanceDir,getJson,downloadFile,running}) {
  const pending = new Set(), catalog = new Map();
  const topic = (v, l, m) => "https://api.modrinth.com/v2/project/"+m.project+"/version?"+
    new URLSearchParams({game_versions:JSON.stringify([v]),loaders:JSON.stringify([l])});
  async function lookup(v,l,m,refresh) {
    const url = topic(v,l,m);
    const previous = catalog.get(url);
    if (!refresh && previous?.until > Date.now()) return previous.value;
    const value = getJson(url).then(rows=>rows.filter(row=>
      row.project_id===m.project && row.version_type==="release" &&
      row.game_versions.includes(v) && row.loaders.includes(l)));
    if (catalog.size >= 64) catalog.delete(catalog.keys().next().value);
    catalog.set(url,{until:Date.now()+900000,value});
    try { return await value; } catch(e) { catalog.delete(url); throw e; }
  }

  async function inspect(id, refresh=false) {
    const dir=instanceDir(id), mods=path.join(dir,"mods");
    if (!await folder(dir)) throw Error("請選擇已安裝的實例");
    const settings=JSON.parse(await fsp.readFile(path.join(dir,"launch-settings.json"),"utf8"));
    const {version,loader}=settings;
    if (!["fabric","quilt","forge","neoforge"].includes(loader)) throw Error("請先建立有載入器的實例");
    const [files,records]=await Promise.all([scan(mods),owned(dir)]);
    const active=installedByLauncher(records,files);
    const rows=await Promise.all(modules.map(async m=>{
      const row={id:m.id,title:m.title,focus:m.focus};
      if(files.has(m.id)) return {...row,status:active.some(r=>r.id===m.id)?"managed":"installed",filename:files.get(m.id)};
      const conflict=m.conflicts?.find(other=>files.has(other));
      if(conflict) return {...row,status:"conflict",filename:files.get(conflict)};
      let versions;
      try { versions=await lookup(version,loader,m,refresh); }
      catch { return {...row,status:"offline"}; }
      if (!versions.length) return {...row,status:"unavailable"};
      const release = versions[0];
      for(const dep of release.dependencies || []) {
        if (dep.dependency_type==="required" && !(dep.project_id==="P7dR8mSH" && !dep.version_id && files.has("fabric-api") && !files.get("fabric-api").endsWith(".disabled")))
          return {...row,status:"dependency"};
        if (dep.dependency_type==="incompatible" && modules.some(item=>item.project===dep.project_id && files.has(item.id)))
          return {...row,status:"conflict"};
      }
      const file=release.files.find(f=>f.primary) || release.files[0];
      if (!file || !jarName.test(file.filename) || !/^https:\/\/cdn\.modrinth\.com\/data\//.test(file.url) ||
          !/^[a-f0-9]{128}$/.test(file.hashes?.sha512) || !/^[a-f0-9]{40}$/.test(file.hashes?.sha1) ||
          !Number.isSafeInteger(file.size) || file.size<=0 || file.size>64*1024*1024) return {...row,status:"unavailable"};
      return {...row,status:"available",version:release.version_number,filename:file.filename,file};
    }));
    return {dir,mods,version,loader,active,rows};
  }

  async function plan(id,refresh=false) {
    const {version,loader,rows}=await inspect(id,refresh);
    return {version,loader,items:rows.map(({file,...rest})=>rest)};
  }

  async function change(id,selection,restore=false) {
    if (running(id) || pending.has(id)) throw Error("請在遊戲和安裝工作結束後再試");
    pending.add(id);
    let stage;
    try {
      const dir=instanceDir(id), mods=path.join(dir,"mods");
      if(!await folder(dir)) throw Error("找不到實例");
      await folder(mods,true);
      if (restore) {
        const records=await owned(dir), keep=[],removed=[],unchanged=[];
        const backup=path.join(dir,".lml-removed-"+crypto.randomUUID());
        for(const record of records) {
          const file=path.join(mods,record.filename);
          const info=await fsp.lstat(file).catch(e=>{if(e.code!=="ENOENT")throw e;});
          if(!info) continue;
          if(!info.isFile() || await digest(file,"sha512")!==record.sha512) {
            keep.push(record);unchanged.push(record.filename);continue;
          }
          await fsp.mkdir(backup,{recursive:true});
          await fsp.rename(file,path.join(backup,record.filename));
          removed.push(record.filename);
        }
        await save(dir,keep);
        return {removed,unchanged};
      }
      if(!Array.isArray(selection) || !selection.length || selection.length>modules.length ||
         new Set(selection).size!==selection.length) throw Error("請勾選可用的加速模組");
      const {rows,active}=await inspect(id);
      const picks=selection.map(name=>rows.find(row=>row.id===name));
      if(picks.some(m=>m?.status!=="available")) throw Error("模組已存在或版本不相容，請重新整理");
      stage=await fsp.mkdtemp(path.join(dir,".lml-stage-"));
      const additions=[];
      await eachLimit(picks,3,async m=>{
        const {file}=m, target=path.join(stage,file.filename);
        await downloadFile(file.url,target,undefined,{size:file.size,sha1:file.hashes.sha1});
        if(await digest(target,"sha512")!==file.hashes.sha512 || !(await modIds(target)).includes(m.id))
          throw Error("模組校驗失敗 " + m.title);
        additions.push({id:m.id,filename:file.filename,sha512:file.hashes.sha512});
      });
      const now=await scan(mods);
      if(picks.some(m=>now.has(m.id) || modules.find(x=>x.id===m.id).conflicts?.some(x=>now.has(x))))
        throw Error("模組清單已變更，請重新整理");
      const copied=[];
      try {
        for(const item of additions) {
          const file=path.join(mods,item.filename);
          await fsp.copyFile(path.join(stage,item.filename),file,fs.constants.COPYFILE_EXCL);
          copied.push(item);
        }
        await save(dir,[...active,...additions]);
      } catch(error) {
        for(const item of copied) {
          const file=path.join(mods,item.filename);
          if(await digest(file,"sha512").catch(()=>null)===item.sha512) await fsp.unlink(file);
        }
        throw error;
      }
      return {installed:additions.map(item=>item.filename)};
    } finally {
      if (stage) await fsp.rm(stage,{recursive:true,force:true}).catch(()=>{});
      pending.delete(id);
    }
  }
  return {plan,apply:(id,items)=>change(id,items),undo:id=>change(id,[],true),busy:id=>pending.has(id)};
}
module.exports={createAccelerator};

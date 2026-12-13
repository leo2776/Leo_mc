const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const AdmZip=require("adm-zip");

const maxArchive=64*1024*1024;
const maxExpanded=256*1024*1024;
const maxFiles=8192;
const magic=Buffer.from("LMLW1");
function segment(name) {
  return typeof name==="string" && name.length>0 && name.length<=200 &&
    name!=="." && name!==".." && !/[<>:"/\\|?*\x00-\x1f]|[ .]$/.test(name) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}
function safeDirectory(folder) {
  const stat=fs.lstatSync(folder);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("存檔路徑不是本機資料夾");
}
function locateWorld(instance,world) {
  if(!segment(world))throw Error("請選取已存在的世界");
  safeDirectory(instance);
  const saves=path.join(instance,"saves");
  safeDirectory(saves);
  const target=path.join(saves,world);
  safeDirectory(target);
  const level=fs.lstatSync(path.join(target,"level.dat"));
  if(!level.isFile()||level.isSymbolicLink())throw Error("找不到世界資料");
  return target;
}
function listWorlds(instance) {
  try {
    safeDirectory(instance);
    const saves=path.join(instance,"saves");
    safeDirectory(saves);
    return fs.readdirSync(saves,{withFileTypes:true}).filter(item=>{
      if(!item.isDirectory()||!segment(item.name))return false;
      try{locateWorld(instance,item.name);return true;}catch{return false;}
    }).map(item=>item.name);
  }catch{return [];}
}
function packWorld(instance,world,key) {
  const target=locateWorld(instance,world);
  const archive=new AdmZip();
  let total=0,files=0;
  function visit(folder,relative,depth){
    if(depth>40)throw Error("世界存檔的資料夾層級太深");
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      if(entry.name==="session.lock")continue;
      if(!segment(entry.name)||entry.isSymbolicLink())throw Error("世界內含不支援的檔案連結或名稱");
      const absolute=path.join(folder,entry.name);
      const name=relative+entry.name;
      if(entry.isDirectory()){visit(absolute,name+"/",depth+1);continue;}
      const meta=fs.lstatSync(absolute);
      if(!meta.isFile()||++files>maxFiles||(total+=meta.size)>maxExpanded)throw Error("世界檔案超過備份容量");
      archive.addFile(name,fs.readFileSync(absolute));
    }
  }
  visit(target,"",0);
  const zipped=archive.toBuffer();
  if(zipped.length+33>maxArchive)throw Error("壓縮後存檔超過 64 MiB");
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(magic);
  return Buffer.concat([magic,iv,cipher.update(zipped),cipher.final(),cipher.getAuthTag()]);
}
function restoreWorld(instance,label,payload,key) {
  if(!Buffer.isBuffer(payload)||payload.length>maxArchive||payload.length<33||!payload.subarray(0,5).equals(magic))throw Error("不支援的備份格式");
  const decipher=crypto.createDecipheriv("aes-256-gcm",key,payload.subarray(5,17));
  decipher.setAAD(magic);
  decipher.setAuthTag(payload.subarray(-16));
  const archive=new AdmZip(Buffer.concat([decipher.update(payload.subarray(17,-16)),decipher.final()]));
  const entries=archive.getEntries(), names=new Set();
  let size=0;
  if(entries.length>maxFiles||!entries.some(item=>item.entryName==="level.dat"&&!item.isDirectory))throw Error("備份不含有效世界");
  for(const item of entries){
    const parts=item.entryName.replace(/\/$/,"").split("/");
    const name=parts.join("/").toLowerCase();
    if(parts.length>41||parts.some(part=>!segment(part))||names.has(name)||((size+=item.header.size)>maxExpanded)){
      throw Error("備份內有重複、無效或過大的項目");
    }
    names.add(name);
  }
  safeDirectory(instance);
  const saves=path.join(instance,"saves");
  fs.mkdirSync(saves,{recursive:true});
  safeDirectory(saves);
  const suffix=" - 雲端還原";
  const source=segment(label)?label:"Minecraft";
  const temporary=fs.mkdtempSync(path.join(saves,".lml-world-"));
  try {
    for(const item of entries){
      const output=path.join(temporary,...item.entryName.split("/"));
      if(item.isDirectory)fs.mkdirSync(output,{recursive:true});
      else {
        fs.mkdirSync(path.dirname(output),{recursive:true});
        const data=item.getData();
        if(data.length!==item.header.size)throw Error("備份資料長度不符");
        fs.writeFileSync(output,data,{flag:"wx"});
      }
    }
    // Hold a short reservation while publishing an already-complete directory.
    for(let i=1;i<=99;i++){
      const tail=suffix+(i===1?"":" ("+i+")");
      const name=source.slice(0,200-tail.length).replace(/[\uD800-\uDBFF]$/,"")+tail;
      const output=path.join(saves,name);
      const tag=crypto.createHash("sha256").update(name.toLowerCase()).digest("hex");
      const reserve=path.join(saves,".lml-restore-"+tag);
      try{fs.closeSync(fs.openSync(reserve,"wx"));}catch(error){if(error.code==="EEXIST")continue;throw error;}
      try{
        try{fs.lstatSync(output);continue;}catch(error){if(error.code!=="ENOENT")throw error;}
        try{fs.renameSync(temporary,output);}catch(error){
          if(["EEXIST","ENOTEMPTY"].includes(error.code)||fs.existsSync(output))continue;
          throw error;
        }
        return name;
      }finally{
        fs.rmSync(reserve,{force:true});
      }
    }
    throw Error("已有太多同名還原存檔");
  }finally{
    fs.rmSync(temporary,{recursive:true,force:true});
  }
}
module.exports={listWorlds,packWorld,restoreWorld};

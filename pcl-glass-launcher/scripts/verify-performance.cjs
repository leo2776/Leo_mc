// node --test scripts/verify-performance.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs/promises");
const {setTimeout: delay}=require("node:timers/promises");
const { heapMb, verify, readAssetCache, eachLimit } = require("../electron/launch-cache.cjs");
const { normalize, catalog, resolveBuild } = require("../electron/loader-builds.cjs");
const {createAccelerator}=require("../electron/accelerator.cjs");
const AdmZip = require("adm-zip");
const hash=(data,algo="sha1")=>crypto.createHash(algo).update(data).digest("hex");

async function root(t) {
  const temp = await fs.mkdtemp(path.join(__dirname,".verify-"));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  return temp;
}
test("same-size edits, missing files and broken caches trigger hash checks",async t=>{
  const dir=await root(t), file=path.join(dir,"sample");
  const data=Buffer.from("ORIGINAL"), expected={size:data.length,sha1:hash(data)};
  const cache=await readAssetCache(dir,expected.sha1);
  await fs.writeFile(file,data);
  assert(await verify(file,expected,cache));
  await cache.save();
  const reload=await readAssetCache(dir,expected.sha1);
  assert(await verify(file,expected,reload));
  const first=await fs.stat(file);
  await delay(20);
  await fs.writeFile(file,"REPLACED");
  await fs.utimes(file,first.atime,first.mtime);
  assert.equal(await verify(file,expected,reload), false);
  await fs.writeFile(path.join(dir,".lml-checks",expected.sha1+".json"),"{");
  assert.equal(await verify(file,expected,await readAssetCache(dir,expected.sha1)), false);
  await fs.unlink(file);
  assert.equal(await verify(file,expected,reload), false);
});
test("a failed batch drains active operations and stops scheduling more",async()=>{
  let count=0, active=0;
  await assert.rejects(eachLimit([1,2,3,4,5,6],2,async n=>{
    count++; active++;
    try { if(n===1) throw Error("bad file"); await delay(16); }
    finally { active--; }
  }),/bad file/);
  assert.equal(active,0);assert.equal(count,2);
});
test("heap adapts to mod count without using all available RAM",()=>{
  const gb=1024**3;
  assert.equal(heapMb(1,12*gb,32*gb),4096);
  assert.equal(heapMb(300,14*gb,32*gb),8192);
  assert(heapMb(250,5*gb,8*gb)<=3584);
  assert.equal(heapMb(250,0,4*gb),512);
});
test("loader catalogs handle beta versions, promotions, numeric order and patch boundaries",()=>{
  const quilt=normalize("1.21.1","quilt",["0.19.2","0.29.2-beta.1","0.29.10","0.30.1-beta.2","0.29.2","0.29.10"].map(version=>({loader:{version}})));
  assert.equal(quilt.recommended,"0.29.10");
  assert.equal(quilt.builds.length,5);
  assert.equal(quilt.builds[0].version,"0.30.1-beta.2");
  assert.equal(normalize("1.21.1","forge",{"1.21.1":["1.21.1-52.1.22","1.21.1-52.1.21"]},{"1.21.1-recommended":"52.1.21"}).recommended,"52.1.21");
  const neo=["21.1.266","21.10.22","26.1.2.4","26.1.0.20-beta","26.1.1.3"].map(x=>"<version>"+x+"</version>").join("");
  assert.deepEqual(normalize("1.21.1","neoforge",neo).builds.map(b=>b.version),["21.1.266"]);
  assert.equal(normalize("26.1","neoforge",neo).recommended,"26.1.0.20-beta");
  assert.equal(normalize("26.1.2","neoforge",neo).recommended,"26.1.2.4");
  assert.throws(()=>normalize("1.20.1","neoforge",neo));
});
test("stale catalog preserves pins without choosing a different build",async t=>{
  const dir=await root(t), prior=global.fetch;
  t.after(()=>{global.fetch=prior;});
  global.fetch=async()=>({ok:true,json:async()=>[{loader:{version:"0.16.14",stable:true}}]});
  assert.equal((await catalog(dir,"1.21.1","fabric")).recommended,"0.16.14");
  global.fetch=async()=>{throw Error("offline")};
  assert.equal((await catalog(dir,"1.21.1","fabric",true)).stale,true);
  await assert.rejects(resolveBuild(dir,"1.21.1","fabric","0.99.99"),/找不到/);
  await assert.rejects(resolveBuild(dir,"1.21.1","fabric","../other"));
});
test("accelerator never overwrites existing or changed files and does not run during play",async t=>{
  const dir=await root(t), mods=path.join(dir,"mods");
  await fs.mkdir(mods);
  await fs.writeFile(path.join(dir,"launch-settings.json"),JSON.stringify({version:"1.21.1",loader:"fabric"}));
  const jar=id=>{const zip=new AdmZip();zip.addFile("fabric.mod.json",Buffer.from(JSON.stringify({id})));return zip.toBuffer();};
  const bytes=jar("lithium");
  await fs.writeFile(path.join(mods,"renamed.jar.disabled"),jar("sodium"));
  const file={filename:"lithium.jar",url:"https://cdn.modrinth.com/data/fixture.jar",size:bytes.length,hashes:{sha1:hash(bytes),sha512:hash(bytes,"sha512")}};
  let running=true;
  const a=createAccelerator({
    instanceDir:()=>dir,running:()=>running,downloadFile:async(_,dest)=>fs.writeFile(dest,bytes),
    getJson:async()=>[{project_id:"gvQqBUqZ",version_type:"release",game_versions:["1.21.1"],loaders:["fabric"],files:[file]}]
  });
  await assert.rejects(a.apply("test",["lithium"]),/遊戲/);
  running=false;
  assert.equal((await a.plan("test")).items.find(x=>x.id==="sodium").status,"installed");
  assert.deepEqual(await a.apply("test",["lithium"]),{installed:["lithium.jar"]});
  await assert.rejects(a.apply("test",["lithium"]));
  assert.deepEqual((await a.undo("test")).removed,["lithium.jar"]);
  await a.apply("test",["lithium"]);
  await fs.writeFile(path.join(mods,"lithium.jar"),"changed");
  assert.deepEqual((await a.undo("test")).unchanged,["lithium.jar"]);
  assert.equal(await fs.readFile(path.join(mods,"lithium.jar"),"utf8"),"changed");
  assert.deepEqual((await fs.readdir(mods)).sort(),["lithium.jar","renamed.jar.disabled"]);
});

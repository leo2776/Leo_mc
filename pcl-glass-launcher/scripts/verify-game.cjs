const path = require("node:path");
const fs = require("node:fs");
const subprocess = require("node:child_process");
const spawn = subprocess.spawn;
subprocess.spawn = (exe,args,opts) => spawn(exe,[...args,"--quickPlaySingleplayer","WorldCheck"],opts);
const launcher = require("../electron/launcher.cjs");
const root = path.resolve("verification/game-data");
const instance = path.join(root,"instances","1.21.1");
fs.mkdirSync(instance,{recursive:true});
fs.writeFileSync(path.join(instance,"options.txt"),"lang:zh_tw\n");
const world = path.join(instance,"saves","WorldCheck");
fs.mkdirSync(world,{recursive:true});
fs.copyFileSync(path.resolve("release/LeoLauncher-data/game/instances/1.21.1/saves/New World/level.dat"),path.join(world,"level.dat"));
process.env.JAVA_HOME = path.resolve("release/LeoLauncher-data/game/jre/jdk-21.0.13.1+2-jre");
launcher.init({userData:root});
launcher.launchVersion("1.21.1",{type:"offline",username:"Steve_橙",memoryMb:2048}).then(({pid})=>{
 const timer=setInterval(()=>{
 const log=path.join(instance,"logs/latest.log");
 if(fs.existsSync(log) && /joined the game|加入了遊戲/.test(fs.readFileSync(log,"utf8"))){
 console.log("World generated and joined",pid);clearInterval(timer);process.kill(pid);
 }
 },1000);
}).catch(e=>{console.error(e);process.exitCode=1});



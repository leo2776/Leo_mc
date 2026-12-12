import assert from "node:assert/strict";
import {VolunteerDirectory} from "./volunteer-directory.mjs";
const records=new Map();
let attachment={account:"測試志工",id:4,last:Date.now()-10000};
const node={readyState:1,deserializeAttachment:()=>attachment,serializeAttachment:value=>{attachment=value;},send:data=>{node.assignment=JSON.parse(data);}};
const storage={
  async get(k){const x=records.get(k);return x&&structuredClone(x);},
  async put(k,v){records.set(k,structuredClone(v));},
  async getAlarm(){return undefined;},
  async setAlarm(){},
  async transaction(run){return run(this);},
  async list({prefix}){return new Map([...records.entries()].filter(([k])=>k.startsWith(prefix)));},
};
const v=new VolunteerDirectory({storage,getWebSockets:()=>[node]});
await v.webSocketMessage(node,JSON.stringify({type:"heartbeat",url:"https://leo-donate-123456abcdef.loca.lt",active:0,available:500}));
const {node:a}=await (await v.assign({})).json();
assert(a?.id);
assert.equal(node.assignment.id,a.id);
async function receipt(role,key,bytes){
  return v.receive({id:a.id,role,key,bytes});
}
assert.equal((await receipt("node",node.assignment.donor,200)).status,200);
assert.equal((await receipt("host",a.host,200)).status,200);
assert.equal((await receipt("guest",a.host,200)).status,403);
let r=await (await v.ranking()).json();
assert.equal(r.rows[0].forwardedBytes,0);
assert(r.rows[0].onlineMs>=10000);
assert.equal((await receipt("guest",a.guest,180)).status,200);
assert.equal((await receipt("guest",a.guest,180)).status,200);
r=await (await v.ranking()).json();
assert.equal(r.rows[0].forwardedBytes,180);
await storage.put("leader/2026-01",{month:"2026-01",account:"上一月志工",forwardedBytes:100,onlineMs:35000});
const final=await (await v.ranking()).json();
assert.equal(final.honors[0].account,"上一月志工");
console.log("Directory tested: assignment, verified receipts, replay protection, online time and prior-month honors");

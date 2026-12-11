import { cloud,authActions,type Session } from './auth'
import type {AppState} from './data/types'

const keys=['leo.skinGallery','leo.accountSkins','leo.locale','leo.toolbox.yellow']
const fields=['memoryMb','javaAuto','versionIsolation','fullscreen','windowWidth','windowHeight','theme','compactSidebar','autoMemory','reduceMotion','backgroundMusic','showNews','closeOnLaunch','downloadSource']
const select=(obj:any)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]))
const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
function encode(bytes:Uint8Array){
 let out=''
 for(let i=0;i<bytes.length;i+=16384)out+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(out)
}
async function key(session:Session){
 const s=await window.lml!.cloudKey(session.key!,false)
 return crypto.subtle.importKey('raw',decode(s),'AES-GCM',false,['encrypt','decrypt'])
}
export async function upload(s:Session,state:AppState,revision:string){
 const {settings,accounts,tasks,...lists}=state
 const data={schema:1,lists,accounts:accounts.map(({id,type,username,uuid,selected,hue})=>({id,type,username,uuid,selected,hue})),settings:select(settings),extras:Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]))}
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(s),new TextEncoder().encode(JSON.stringify(data)))
 const payload='v1.'+encode(iv)+'.'+encode(new Uint8Array(encrypted))
 if(payload.length>4100000)throw Error('備份過大，請先整理皮膚收藏')
 const result=await cloud('push',{payload,revision})
 const verify=await cloud('pull')
 if(verify.revision!==result.revision||verify.payload!==payload)throw Error('備份已變動，請重新整理')
 authActions.markSynced(verify.time)
 return result
}
export async function restore(s:Session,state:AppState){
 const data=await cloud('pull')
 if(!data.payload)throw Error('這個帳號尚無備份')
 const [,iv,body]=data.payload.split('.')
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},await key(s),decode(body))
 const x=JSON.parse(new TextDecoder().decode(plain))
 if(x.schema!==1||!x.accounts?.length||!x.lists)throw Error('不支援此備份格式')
 const next:any={...state,settings:{...state.settings,...select(x.settings)},accounts:x.accounts}
 for(const k of ['versions','mods','modpacks','shaders','resourcePacks','dataPacks','servers']){
  if(!Array.isArray(x.lists[k]))throw Error('清單格式不符')
  next[k]=x.lists[k].map((row:any)=>{
    const local=(state as any)[k].find((i:any)=>i.id===row.id)
    return 'installed' in row?{...row,installed:!!local?.installed}:row
  })
 }
 for(const row of state.versions)if(row.installed&&!next.versions.some((v:any)=>v.id===row.id))next.versions.push({...row,isDefault:false})
 if(!confirm('還原 '+new Date(data.time).toLocaleString()+' 的設定與清單？本機會先保留一份還原前資料，遊戲檔案不會被刪除。'))return
 const original=Object.fromEntries([...keys,'lml-launcher-v1'].map(k=>[k,localStorage.getItem(k)]))
 localStorage.setItem('lml-before-restore',JSON.stringify(original))
 const write=(k:string,v:string|null)=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v)
 try{
   for(const k of keys)write(k,x.extras[k]??null)
   write('lml-launcher-v1',JSON.stringify(next))
 }catch(e){for(const [k,v] of Object.entries(original))write(k,v);throw e}
 authActions.markSynced(data.time)
 location.reload()
}

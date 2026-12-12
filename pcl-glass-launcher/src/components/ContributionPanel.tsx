import {useEffect,useState} from "react";
import {Button,Input} from "@glisse";
import {useSession} from "../auth";
import {Card,SectionTitle} from "./ui";

type Stats={account:string;onlineMs:number;forwardedBytes:number};
type Rank={month:string;rows:Stats[]};
type NodeStatus={accepting:boolean;onlineMs:number;movedBytes:number;limitBytes:number;pairs:number};
const traffic=(bytes:number)=>bytes<1048576 ? (bytes/1024).toFixed(1)+" KiB" : (bytes/1048576).toFixed(1)+" MiB";
const time=(ms:number)=>Math.floor(ms/3600000)+" 小時 "+Math.floor(ms/60000)%60+" 分鐘";

export function ContributionPanel(){
  const session=useSession();
  const [status,setStatus]=useState<NodeStatus|null>(null);
  const [limit,setLimit]=useState(()=>localStorage.getItem("lml-volunteer-limit")||"512");
  const [rank,setRank]=useState<Rank|null>(null);
  const [error,setError]=useState("");
  const [rankingError,setRankingError]=useState("");
  const [busy,setBusy]=useState(false);
  const [showRank,setShowRank]=useState(false);
  const api=window.lml?.volunteer;

  useEffect(()=>{
    if(!api)return;
    let active=true;
    const refresh=()=>api("status").then(value=>{if(active)setStatus(value);}).catch(()=>{});
    void refresh();
    const timer=setInterval(refresh,2000);
    return ()=>{active=false;clearInterval(timer);};
  },[api]);

  async function toggle(){
    if(!api||busy)return;
    setBusy(true);setError("");
    try{
      if(status?.accepting){
        setStatus(await api("stop"));
      }else if(session?.token){
        const mib=Number(limit);
        if(!Number.isInteger(mib)||mib<1||mib>102400)throw Error("請設定 1 到 102400 MiB");
        setStatus(await api("start",{mib,ticket:session.token}));
        localStorage.setItem("lml-volunteer-limit",String(mib));
      }
    }catch(e){setError(e instanceof Error?e.message:"操作失敗");}
    finally{setBusy(false);}
  }

  async function openRanking(){
    if(!api)return;
    setShowRank(true);setRankingError("");
    try{setRank(await api("ranking"));}
    catch{setRankingError("目前無法載入貢獻排行榜");}
  }

  return <Card>
    <SectionTitle title="贊助流量" sub="自行開啟節點，讓無法直連的玩家轉送遊戲資料。" />
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <label htmlFor="contribution-limit">本次流量上限（MiB）</label>
      <Input id="contribution-limit" aria-label="本次流量上限" value={limit} onValueChange={setLimit} inputMode="numeric" disabled={busy||status?.accepting}/>
      <Button disabled={!api||busy||(!status?.accepting&&!session?.token)} variant="filled" onClick={toggle}>
        {busy?"處理中…":status?.accepting?"停止贊助":"開啟贊助"}
      </Button>
    </div>
    {!session?.token && <p>登入 LML 帳號後即可開啟。</p>}
    {status && <p role="status">{status.accepting?"可接受連線":"已停止接受新連線"} · {time(status.onlineMs)} · 已轉送 {traffic(status.movedBytes)} / {traffic(status.limitBytes)}</p>}
    {error&&<p role="alert">{error}</p>}
    <Button disabled={!api} onClick={()=>void openRanking()}>{showRank?"重新整理排行榜":"查看貢獻排行榜"}</Button>
    {showRank && (rankingError?<p role="alert">{rankingError}</p>:rank?<div>
      <h3>{rank.month} 貢獻排行榜</h3>
      {rank.rows.length?<table style={{width:"100%",textAlign:"left"}}>
        <thead><tr><th>貢獻者</th><th>在線時數</th><th>已核對的轉送量</th></tr></thead>
        <tbody>{rank.rows.map(row=><tr key={row.account}><td>{row.account}</td><td>{time(row.onlineMs)}</td><td>{traffic(row.forwardedBytes)}</td></tr>)}</tbody>
      </table>:<p>本月還沒有貢獻紀錄。</p>}
    </div>:<p role="status">載入中…</p>)}
  </Card>;
}

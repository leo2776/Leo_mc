import {useEffect,useState} from "react";

export const relayPathLabel: Record<string,string> = {
  idle: "等待啟動 Minecraft",
  approval: "等待房主允許",
  testing: "正在測試直連",
  direct: "已直連",
  volunteer: "使用贊助節點",
  "finding-volunteer": "正在尋找贊助節點",
  official: "使用官網中繼",
  relay: "使用 Loca.lt 中繼",
};

export function useRelayStatus() {
  const [status,setStatus] = useState<{code:string;requests:string[];paths:string[];guestPath:string}>({
    code:"", requests:[], paths:[], guestPath:"",
  });
  useEffect(() => {
    const relay = window.lml?.relay;
    if (!relay) return;
    let active = true;
    const refresh = () => relay("status").then(result => { if (active) setStatus(result); }).catch(() => {});
    void refresh();
    const timer = setInterval(refresh,500);
    return () => { active=false; clearInterval(timer); };
  }, []);
  return status;
}

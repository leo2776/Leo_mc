const origins = ["https://leomc.leoapp.cc.cd", "https://leo-minecraft-launcher.deephouse64.chatgpt.site"];
async function siteFetch(path, options={}) {
  if (!/^\/(api\/(world\/(?:list|redeem|upload|download)|cloud\/(?:health|register|login|logout|pull|push|rooms|create|join|leave|status|profile|relay-ticket|volunteer-ticket)|releases|notice\?channel=launcher)|download\/[a-f0-9]{64})$/.test(path)) throw Error("無效的官網路徑");
  let last;
  for (const origin of origins) {
    const url = origin + path;
    try {
      const response = await fetch(url, {
        ...options, headers: { "User-Agent":"LeoLauncher/1.10.0", ...options.headers },
        signal:AbortSignal.any([AbortSignal.timeout(path.startsWith("/api/world/") ? 240000 : path.startsWith("/api/") ? 7000 : 600000), ...(options.signal?[options.signal]:[])]),
        redirect:"error",
      });
      if (response.url !== url || response.status >= 500 || response.status === 403 || response.headers.get("content-type")?.includes("text/html")) {
        await response.body?.cancel();
        throw Error("官網回應異常 " + response.status);
      }
      return response;
    } catch (e) {
      last=e;
      if (options.method==="POST" && !["ENOTFOUND","EAI_AGAIN","ECONNREFUSED","UND_ERR_CONNECT_TIMEOUT"].includes(e?.cause?.code)) throw e;
    }
  }
  throw new TypeError("無法連線至 LML 官網，請稍後重試。",{cause:last});
}
module.exports={siteFetch};

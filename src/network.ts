const WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
const ALLOWED=new Set(["api.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com","api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com","api.gateio.ws","www.okx.com","api.bitget.com"]);
const inFlight=new Map<string,Promise<Response>>();
async function directRequest(url:string,init:RequestInit):Promise<Response>{
 const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),3500);
 try{const signal=init.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal;return await fetch(url,{...init,signal});}
 finally{window.clearTimeout(timeout);}
}
async function proxyRequest(url:string,signal?:AbortSignal):Promise<Response>{
 const timeout=AbortSignal.timeout(6500),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 return fetch(WORKER+"/api/proxy?url="+encodeURIComponent(url),{method:"GET",cache:"no-store",signal:combined,headers:{accept:"application/json"}});
}
export async function fetchMarket(url:string,init:RequestInit={}):Promise<Response>{
 const method=String(init.method||"GET").toUpperCase();let parsed:URL;
 try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 const entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{});
 const carriesSecret=[...parsed.searchParams.keys()].some(k=>/api.?key|token|secret|access.?token/i.test(k))||entries.some(([k])=>/api.?key|token|secret|authorization/i.test(k));
 if(parsed.protocol!=="https:"||!ALLOWED.has(parsed.hostname.toLowerCase())||method!=="GET"||carriesSecret)return fetch(url,init);
 const key=parsed.toString(),existing=inFlight.get(key);if(existing)return (await existing).clone();
 const request=(async()=>{
  let directError:unknown;
  try{const direct=await directRequest(key,init);const type=direct.headers.get("content-type")||"";if(direct.ok&&type.toLowerCase().includes("json"))return direct;directError=new Error("Direct market API HTTP "+direct.status);}catch(error){directError=error;}
  try{const proxy=await proxyRequest(key,init.signal||undefined);if(proxy.ok&&((proxy.headers.get("content-type")||"").toLowerCase().includes("json")))return proxy;throw new Error("Market proxy HTTP "+proxy.status);}catch(error){throw new Error("منابع مستقیم و جایگزین بازار در دسترس نیستند: "+String((error as any)?.message||directError||"network"));}
 })();
 inFlight.set(key,request);try{return (await request).clone();}finally{inFlight.delete(key);}
}

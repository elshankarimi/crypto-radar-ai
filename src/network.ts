import {Capacitor,registerPlugin} from "@capacitor/core";
type NativeNetworkState={connected:boolean;vpn:boolean;wifi:boolean;cellular:boolean};
const RadarNetwork=registerPlugin<{networkState():Promise<NativeNetworkState>}>("RadarNative");
export async function getNetworkMode():Promise<"vpn"|"fallback"> {
 if(!Capacitor.isNativePlatform())return "fallback";
 try{const state=await RadarNetwork.networkState();return state.vpn?"vpn":"fallback";}catch{return "fallback";}
}
const WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
const ALLOWED=new Set(["api.binance.com","fapi.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com","api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","api.blockchaincenter.net","api.alternative.me","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com","api.gateio.ws","www.okx.com","api.bitget.com","api.wallex.ir","api.tabdeal.org","apiv2.nobitex.ir","api.bitpin.org","api.bitpin.ir","api.kkcex.com","api.mexc.com"]);
const inFlight=new Map<string,Promise<Response>>();
let proxyBackoffUntil=0;
const jsonResponse=(r:Response)=>r.ok&&(r.headers.get("content-type")||"").toLowerCase().includes("json");
async function directRequest(url:string,init:RequestInit):Promise<Response>{
 const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),4500);
 try{const signal=init.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal;return await fetch(url,{...init,signal});}
 finally{window.clearTimeout(timeout);}
}
async function proxyRequest(url:string,signal?:AbortSignal):Promise<Response>{
 const timeout=AbortSignal.timeout(11000),combined=signal?AbortSignal.any([signal,timeout]):timeout,mode=await getNetworkMode();
 return fetch(WORKER+"/api/proxy?url="+encodeURIComponent(url)+"&networkMode="+mode,{method:"GET",cache:"no-store",signal:combined,headers:{accept:"application/json"}});
}
/** Direct handset-only request. Never contacts the Worker. */
export async function fetchMarketDirect(url:string,init:RequestInit={}):Promise<Response>{
 const method=String(init.method||"GET").toUpperCase();let parsed:URL;
 try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 if(parsed.protocol!=="https:"||!ALLOWED.has(parsed.hostname.toLowerCase())||method!=="GET")return fetch(url,init);
 const key=parsed.toString(),existing=inFlight.get("direct:"+key);if(existing)return (await existing).clone();
 const request=(async()=>{const r=await directRequest(key,init);if(jsonResponse(r))return r;throw new Error("Direct market API HTTP "+r.status);})();
 inFlight.set("direct:"+key,request);try{return (await request).clone();}finally{inFlight.delete("direct:"+key);}
}
export async function fetchMarket(url:string,init:RequestInit={}):Promise<Response>{
 const method=String(init.method||"GET").toUpperCase();let parsed:URL;
 try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 const entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{});
 const demoKeyHeader=entries.some(([k])=>String(k).toLowerCase()==="x-cg-demo-api-key");
 const demoKeyParam=[...parsed.searchParams.keys()].some(k=>k.toLowerCase()==="x_cg_demo_api_key");
 const carriesSecret=[...parsed.searchParams.keys()].some(k=>/api.?key|token|secret|access.?token/i.test(k))||entries.some(([k])=>/api.?key|token|secret|authorization/i.test(k));
 if(parsed.protocol!=="https:"||!ALLOWED.has(parsed.hostname.toLowerCase())||method!=="GET"||(carriesSecret&&!demoKeyHeader&&!demoKeyParam))return fetch(url,init);
 const key=parsed.toString(),existing=inFlight.get(key);if(existing)return (await existing).clone();
 const request=(async()=>{
  let directError:unknown,proxyError:unknown;
  const direct=async()=>{const r=await directRequest(key,init);if(jsonResponse(r))return r;throw new Error("Direct market API HTTP "+r.status);};
  const proxy=async()=>{
   if(Date.now()<proxyBackoffUntil)throw new Error("Market proxy temporarily skipped after a recent rate-limit or availability failure");
   const safeTarget=new URL(key);if(demoKeyParam)safeTarget.searchParams.delete("x_cg_demo_api_key");
   let r:Response;
   try{r=await proxyRequest(safeTarget.toString(),init.signal||undefined);}
   catch(error){proxyBackoffUntil=Date.now()+60_000;throw error;}
   if(jsonResponse(r))return r;
   if(r.status===429)proxyBackoffUntil=Date.now()+5*60_000;
   else if(r.status>=500)proxyBackoffUntil=Date.now()+60_000;
   throw new Error("Market proxy HTTP "+r.status);
  };
  // Public exchange APIs are queried directly first; the Worker is a CORS/network fallback.
  try{return await direct();}catch(error){directError=error;}
  try{return await proxy();}catch(error){proxyError=error;}
  throw new Error("دریافت داده بازار از مسیر سرور و اتصال مستقیم ناموفق بود: "+String((proxyError as any)?.message||directError||"network"));
 })();
 inFlight.set(key,request);try{return (await request).clone();}finally{inFlight.delete(key);}
}

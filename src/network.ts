import {Capacitor,registerPlugin} from "@capacitor/core";
type NativeNetworkState={connected:boolean;vpn:boolean;wifi:boolean;cellular:boolean};
type NativeDirectResponse={status:number;body:string;contentType:string};
const RadarNetwork=registerPlugin<{networkState():Promise<NativeNetworkState>;fetchPublicGet(options:{url:string;headers?:Record<string,string>}):Promise<NativeDirectResponse>}>("RadarNative");
export async function getNetworkMode():Promise<"vpn"|"fallback"> {
 if(!Capacitor.isNativePlatform())return "fallback";
 try{const state=await RadarNetwork.networkState();return state.vpn?"vpn":"fallback";}catch{return "fallback";}
}
const WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
const ALLOWED=new Set(["api.binance.com","fapi.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com","api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","api.blockchaincenter.net","api.alternative.me","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com","api.gateio.ws","www.okx.com","api.bitget.com","api.wallex.ir","api.tabdeal.org","apiv2.nobitex.ir","api.bitpin.org","api.bitpin.ir","api.kkcex.com","api.mexc.com"]);
const DIRECT_ONLY=new Set(["tokenunlocks.org","pattern.plus"]);
const inFlight=new Map<string,Promise<Response>>();
let proxyBackoffUntil=0;
const jsonResponse=(r:Response)=>r.ok&&(r.headers.get("content-type")||"").toLowerCase().includes("json");
function validatePublicGet(url:string,init:RequestInit){
 let parsed:URL;try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 if(parsed.protocol!=="https:"||(!ALLOWED.has(parsed.hostname.toLowerCase())&&!DIRECT_ONLY.has(parsed.hostname.toLowerCase()))||String(init.method||"GET").toUpperCase()!=="GET")throw new Error("Market-data host or method is not allowed");
 return parsed;
}
async function directRequest(url:string,init:RequestInit):Promise<Response>{
 const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),4500);
 try{const signal=init.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal;try{return await fetch(url,{...init,signal});}catch(error){if(!Capacitor.isNativePlatform()||init.signal?.aborted)throw error;const entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{}),headers:Record<string,string>={};for(const [key,value] of entries){if(["accept","x-cg-demo-api-key"].includes(String(key).toLowerCase()))headers[String(key).toLowerCase()]=String(value);}const native=await RadarNetwork.fetchPublicGet({url,headers});return new Response(native.body,{status:native.status,headers:{"content-type":native.contentType||"application/json"}});}}
 finally{window.clearTimeout(timeout);}
}
async function proxyRequest(url:string,signal?:AbortSignal):Promise<Response>{
 const timeout=AbortSignal.timeout(11000),combined=signal?AbortSignal.any([signal,timeout]):timeout,mode=await getNetworkMode();
 return fetch(WORKER+"/api/proxy?url="+encodeURIComponent(url)+"&networkMode="+mode,{method:"GET",cache:"no-store",signal:combined,headers:{accept:"application/json"}});
}
/** Phone-only transport. It never contacts Cloudflare, even when the source fails. */
export async function fetchMarketDirect(url:string,init:RequestInit={}):Promise<Response>{
 const parsed=validatePublicGet(url,init),key=parsed.toString(),entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{}),sensitive=entries.some(([name])=>/authorization|api.?key|token|secret|cookie/i.test(String(name))),accept=entries.find(([name])=>String(name).toLowerCase()==="accept")?.[1]||"",cacheKey="direct:"+key+":"+String(accept),existing=sensitive?undefined:inFlight.get(cacheKey);
 if(existing)return (await existing).clone();
 const request=(async()=>{const r=await directRequest(key,init);if(jsonResponse(r))return r;throw new Error("Direct market API HTTP "+r.status);})();
 if(!sensitive)inFlight.set(cacheKey,request);try{return (await request).clone();}finally{if(!sensitive)inFlight.delete(cacheKey);}
}
/** Backward-compatible name; ordinary requests are handset-direct only. */
export async function fetchMarket(url:string,init:RequestInit={}):Promise<Response>{
 return fetchMarketDirect(url,init);
}
const RSS_HOSTS=new Set(["www.coindesk.com","cointelegraph.com","decrypt.co","www.theblock.co","blockworks.co","cryptoslate.com","bitcoinmagazine.com","coinjournal.net"]);
/** Direct handset-only RSS text request; no Worker fallback is performed here. */
export async function fetchPublicTextDirect(url:string,init:RequestInit={}):Promise<string>{
 let parsed:URL;try{parsed=new URL(url);}catch{throw new Error("Invalid public feed URL");}
 if(parsed.protocol!=="https:"||!RSS_HOSTS.has(parsed.hostname.toLowerCase())||String(init.method||"GET").toUpperCase()!=="GET")throw new Error("Public feed host or method is not allowed");
 const response=await directRequest(parsed.toString(),init);if(!response.ok)throw new Error("Direct public feed HTTP "+response.status);
 return response.text();
}
/**
 * Explicit emergency path. Call only after the caller has exhausted every applicable
 * handset provider. The proxy never receives API keys, auth headers, or other secrets.
 */
export async function fetchMarketEmergencyFallback(url:string,init:RequestInit={}):Promise<Response>{
 const parsed=validatePublicGet(url,init),entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{});
 const demoKeyHeader=entries.some(([key])=>String(key).toLowerCase()==="x-cg-demo-api-key"),demoKeyParam=[...parsed.searchParams.keys()].some(key=>key.toLowerCase()==="x_cg_demo_api_key");
 const hasSecretHeader=entries.some(([key])=>/api.?key|token|secret|authorization/i.test(String(key))&&!demoKeyHeader);
 let directError:unknown;
 try{return await fetchMarketDirect(parsed.toString(),init);}catch(error){directError=error;}
 if(DIRECT_ONLY.has(parsed.hostname.toLowerCase())||hasSecretHeader||[...parsed.searchParams.keys()].some(key=>/api.?key|token|secret|access.?token/i.test(key)&&key.toLowerCase()!=="x_cg_demo_api_key"))throw directError;
 if(Date.now()<proxyBackoffUntil)throw new Error("Emergency Worker fallback is temporarily paused after a rate-limit or availability failure");
 const safeTarget=new URL(parsed.toString());if(demoKeyParam)safeTarget.searchParams.delete("x_cg_demo_api_key");
 const safeHeaders=new Headers(init.headers);if(demoKeyHeader)safeHeaders.delete("x-cg-demo-api-key");const safeInit=demoKeyHeader?{...init,headers:safeHeaders}:init;
 let response:Response;
 try{response=await proxyRequest(safeTarget.toString(),safeInit.signal||undefined);}catch(error){proxyBackoffUntil=Date.now()+60_000;throw error;}
 if(jsonResponse(response))return response;
 if(response.status===429)proxyBackoffUntil=Date.now()+5*60_000;
 else if(response.status>=500)proxyBackoffUntil=Date.now()+60_000;
 throw new Error("Emergency Worker fallback HTTP "+response.status);
}

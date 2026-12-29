import {Capacitor,registerPlugin} from "@capacitor/core";
type NativeNetworkState={connected:boolean;vpn:boolean;wifi:boolean;cellular:boolean};
type NativeDirectResponse={status:number;body:string;contentType:string};
const RadarNetwork=registerPlugin<{networkState():Promise<NativeNetworkState>;fetchPublicGet(options:{url:string;headers?:Record<string,string>;timeoutMs?:number}):Promise<NativeDirectResponse>}>("RadarNative");
let networkModeCache:{value:"vpn"|"fallback";at:number}|null=null;
export async function getNetworkMode():Promise<"vpn"|"fallback"> {
 if(!Capacitor.isNativePlatform())return "fallback";
 if(networkModeCache&&Date.now()-networkModeCache.at<2000)return networkModeCache.value;
 try{const state=await RadarNetwork.networkState(),value=state.vpn?"vpn":"fallback";networkModeCache={value,at:Date.now()};return value;}catch{networkModeCache={value:"fallback",at:Date.now()};return "fallback";}
}
const WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
const ALLOWED=new Set(["api.binance.com","data-api.binance.vision","fapi.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com","api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","pro-api.coinmarketcap.com","api.blockchaincenter.net","api.alternative.me","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com","api.gateio.ws","www.okx.com","api.bitget.com","api.wallex.ir","api.tabdeal.org","apiv2.nobitex.ir","api.bitpin.org","api.bitpin.ir","api.kcex.com","api.kkcex.com","raw.githubusercontent.com","cdn.jsdelivr.net","ibahoosham.ir","api.mexc.com","contract.mexc.com","community-api.coinmetrics.io","www.coinboss.com",]);
const DIRECT_ONLY=new Set(["tokenunlocks.org","pattern.plus","api.coinmetrics.io","community-api.coinmetrics.io","contract.mexc.com"]);
const inFlight=new Map<string,Promise<Response>>();
let proxyBackoffUntil=0;
let workerServiceBackoffUntil=0;
function markWorkerServiceBackoff(status:number,body:string){
 if(body.includes("1027")){const now=new Date();workerServiceBackoffUntil=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1)+15_000;}
 else if(status===429)workerServiceBackoffUntil=Date.now()+5*60_000;
 else if(status>=500)workerServiceBackoffUntil=Date.now()+60_000;
}
const WORKER_METHODS:Record<string,string[]>={"/health":["GET"],"/api/proxy":["GET"],"/api/app/latest-release":["GET"],"/api/register":["POST"],"/api/sync":["POST"],"/api/unregister":["POST"],"/api/test-push":["POST"],"/api/news/translate":["POST"],"/api/market/quote":["GET"],"/api/market/quotes":["GET","POST"],"/api/market/indicators":["GET"],"/api/market/search":["GET"],"/api/market/search-dex":["GET"],"/api/market/candles":["GET"],"/api/market/trade-flow":["GET"],"/api/market/dex-flow":["GET"],"/api/research/news":["GET"],"/api/research/news/batch":["POST"],"/api/research/unlocks":["GET"],"/api/ai/enroll":["POST"],"/api/ai/analyze":["POST"]};
/** Allowlisted Worker fallback/service request with account-quota backoff. */
export async function fetchWorkerFallback(path:string,init:RequestInit={},timeoutMs=15000):Promise<Response>{
 if(!path.startsWith("/")||path.startsWith("//"))throw new Error("Worker path must be relative to the configured service");
 const target=new URL(path,WORKER),method=String(init.method||"GET").toUpperCase(),methods=WORKER_METHODS[target.pathname];
 if(target.origin!==WORKER||!methods||!methods.includes(method))throw new Error("Worker route or method is not allowlisted");
 if(Date.now()<workerServiceBackoffUntil)throw new Error("Worker fallback paused after quota/availability failure; handset-direct data remains active");
 const timeout=AbortSignal.timeout(timeoutMs),signal=init.signal?AbortSignal.any([init.signal,timeout]):timeout;
 let response:Response;
 try{response=await fetch(target.toString(),{...init,method,signal,cache:"no-store"});}
 catch(error){workerServiceBackoffUntil=Date.now()+60_000;throw error;}
 if(!response.ok){const body=await response.clone().text().catch(()=>"");markWorkerServiceBackoff(response.status,body);throw new Error("Worker HTTP "+response.status+": "+body.slice(0,180));}
 workerServiceBackoffUntil=0;
 return response;
}

const jsonResponse=(r:Response)=>r.ok&&(r.headers.get("content-type")||"").toLowerCase().includes("json");
async function isUsableDirectResponse(response:Response,expectJson:boolean):Promise<boolean>{
 if(!response.ok)return false;
 if(!expectJson)return true;
 try{JSON.parse(await response.clone().text());return true;}catch{return false;}
}
function validatePublicGet(url:string,init:RequestInit){
 let parsed:URL;try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 if(parsed.protocol!=="https:"||(!ALLOWED.has(parsed.hostname.toLowerCase())&&!DIRECT_ONLY.has(parsed.hostname.toLowerCase()))||String(init.method||"GET").toUpperCase()!=="GET")throw new Error("Market-data host or method is not allowed");
 return parsed;
}
function nativeHeaders(init:RequestInit):Record<string,string>{
 const entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{}),headers:Record<string,string>={};
 for(const [key,value] of entries){const name=String(key).toLowerCase();if(["accept","content-type","x-cg-demo-api-key"].includes(name))headers[name]=String(value);}
 return headers;
}
async function nativeDirectRequest(url:string,init:RequestInit,timeoutMs:number):Promise<Response>{
 const native=await RadarNetwork.fetchPublicGet({url,headers:nativeHeaders(init),timeoutMs});
 return new Response(native.body,{status:native.status,headers:{"content-type":native.contentType||"application/json"}});
}
async function directRequest(url:string,init:RequestInit,expectJson=false,timeoutMs=4500):Promise<Response>{
 const isNative=Capacitor.isNativePlatform(),transportTimeout=Math.max(700,Math.min(4500,timeoutMs));
 let webResponse:Response|undefined,webError:unknown,nativeResponse:Response|undefined,nativeError:unknown;
 // Android's native HTTP stack is first: it avoids WebView CORS/preflight and uses the phone's active VPN route.
 if(isNative){
  try{
   nativeResponse=await nativeDirectRequest(url,init,transportTimeout);
   if(await isUsableDirectResponse(nativeResponse,expectJson))return nativeResponse;
  }catch(error){nativeError=error;}
 }
 if(init.signal?.aborted)throw nativeError||new DOMException("The operation was aborted","AbortError");
 // WebView remains a direct-on-device fallback if native HTTP is unavailable or rejected.
 const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),transportTimeout);
 try{
  const signal=init.signal?AbortSignal.any([init.signal,controller.signal]):controller.signal;
  try{
   webResponse=await fetch(url,{...init,signal});
   if(await isUsableDirectResponse(webResponse,expectJson))return webResponse;
  }catch(error){webError=error;}
 }finally{window.clearTimeout(timeout);}
 if(init.signal?.aborted)throw nativeError||webError||new DOMException("The operation was aborted","AbortError");
 throw nativeError||webError||new Error("Direct handset request failed");
}
async function proxyRequest(url:string,signal?:AbortSignal):Promise<Response>{
 const timeout=AbortSignal.timeout(11000),combined=signal?AbortSignal.any([signal,timeout]):timeout,mode=await getNetworkMode();
 return fetchWorkerFallback("/api/proxy?url="+encodeURIComponent(url)+"&networkMode="+mode,{method:"GET",signal:combined,headers:{accept:"application/json"}},11000);
}
/** Phone-only transport. It never contacts Cloudflare, even when the source fails. */
export async function fetchMarketDirect(url:string,init:RequestInit={},timeoutMs=4500):Promise<Response>{
 const parsed=validatePublicGet(url,init),key=parsed.toString(),entries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{}),sensitive=entries.some(([name])=>/authorization|api.?key|token|secret|cookie/i.test(String(name))),accept=entries.find(([name])=>String(name).toLowerCase()==="accept")?.[1]||"",cacheKey="direct:"+key+":"+String(accept),existing=sensitive?undefined:inFlight.get(cacheKey);
 if(existing)return (await existing).clone();
 const request=(async()=>{const r=await directRequest(key,init,true,timeoutMs);if(await isUsableDirectResponse(r,true))return r;throw new Error("Direct market API HTTP "+r.status);})();
 if(!sensitive)inFlight.set(cacheKey,request);try{return (await request).clone();}finally{if(!sensitive)inFlight.delete(cacheKey);}
}
/** Backward-compatible name; ordinary requests are handset-direct only. */
export async function fetchMarket(url:string,init:RequestInit={}):Promise<Response>{
 return fetchMarketDirect(url,init);
}
const RSS_HOSTS=new Set(["www.coindesk.com","cointelegraph.com","decrypt.co","www.theblock.co","blockworks.co","cryptoslate.com","bitcoinmagazine.com","coinjournal.net","farside.co.uk","charts.explore21.com","r.jina.ai"]);
/** Direct handset-only RSS text request; no Worker fallback is performed here. */
export async function fetchPublicTextDirect(url:string,init:RequestInit={},timeoutMs=4500):Promise<string>{
 let parsed:URL;try{parsed=new URL(url);}catch{throw new Error("Invalid public feed URL");}
 if(parsed.protocol!=="https:"||!RSS_HOSTS.has(parsed.hostname.toLowerCase())||String(init.method||"GET").toUpperCase()!=="GET")throw new Error("Public feed host or method is not allowed");
 const response=await directRequest(parsed.toString(),init,false,timeoutMs);if(!response.ok)throw new Error("Direct public feed HTTP "+response.status);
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

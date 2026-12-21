const WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
const ALLOWED=new Set(["api.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com","api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com"]);
export async function fetchMarket(url:string,init:RequestInit={}):Promise<Response>{
 const method=String(init.method||"GET").toUpperCase();
 let parsed:URL;
 try{parsed=new URL(url);}catch{throw new Error("Invalid market-data URL");}
 const headerEntries=init.headers instanceof Headers?[...init.headers.entries()]:Array.isArray(init.headers)?init.headers:Object.entries(init.headers||{});const carriesSecret=[...parsed.searchParams.keys()].some(k=>/api.?key|token|secret|access.?token/i.test(k))||headerEntries.some(([k])=>/api.?key|token|secret|authorization/i.test(k));
 if(parsed.protocol!=="https:"||!ALLOWED.has(parsed.hostname.toLowerCase())||method!=="GET"||carriesSecret)return fetch(url,init);
 const proxy=()=>fetch(WORKER+"/api/proxy?url="+encodeURIComponent(parsed.toString()),{method:"GET",cache:"no-store",signal:AbortSignal.timeout(8000),headers:{accept:"application/json"}});
 let proxyResponse:Response|undefined;
 // Prefer the Cloudflare Worker for every allowlisted market API. This avoids
 // regional ISP/API blocks and keeps credentials out of the proxy URL.
 try{proxyResponse=await proxy();if(proxyResponse.ok)return proxyResponse;}catch{}
 try{
  const direct=await fetch(url,{...init,signal:init.signal||AbortSignal.timeout(6500)});
  const contentType=direct.headers.get("content-type")||"";
  if(direct.ok&&contentType.toLowerCase().includes("json"))return direct;
  if(proxyResponse)return proxyResponse;
 }catch{}
 if(proxyResponse)return proxyResponse;
 return await proxy();
}

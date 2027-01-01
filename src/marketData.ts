import {rankProviders,recordProviderSuccess,recordProviderFailure} from "./providerRouter";
import {fetchMarketDirect,fetchPublicTextDirect,getNetworkMode} from "./network";
import type { Candle } from "./analysis";
import { compareQuoteFreshness } from "./quoteFreshness";
import {parseFarsideLatestFlow,parseExplore21BitcoinHolderCsv} from "./marketIndicatorParsers";
export type QuoteSource = "Binance" | "KuCoin" | "Bybit" | "Coinbase" | "CoinGecko" | "CoinMarketCap" | "CoinGlass" | "KCEX" | "CoinPaprika" | "Bitpin" | "Gate.io" | "OKX" | "Bitget" | "DexScreener" | "GeckoTerminal" | "Wallex" | "Nobitex" | "Tabdeal" | "ArzPrice" | "IranMarketData";
export type AggregatedQuote = {symbol:string;price:number;change?:number;source:QuoteSource;sourceTime:number|null;receivedAt:number;ageMs:number|null;quality:"exchange-timestamp"|"receive-time";market:"CEX"|"aggregated"|"DEX";};
type Candidate = Omit<AggregatedQuote,"ageMs">;
const CG_IDS:Record<string,string>={BTC:"bitcoin",ETH:"ethereum",BNB:"binancecoin",SOL:"solana",XRP:"ripple",ADA:"cardano",DOGE:"dogecoin",TRX:"tron",TON:"gram",GRAM:"gram",SUI:"sui",AVAX:"avalanche-2",LINK:"chainlink",DOT:"polkadot",LTC:"litecoin",BCH:"bitcoin-cash",UNI:"uniswap",NEAR:"near",APT:"aptos",ARB:"arbitrum",OP:"optimism",PEPE:"pepe",SHIB:"shiba-inu",WAL:"walrus-2",RARE:"superrare"};
const stableQuote=(s:string)=>s.endsWith("USDT")||s.endsWith("USDC")||s.endsWith("USD");
const safeNum=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
async function get(url:string,timeout=12000,headers:Record<string,string>={}){const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);try{const r=await fetchMarketDirect(url,{signal:c.signal,cache:"no-store",headers});if(!r.ok)throw Error(String(r.status));return await r.json();}finally{clearTimeout(t);}}
async function getSpot(url:string,timeoutMs:number,headers:Record<string,string>={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),timeoutMs*2+450);try{const r=await fetchMarketDirect(url,{signal:c.signal,cache:"no-store",headers},timeoutMs);if(!r.ok)throw Error("HTTP "+r.status);return await r.json();}finally{clearTimeout(t);}}
async function getKcexSpot(path:string,timeoutMs:number,headers:Record<string,string>={"content-type":"application/x-www-form-urlencoded"}){let lastError:unknown;for(const host of ["https://api.kcex.com","https://api.kkcex.com"]){try{return await getSpot(host+path,timeoutMs,headers);}catch(error){lastError=error;}}throw lastError||new Error("KCEX public API unavailable");}
/** Direct handset-only read. */
async function getDirect(url:string,timeout=12000){return get(url,timeout);}
async function getBinanceSpot(path:string,timeout=10000){const mode=await getNetworkMode(),hosts=mode==="vpn"?["https://api.binance.com","https://data-api.binance.vision"]:["https://data-api.binance.vision","https://api.binance.com"];let lastError:unknown;for(const host of hosts){try{return await get(host+path,timeout);}catch(error){lastError=error;}}throw lastError||new Error("Binance spot market data unavailable");}
/** Direct handset retry; it never contacts the Worker. */
async function getEmergency(url:string,timeout=12000){return get(url,timeout);}
export const SPOT_SOURCE_PRIORITY={
 vpn:["Binance","KCEX","Coinbase","Bybit","OKX","KuCoin","Gate.io","Bitget","CoinGecko","Tabdeal","Nobitex","Wallex","Bitpin"],
 fallback:["Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget","CoinGecko","ArzPrice","IranMarketData"]
} as const;
export const SPOT_SOURCE_OPTIONS:QuoteSource[]=["Binance","Coinbase","Bybit","KCEX","OKX","KuCoin","Gate.io","Bitget","CoinGecko","Tabdeal","Nobitex","Wallex","Bitpin","ArzPrice","IranMarketData"];
type SpotQuotePayload={price:number;change?:number;sourceTime?:number|null;market?:"CEX"|"aggregated"|"DEX";maxAgeMs?:number};
const sourceCooldownUntil=new Map<string,number>();

let iranMarketCache:{at:number;payload:any}|null=null;
let arzPriceCache:{at:number;rows:any[]}|null=null;
let kcexTickerCache:{at:number;promise:Promise<any>}|null=null;
async function getKcexTickers(timeoutMs:number){
 const now=Date.now();
 if(kcexTickerCache&&now-kcexTickerCache.at<1200)return kcexTickerCache.promise;
 const promise=getKcexSpot("/data/api/v1/getTickers",timeoutMs);
 kcexTickerCache={at:now,promise};
 try{return await promise;}catch(error){if(kcexTickerCache?.promise===promise)kcexTickerCache=null;throw error;}
}
const parseSourceTime=(value:unknown)=>{const n=Number(value);if(Number.isFinite(n)&&n>0)return n>1e12?n:n*1000;const parsed=Date.parse(String(value||""));return Number.isFinite(parsed)?parsed:null;};
async function getIranMarketRows(timeoutMs:number){if(iranMarketCache&&Date.now()-iranMarketCache.at<25*60_000)return iranMarketCache.payload;let payload:any;try{payload=await getSpot("https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/latest-toman.json",timeoutMs);}catch{payload=await getSpot("https://cdn.jsdelivr.net/gh/iran-market/iran-market.github.io@main/data/latest-toman.json",timeoutMs);}if(!payload?.data?.categories)throw Error("Iran Market Data feed unavailable");iranMarketCache={at:Date.now(),payload};return payload;}
let wallexMarketsCache:{at:number;promise:Promise<any>}|null=null;
async function getWallexMarkets(timeoutMs:number){
 const now=Date.now();
 if(wallexMarketsCache&&now-wallexMarketsCache.at<30000)return wallexMarketsCache.promise;
 const promise=getSpot("https://api.wallex.ir/v1/markets",Math.max(timeoutMs,2500));
 wallexMarketsCache={at:now,promise};
 try{return await promise;}catch(error){if(wallexMarketsCache?.promise===promise)wallexMarketsCache=null;throw error;}
}
async function getArzPriceRows(timeoutMs:number){if(arzPriceCache&&Date.now()-arzPriceCache.at<60_000)return arzPriceCache.rows;const payload=await getSpot("https://ibahoosham.ir/arzprice/w-api/category/crypto",timeoutMs),rows=Array.isArray(payload?.items)?payload.items:Array.isArray(payload?.data?.items)?payload.data.items:[];if(!rows.length)throw Error("ArzPrice crypto feed unavailable");arzPriceCache={at:Date.now(),rows};return rows;}
async function fetchAggregatedQuoteUncached(rawSymbol:string,assetName="",preferredSource?:QuoteSource,onlySource=false,persistLock=true):Promise<AggregatedQuote|null>{
 const symbol=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,""),base=symbol.replace(/(USDT|USDC|USD)$/,"");
 if(!base)return null;
 const mode=await getNetworkMode(),priority=mode==="vpn"?SPOT_SOURCE_PRIORITY.vpn:SPOT_SOURCE_PRIORITY.fallback,sourceTimeout=mode==="vpn"?900:800,ordered=onlySource&&preferredSource?[preferredSource]:preferredSource?[preferredSource,...priority.filter(source=>source!==preferredSource)]:[...priority];
 const fresh=(price:number,source:QuoteSource,sourceTime:number|null,market:AggregatedQuote["market"],change=0,maxAgeMs=120000):AggregatedQuote|null=>{
  if(!safeNum(price)||sourceTime&&(Date.now()-sourceTime>maxAgeMs||sourceTime>Date.now()+30000))return null;
  const receivedAt=Date.now();return {symbol:base,price,change,source,sourceTime,receivedAt,ageMs:sourceTime?Math.max(0,receivedAt-sourceTime):null,quality:sourceTime?"exchange-timestamp":"receive-time",market};
 };
 const loaders:Record<string,()=>Promise<SpotQuotePayload|null>>={
  KCEX:async()=>{let r:any;try{const all=await getKcexTickers(sourceTimeout),rows=all?.data||all;r=rows?.[base.toLowerCase()+"_usdt"];}catch{}if(!r){const one=await getKcexSpot("/data/api/v1/getTicker?market="+encodeURIComponent(base.toLowerCase()+"_usdt"),sourceTimeout);r=one?.data||one;}const p=Number(r?.price);return safeNum(p)?{price:p,change:Number(r.rate)||0,sourceTime:parseSourceTime(r.timestamp||r.time),market:"CEX"}:null;},
  Binance:async()=>{const hosts=mode==="vpn"?["https://api.binance.com","https://data-api.binance.vision"]:["https://data-api.binance.vision","https://api.binance.com"];let x:any=null;for(const host of hosts){try{x=await getSpot(host+"/api/v3/ticker/24hr?symbol="+encodeURIComponent(base+"USDT"),sourceTimeout);if(safeNum(Number(x?.lastPrice)))break;x=null;}catch{x=null;}}const p=Number(x?.lastPrice);return safeNum(p)?{price:p,change:Number(x.priceChangePercent)||0,sourceTime:Number(x.closeTime)||null,market:"CEX"}:null;},
  Coinbase:async()=>{let x:any;try{x=await getSpot("https://api.exchange.coinbase.com/products/"+base+"-USD/ticker",sourceTimeout);}catch{x=await getSpot("https://api.exchange.coinbase.com/products/"+base+"-USDT/ticker",sourceTimeout);}const price=Number(x?.price);return safeNum(price)?{price,sourceTime:Date.parse(x.time)||null,market:"CEX"}:null;},
  Bybit:async()=>{let x:any;try{x=await getSpot("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+encodeURIComponent(base+"USDT"),sourceTimeout);}catch{x=await getSpot("https://api.bybit.eu/v5/market/tickers?category=spot&symbol="+encodeURIComponent(base+"USDT"),sourceTimeout);}const r=x.result?.list?.[0],p=Number(r?.lastPrice);return safeNum(p)?{price:p,change:Number(r.price24hPcnt)*100||0,sourceTime:Number(x.time)||null,market:"CEX"}:null;},
  CoinGecko:async()=>{let id=CG_IDS[base];if(!id){const search=await getSpot("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(assetName||base),sourceTimeout),rows=(search.coins||[]).filter((x:any)=>String(x.symbol||"").toUpperCase()===base),exact=rows.find((x:any)=>assetName&&String(x.name||"").toLowerCase()===assetName.toLowerCase()),chosen=exact||(rows.length===1?rows[0]:null);id=chosen?.id;}if(!id)return null;const x=await getSpot("https://api.coingecko.com/api/v3/simple/price?ids="+encodeURIComponent(id)+"&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true",sourceTimeout),r=x[id],p=Number(r?.usd),sourceTime=Number(r?.last_updated_at)*1000||null;return safeNum(p)&&sourceTime?{price:p,change:Number(r.usd_24h_change)||0,sourceTime,market:"aggregated"}:null;},
  KuCoin:async()=>{const x=await getSpot("https://api.kucoin.com/api/v1/market/stats?symbol="+encodeURIComponent(base+"-USDT"),sourceTimeout),r=x.data,p=Number(r?.last);return safeNum(p)?{price:p,change:Number(r.changeRate)*100||0,sourceTime:parseSourceTime(x.time),market:"CEX"}:null;},
  "Gate.io":async()=>{const rows=await getSpot("https://api.gateio.ws/api/v4/spot/tickers?currency_pair="+encodeURIComponent(base+"_USDT"),sourceTimeout),r=Array.isArray(rows)?rows[0]:null,p=Number(r?.last);return safeNum(p)?{price:p,change:Number(r?.change_percentage)||0,market:"CEX"}:null;},
  OKX:async()=>{const x=await getSpot("https://www.okx.com/api/v5/market/ticker?instId="+encodeURIComponent(base+"-USDT"),sourceTimeout),r=x.data?.[0],p=Number(r?.last),open=Number(r?.open24h);return safeNum(p)?{price:p,change:open>0?(p/open-1)*100:0,sourceTime:parseSourceTime(r?.ts),market:"CEX"}:null;},
  Bitget:async()=>{const x=await getSpot("https://api.bitget.com/api/v2/spot/market/tickers?symbol="+encodeURIComponent(base+"USDT"),sourceTimeout),r=x.data?.[0],p=Number(r?.lastPr);return safeNum(p)?{price:p,change:Number(r?.change24h)*100||0,sourceTime:parseSourceTime(x.requestTime),market:"CEX"}:null;},
  Tabdeal:async()=>{const x=await getSpot("https://api.tabdeal.org/r/api/v1/depth?tabdealSymbol="+encodeURIComponent(base+"_USDT"),sourceTimeout),r=x.data||x.result||x,bid=Number(Array.isArray(r.bids?.[0])?r.bids[0][0]:r.bids?.[0]?.price),ask=Number(Array.isArray(r.asks?.[0])?r.asks[0][0]:r.asks[0]?.price),price=bid>0&&ask>=bid?(bid+ask)/2:NaN;return safeNum(price)?{price,market:"CEX"}:null;},
  Nobitex:async()=>{const x=await getSpot("https://apiv2.nobitex.ir/market/stats?srcCurrency="+encodeURIComponent(base.toLowerCase())+"&dstCurrency=usdt",sourceTimeout),r=x.stats?.[base.toLowerCase()+"-usdt"],price=Number(r?.latest);return safeNum(price)?{price,change:Number(r.dayChange)||0,market:"CEX"}:null;},
  Wallex:async()=>{const x=await getWallexMarkets(sourceTimeout),r=x.result?.symbols?.[base+"USDT"]?.stats,price=Number(r?.lastPrice);return safeNum(price)?{price,change:Number(r?.["24h_ch"])||0,market:"CEX"}:null;},
  Bitpin:async()=>{const payload=await getSpot("https://api.bitpin.org/api/v1/mkt/tickers/",sourceTimeout),rows=Array.isArray(payload)?payload:payload.results||payload.data||[],r=rows.find((v:any)=>String(v.symbol||"").toUpperCase()===(base+"_USDT")),price=Number(r?.price??r?.last_price??r?.last);return safeNum(price)?{price,change:Number(r?.daily_change_percentage??r?.change_percent)||0,market:"CEX"}:null;},
  ArzPrice:async()=>{const rows=await getArzPriceRows(sourceTimeout),matches=rows.filter((r:any)=>{const s=String(r.symbol||"").toUpperCase().replace(/[^A-Z0-9]/g,"");return [base,base+"USD",base+"USDT"].includes(s)&&String(r.unit||r.currency||"").toLowerCase()==="usd";}),row=matches.length===1?matches[0]:matches.find((r:any)=>String(r.symbol||"").toUpperCase().replace(/[^A-Z0-9]/g,"")===base),price=Number(row?.price),sourceTime=parseSourceTime(row?.timestamp);return safeNum(price)&&sourceTime?{price,change:Number(row.changePercent)||0,sourceTime,market:"aggregated",maxAgeMs:5*60_000}:null;},
  IranMarketData:async()=>{const payload=await getIranMarketRows(sourceTimeout),categories=payload?.data?.categories||{},rows=Object.values(categories).flatMap((v:any)=>Array.isArray(v)?v:[]),valid=(r:any)=>r&&!r.stale&&!((r.quality||[]).some((q:any)=>["stale","spike"].includes(String(q))))&&parseSourceTime(r.timestamp),direct=rows.find((r:any)=>r.symbol===base+"_USD"&&r.currency==="USD"&&valid(r)),local=rows.find((r:any)=>r.symbol===base+"_IRR"&&valid(r)),usdt=rows.find((r:any)=>r.symbol==="USDT_IRR"&&valid(r));if(direct){const sourceTime=parseSourceTime(direct.timestamp);return {price:Number(direct.price),change:Number(direct.change_pct)||0,sourceTime,market:"aggregated",maxAgeMs:45*60_000};}if(local&&usdt&&Number(usdt.price)>0){const sourceTime=parseSourceTime(local.timestamp);return {price:Number(local.price)/Number(usdt.price),change:Number(local.change_pct)||0,sourceTime,market:"aggregated",maxAgeMs:45*60_000};}return null;}
 };
 // Probe the network-specific first choice alone: a healthy preferred exchange
 // returns immediately without waiting for any slower fallback exchange.
 const probe=async(source:string):Promise<AggregatedQuote|null>=>{
  const cooldownKey=mode+":"+source+":"+base,loader=loaders[source];
  if(!loader)return null;
  const started=Date.now();
  try{
   const value=await loader(),quote=value?fresh(value.price,source as QuoteSource,value.sourceTime??null,value.market||"CEX",value.change||0,value.maxAgeMs||120000):null;
   const latency=Date.now()-started;
   if(quote){
    const age=quote.ageMs??0,freshness=quote.sourceTime?Math.max(0,1-age/120000):0.55,quality=quote.quality==="exchange-timestamp"?0.95:0.65,completeness=quote.change!==undefined?1:0.8;
    recordProviderSuccess("spot",mode==="vpn"?"vpn":"direct",source,latency,{quality,freshness,completeness});
    if(persistLock)sourceCooldownUntil.delete(cooldownKey);
    return quote;
   }
   recordProviderFailure("spot",mode==="vpn"?"vpn":"direct",source);
   if(persistLock)sourceCooldownUntil.set(cooldownKey,Date.now()+(source==="KCEX"?2500:5000));
   return null;
  }catch{
   recordProviderFailure("spot",mode==="vpn"?"vpn":"direct",source);
   if(persistLock)sourceCooldownUntil.set(cooldownKey,Date.now()+(source==="KCEX"?2500:5000));
   return null;
  }
 };
 if(ordered.length){const preferred=await probe(ordered[0]);if(preferred)return preferred;}
 for(let offset=1;offset<ordered.length;offset+=3){
  const batch=ordered.slice(offset,offset+3),results=await Promise.all(batch.map(async source=>({source,quote:await probe(source)})));
  for(const result of results)if(result.quote)return result.quote;
 }

 return null;
}
// Coalesce simultaneous requests for the same asset across the chart, watchlist, and floating radar.
const quoteRequestsInFlight=new Map<string,Promise<AggregatedQuote|null>>();
export async function probeSpotSource(rawSymbol:string,source:QuoteSource,assetName=""):Promise<AggregatedQuote|null>{
 return fetchAggregatedQuoteUncached(String(rawSymbol||""),assetName,source,true,false);
}
export async function fetchAggregatedQuote(rawSymbol:string,assetName="",preferredSource?:QuoteSource):Promise<AggregatedQuote|null>{
 let globalPreference:QuoteSource|undefined;try{const saved=localStorage.getItem("cra-spot-source-preference-v1")||"";if((SPOT_SOURCE_OPTIONS as string[]).includes(saved))globalPreference=saved as QuoteSource;}catch{}
 const selectedSource=preferredSource||globalPreference,symbol=String(rawSymbol||"").toUpperCase().replace(/[^A-Z0-9]/g,""),mode=await getNetworkMode(),key=mode+":"+symbol+":"+String(assetName||"").trim().toLowerCase()+":"+(selectedSource||"auto");
 const existing=quoteRequestsInFlight.get(key);if(existing)return existing;
 const request=fetchAggregatedQuoteUncached(symbol,assetName,selectedSource);
 quoteRequestsInFlight.set(key,request);
 try{return await request;}finally{if(quoteRequestsInFlight.get(key)===request)quoteRequestsInFlight.delete(key);}
}
/** Binance public market-data-only candles; no API key or account is required. */
export async function fetchBinanceVisionCandles(rawPair:string,interval:string,limit=500,endTime?:number,signal?:AbortSignal):Promise<number[][]>{
 const pair=String(rawPair||"").toUpperCase().replace(/[-_/]/g,""),base=pair.replace(/(USDT|USDC|USD)$/,"");
 const allowed=new Set(["1m","3m","5m","15m","30m","1h","2h","4h","6h","8h","12h","1d","3d","1w","1M"]);
 if(!/^[A-Z0-9]{2,20}$/.test(base)||!allowed.has(interval))throw new Error("Binance public candle pair or interval is invalid");
 const count=Math.max(20,Math.min(1000,Math.floor(limit))),params=new URLSearchParams({symbol:pair,interval,limit:String(count)});
 if(endTime&&Number.isFinite(endTime))params.set("endTime",String(Math.floor(endTime)));
 const response=await fetchMarketDirect("https://data-api.binance.vision/api/v3/klines?"+params.toString(),{cache:"no-store",signal,headers:{accept:"application/json"}},6500);
 if(!response.ok)throw new Error("Binance public market-data HTTP "+response.status);
 const payload=await response.json();if(!Array.isArray(payload))throw new Error("Binance public market-data payload is invalid");
 const rows=payload.map((row:any[])=>Array.isArray(row)?row.map(Number):[]).filter((row:number[])=>row.length>=11&&Number.isFinite(row[0])&&row[0]>0&&row.slice(1,6).every(Number.isFinite)&&row[4]>0&&(!endTime||row[0]<=endTime)).sort((a:number[],b:number[])=>a[0]-b[0]);
 if(rows.length<20)throw new Error("Binance public market-data returned fewer than 20 valid candles");
 return rows.slice(-count);
}

/** Wallex public UDF OHLCV feed. No API key, account, or Worker is used.
 * Wallex currently serves real 1-minute, 1-hour and 1-day bars. Higher/lower
 * requested frames are resampled locally; unsupported server resolutions are never mislabeled.
 */
export async function fetchWallexCandles(rawPair:string,interval:string,limit=500,endTime?:number,signal?:AbortSignal):Promise<number[][]>{
 const pair=String(rawPair||"").toUpperCase().replace(/[-_/]/g,""),base=pair.replace(/(USDT|USDC|USD|TMN|IRT)$/,""),quote=pair.slice(base.length)||"USDT";
 const frameSeconds:Record<string,number>={"5m":300,"15m":900,"1h":3600,"4h":14400,"1d":86400,"1w":604800,"1M":2592000};
 const baseResolution:Record<string,string>={"5m":"1","15m":"1","1h":"60","4h":"60","1d":"1D","1w":"1D","1M":"1D"};
 const baseSeconds:Record<string,number>={"1":60,"60":3600,"1D":86400};
 if(!/^[A-Z0-9]{2,15}$/.test(base)||!frameSeconds[interval])throw new Error("Wallex candle pair or timeframe is invalid");
 const count=Math.max(20,Math.min(interval==="1M"?450:1000,Math.floor(limit))),resolution=baseResolution[interval],factor=Math.max(1,Math.ceil(frameSeconds[interval]/baseSeconds[resolution]));
 const to=Math.floor((endTime&&Number.isFinite(endTime)?endTime:Date.now())/1000),from=to-baseSeconds[resolution]*(count*factor+3);
 const url="https://api.wallex.ir/v1/udf/history?symbol="+encodeURIComponent(base+quote)+"&resolution="+encodeURIComponent(resolution)+"&from="+from+"&to="+to;
 const response=await fetchMarketDirect(url,{cache:"no-store",signal,headers:{accept:"application/json"}},6500);
 if(!response.ok)throw new Error("Wallex candles HTTP "+response.status);
 const payload=await response.json();
 if(payload?.s!=="ok"||!Array.isArray(payload.t)||!Array.isArray(payload.o)||!Array.isArray(payload.h)||!Array.isArray(payload.l)||!Array.isArray(payload.c)||!Array.isArray(payload.v))throw new Error("Wallex candle history unavailable");
 const length=Math.min(payload.t.length,payload.o.length,payload.h.length,payload.l.length,payload.c.length,payload.v.length);
 const source=Array.from({length},(_,i)=>({time:Number(payload.t[i])*1000,open:Number(payload.o[i]),high:Number(payload.h[i]),low:Number(payload.l[i]),close:Number(payload.c[i]),volume:Number(payload.v[i])}))
  .filter(row=>[row.time,row.open,row.high,row.low,row.close,row.volume].every(Number.isFinite)&&row.time>0&&row.close>0&&(!endTime||row.time<=endTime))
  .sort((a,b)=>a.time-b.time);
 const bucketStart=(time:number)=>{
  const d=new Date(time);
  if(interval==="1w"){const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);d.setUTCHours(0,0,0,0);return d.getTime();}
  if(interval==="1M"){d.setUTCDate(1);d.setUTCHours(0,0,0,0);return d.getTime();}
  const width=frameSeconds[interval]*1000;return Math.floor(time/width)*width;
 };
 const merged=new Map<number,{time:number;open:number;high:number;low:number;close:number;volume:number}>();
 for(const candle of source){
  const key=factor===1?candle.time:bucketStart(candle.time),old=merged.get(key);
  if(!old)merged.set(key,{...candle,time:key});
  else{old.high=Math.max(old.high,candle.high);old.low=Math.min(old.low,candle.low);old.close=candle.close;old.volume+=candle.volume;}
 }
 const rows=[...merged.values()].sort((a,b)=>a.time-b.time).map(row=>[row.time,row.open,row.high,row.low,row.close,row.volume,0,row.close*row.volume,0,0,0]);
 if(rows.length<20)throw new Error("Wallex returned fewer than 20 valid candles");
 return rows.slice(-count);
}

/** Bitpin public OHLCV endpoint. No API key or Worker proxy is used. */
export async function fetchBitpinCandles(rawPair:string,interval:string,limit=500,endTime?:number,signal?:AbortSignal):Promise<number[][]>{
 const pair=String(rawPair||"").toUpperCase().replace(/[-/]/g,"_"),base=pair.replace(/_(USDT|USDC|USD)$/,""),quote=pair.slice(base.length+1)||"USDT";
 const allowed=["5m","15m","30m","1h","3h","4h","6h","1d","1w","1M"];
 if(!/^[A-Z0-9]{2,15}$/.test(base)||!allowed.includes(interval))throw new Error("Bitpin candle symbol or timeframe is invalid");
 const seconds:Record<string,number>={"5m":300,"15m":900,"30m":1800,"1h":3600,"3h":10800,"4h":14400,"6h":21600,"1d":86400,"1w":604800,"1M":2592000};
 const count=Math.max(20,Math.min(1000,Math.floor(limit))),to=Math.floor((endTime&&Number.isFinite(endTime)?endTime:Date.now())/1000),from=to-(seconds[interval]||3600)*count;
 const query=new URLSearchParams({symbol:base+"_"+quote,res:interval,from:String(from),to:String(to)});
 let payload:any=null,lastError:unknown=null;
 for(const origin of ["https://api.bitpin.org","https://api.bitpin.ir"]){
  try{
   const response=await fetchMarketDirect(origin+"/api/v1/mkt/candles/?"+query.toString(),{cache:"no-store",signal,headers:{accept:"application/json"}},8500);
   if(!response.ok)throw new Error("Bitpin candles HTTP "+response.status);
   payload=await response.json();break;
  }catch(error){lastError=error;if(signal?.aborted)throw error;}
 }
 if(!payload)throw lastError instanceof Error?lastError:new Error("Bitpin candle feed unavailable");
 const rows=Array.isArray(payload)?payload:Array.isArray(payload.results)?payload.results:Array.isArray(payload.data)?payload.data:[];
 const mapped=rows.map((row:any)=>{
  const rawTime=Number(row?.ts??row?.time??row?.timestamp),time=rawTime>1e12?rawTime:rawTime*1000;
  const open=Number(row?.open),high=Number(row?.high),low=Number(row?.low),close=Number(row?.close),volume=Number(row?.volume);
  return [time,open,high,low,close,volume,0,close*volume,0,0,0];
 }).filter((row:number[])=>row.slice(0,6).every(Number.isFinite)&&row[0]>0&&row[4]>0&&(!endTime||row[0]<=endTime)).sort((a:number[],b:number[])=>a[0]-b[0]);
 if(mapped.length<20)throw new Error("Bitpin returned fewer than 20 valid candles");
 return mapped.slice(-count);
}

export type InstitutionalIndicator = {score:number|null;signal:"bullish"|"bearish"|"neutral"|"unavailable";value:string|null;detail:string;source:string;updatedAt:number|null};
export type MarketIndicatorsBundle = {etfFlow:InstitutionalIndicator;longTermHolders:InstitutionalIndicator;whales:InstitutionalIndicator;spotDemand:InstitutionalIndicator;smartAccumulation:InstitutionalIndicator;orderBookImbalance:InstitutionalIndicator;fundingRate:InstitutionalIndicator;openInterest:InstitutionalIndicator;longShortRatio:InstitutionalIndicator;derivativesPositioning:InstitutionalIndicator;fetchedAt:number};
/** Load source-backed ETF, LTH and spot-flow indicators directly from public providers on the handset. */
const unavailableIndicator=(detail:string,source="Handset direct feeds"):InstitutionalIndicator=>({score:null,signal:"unavailable",value:null,detail,source,updatedAt:null});
const scoreIndicator=(score:number,value:string,detail:string,source:string,updatedAt=Date.now()):InstitutionalIndicator=>{const bounded=Math.max(0,Math.min(100,score));return {score:bounded,signal:bounded>=58?"bullish":bounded<=42?"bearish":"neutral",value,detail,source,updatedAt};};
// v3.24.63: shared direct executed-trade signals are available with or without VPN.
type KcexTradeSignals={spotDemand:InstitutionalIndicator;smartAccumulation:InstitutionalIndicator;whales:InstitutionalIndicator};
async function fetchKcexTradeSignals(base:string,now:number,none:InstitutionalIndicator):Promise<KcexTradeSignals>{
 try{
  const payload=await getKcexSpot("/data/api/v1/getTrades?market="+encodeURIComponent(base.toLowerCase()+"_usdt"),6500);
  const rows=Array.isArray(payload)?payload:Array.isArray(payload?.datas)?payload.datas:Array.isArray(payload?.data?.records)?payload.data.records:Array.isArray(payload?.data?.trades)?payload.data.trades:Array.isArray(payload?.data)?payload.data:Array.isArray(payload?.results)?payload.results:[];
  const trades:{side:string;usd:number}[]=rows.flatMap((trade:any):{side:string;usd:number}[]=>{
   const side=String(Array.isArray(trade)?trade[3]:trade?.type??trade?.side??"").toLowerCase();
   const price=Number(Array.isArray(trade)?trade[1]:trade?.price),quantity=Number(Array.isArray(trade)?trade[2]:trade?.amount??trade?.quantity??trade?.size);
   const time=Number(Array.isArray(trade)?trade[0]:trade?.time??trade?.timestamp??trade?.ts);
   if(!(side==="bid"||side==="buy"||side==="ask"||side==="sell")||!Number.isFinite(price)||price<=0||!Number.isFinite(quantity)||quantity<=0)return [];
   if(Number.isFinite(time)&&time>0&&now-(time>1e12?time:time*1000)>15*60_000)return [];
   return [{side,usd:price*quantity}];
  });
  if(trades.length<3)return {spotDemand:none,smartAccumulation:none,whales:none};
  const buys=trades.filter(t=>t.side==="bid"||t.side==="buy"),sells=trades.filter(t=>t.side==="ask"||t.side==="sell"),buyUsd=buys.reduce((s,t)=>s+t.usd,0),sellUsd=sells.reduce((s,t)=>s+t.usd,0),total=buyUsd+sellUsd;
  if(total<=0)return {spotDemand:none,smartAccumulation:none,whales:none};
  const ratio=buyUsd/total,notionals=trades.map(t=>t.usd).sort((a,b)=>a-b),median=notionals[Math.floor(notionals.length/2)]||0,threshold=Math.max(1000,median*8),largeBuys=buys.filter(t=>t.usd>=threshold),largeSells=sells.filter(t=>t.usd>=threshold),largeBuyUsd=largeBuys.reduce((s,t)=>s+t.usd,0),largeSellUsd=largeSells.reduce((s,t)=>s+t.usd,0),largeTotal=largeBuyUsd+largeSellUsd;
  const spotDemand=scoreIndicator(50+(ratio-.5)*160,Math.round(ratio*100)+"% خرید · "+Math.round((1-ratio)*100)+"% فروش","نسبت ارزش معاملات واقعی اجراشده در نمونه تازه؛ نه سفارش‌های باز","KCEX public executed trades",now);
  const smartAccumulation=scoreIndicator(largeTotal>0?50+Math.max(-40,Math.min(40,(largeBuyUsd-largeSellUsd)/largeTotal*40)):50,(largeBuys.length+largeSells.length)+" معامله درشت · خرید "+largeBuys.length+" / فروش "+largeSells.length,"معاملات درشت بر اساس آستانه تطبیقی ۸ برابر میانه ارزش نمونه و حداقل ۱٬۰۰۰ دلار؛ نمونه محدود به معاملات عمومی اخیر","KCEX public executed trades",now);
  const whales=largeTotal>0?scoreIndicator(50+Math.max(-40,Math.min(40,(largeBuyUsd-largeSellUsd)/largeTotal*40)),"خرید "+largeBuyUsd.toLocaleString("en-US",{maximumFractionDigits:0})+" / فروش "+largeSellUsd.toLocaleString("en-US",{maximumFractionDigits:0}),"برآورد رفتار معاملات بزرگ از معاملات عمومی اجراشده؛ هویت یا کیف‌پول معامله‌گر شناسایی نمی‌شود","KCEX public executed trades",now):none;
  return {spotDemand,smartAccumulation,whales};
 }catch{return {spotDemand:none,smartAccumulation:none,whales:none};}
}


const macroIndicatorCache=new Map<string,{at:number;value:InstitutionalIndicator}>();
function cacheMacroIndicator(key:string,value:InstitutionalIndicator,ttl:number){macroIndicatorCache.set(key,{at:Date.now(),value});if(macroIndicatorCache.size>24){const oldest=macroIndicatorCache.keys().next().value;if(oldest)macroIndicatorCache.delete(oldest);}return value;}
async function fetchEtfFlowIndicator(base:string,now:number):Promise<InstitutionalIndicator>{
 const benchmark=base==="ETH"?"ETH":"BTC",key="etf:"+benchmark,cached=macroIndicatorCache.get(key),path=(await getNetworkMode())==="vpn"?"vpn":"direct";
 if(cached&&now-cached.at<15*60_000)return cached.value;
 const priority=["CoinBoss","Farside"] as const,ordered=rankProviders("onchain",path,priority);
 for(const provider of ordered){
  const started=Date.now();
  try{
   if(provider==="CoinBoss"){
    const payload=await get("https://www.coinboss.com/api/etf/flows?asset="+benchmark+"&days=90",4000),rows=Array.isArray(payload?.data)?payload.data.filter((row:any)=>Number.isFinite(Number(row?.flow))&&/^\d{4}-\d{2}-\d{2}$/.test(String(row?.date||""))):[];
    if(payload?.success!==true||rows.length<7)throw new Error("CoinBoss public ETF flow history unavailable");
    const weekly:number[]=[];for(let i=6;i<rows.length;i++)weekly.push(rows.slice(i-6,i+1).reduce((sum:number,row:any)=>sum+Number(row.flow),0));
    const sample=weekly.slice(-45),last=sample[sample.length-1],scale=Math.max(Math.sqrt(sample.reduce((sum,value)=>sum+value*value,0)/sample.length),1),z=Math.tanh(last/scale),latest=rows[rows.length-1],timestamp=Date.parse(String(latest.date)+"T00:00:00Z");
    if(!Number.isFinite(timestamp)||now-timestamp>14*86400_000)throw new Error("CoinBoss ETF data is stale");
    const freshness=Math.max(0,1-(now-timestamp)/(14*86400_000)),completeness=Math.min(1,rows.length/30);
    recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.65*freshness+.35*completeness,freshness,completeness});
    const detail=base===benchmark?"جریان خالص ETF اسپات در ۷ جلسه معاملاتی اخیر؛ میلیون دلار، داده عمومی CoinBoss با اتکا به گزارش روزانه صندوق‌ها.":"شاخص کلان ETF اسپات "+benchmark+" برای زمینه بازار؛ جریان ETF این دارایی به‌صورت مستقل گزارش نشده است.";
    return cacheMacroIndicator(key,scoreIndicator(50+35*z,(last>0?"+":"")+last.toFixed(1)+" میلیون دلار / ۷ جلسه · "+latest.date,detail,"CoinBoss public ETF flow API · "+benchmark,timestamp),15*60_000);
   }
   const pathName=benchmark==="ETH"?"ethereum-etf-flow-all-data/":"bitcoin-etf-flow-all-data/",html=await fetchPublicTextDirect("https://farside.co.uk/"+pathName,{},1800),latest=parseFarsideLatestFlow(html);
   if(!latest||now-latest.timestamp>14*86400_000)throw new Error("Farside ETF table has no recent numeric total");
   const freshness=Math.max(0,1-(now-latest.timestamp)/(14*86400_000));
   recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.9*freshness+.1,freshness,completeness:1});
   const score=50+Math.sign(latest.flow)*Math.min(45,Math.log10(Math.abs(latest.flow)+1)*15),date=new Date(latest.timestamp).toLocaleDateString("en-GB");
   const detail=base===benchmark?"جریان خالص روزانه ETFهای اسپات؛ میلیون دلار، منبع عمومی Farside.":"شاخص کلان ETF اسپات "+benchmark+"؛ جریان ETF این دارایی مستقل گزارش نشده است.";
   return cacheMacroIndicator(key,scoreIndicator(score,(latest.flow>0?"+":"")+latest.flow.toFixed(1)+" میلیون دلار · "+date,detail,"Farside Investors · "+benchmark+" spot ETFs",latest.timestamp),15*60_000);
  }catch{recordProviderFailure("onchain",path,provider);}
 }
 return cached&&now-cached.at<72*3600_000?cached.value:unavailableIndicator("داده روزانه ETF از منابع مستقیم عمومی در دسترس نیست.","CoinBoss / Farside Investors");
}
async function fetchExplore21BitcoinHolderIndicator(base:string,now:number):Promise<InstitutionalIndicator>{
 const csv=await fetchPublicTextDirect("https://charts.explore21.com/data/bitcoin-hodl-waves.csv",{},1800);
 const {latest,previous}=parseExplore21BitcoinHolderCsv(csv,now);
 const delta=latest.share-previous.share,score=50+Math.max(-40,Math.min(40,delta*12)),change=(delta>=0?"+":"")+delta.toFixed(3)+" واحد درصد",benchmarkNote=base==="BTC"?"":"؛ این شاخص فقط بیت‌کوین است و رفتار هولدرهای "+base+" را نشان نمی‌دهد";
 return scoreIndicator(score,latest.share.toFixed(2)+"% عرضه BTC در گروه‌های سنی ≥۶ ماه · "+change,"تقریب رفتار هولدرهای بلندمدت از جمع گروه‌های سنی ۶ ماه به بالا (حداقل ۱۸۰ روز) در HODL Waves؛ داده روزانه و مخصوص BTC است"+benchmarkNote+"؛ منبع Explore21 با مجوز CC BY 4.0: https://charts.explore21.com/bitcoin-hodl-waves", "Explore21 Bitcoin HODL Waves · CC BY 4.0",latest.timestamp);
}
function parseCoinGlassLongTermHolderSummary(raw:string,base:string,now:number):InstitutionalIndicator{
 const text=String(raw||"").replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi," ").replace(/<style\b[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&middot;|&#183;/gi," · ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim();
 const latest=text.match(/Latest[\s\S]{0,160}?([\d,.]+)\s*([MK])\s+(\d{4}-\d{2}-\d{2})[\s\S]{0,100}?([\d,.]+)[\s\S]{0,30}?BTC/i);
 const change=text.match(/30D change[\s\S]{0,100}?(-?[\d.]+)%[\s\S]{0,60}?Prev\.?\s*([\d,.]+)\s*M/i);
 if(!latest||!change)throw new Error("CoinGlass public LTH summary unavailable");
 const supply=Number(latest[4].replace(/,/g,"")),changePct=Number(change[1]),timestamp=Date.parse(latest[3]+"T00:00:00Z");
 if(!Number.isFinite(supply)||supply<=0||!Number.isFinite(changePct)||!Number.isFinite(timestamp)||now-timestamp>4*86400_000)throw new Error("CoinGlass LTH summary is stale or invalid");
 const previous=supply/(1+changePct/100),delta=supply-previous,benchmarkNote=base==="BTC"?"":"؛ این شاخص فقط بیت‌کوین است و رفتار هولدرهای "+base+" را نشان نمی‌دهد";
 return scoreIndicator(50+changePct*4,(delta>0?"+":"−")+Math.round(Math.abs(delta)).toLocaleString("en-US")+" BTC/۳۰روز","عرضه BTC جابه‌جانشده حداقل ۱۵۵ روز؛ تغییر ۳۰روزه "+changePct.toFixed(2)+"٪. شاخص رفتاری و با تأخیر است"+benchmarkNote,"CoinGlass public LTH · 155d+ via Jina Reader",timestamp);
}
async function fetchLongTermHolderIndicator(base:string,now:number):Promise<InstitutionalIndicator>{
 const requested=base==="BTC"||base==="ETH"?base.toLowerCase():"btc",key="lth:"+requested,cached=macroIndicatorCache.get(key),path=(await getNetworkMode())==="vpn"?"vpn":"direct";
 if(cached&&now-cached.at<6*3600_000)return cached.value;
 const priority=["CoinMetrics","Explore21","CoinGlass"] as const,ordered=rankProviders("onchain",path,priority);
 for(const provider of ordered){
  const started=Date.now();
  try{
   if(provider==="CoinMetrics"){
    const startTime=new Date(now-7*86400_000).toISOString().slice(0,10),endTime=new Date(now).toISOString().slice(0,10),params="assets="+encodeURIComponent(requested)+"&metrics=SplyAct180d%2CSplyCur&frequency=1d&start_time="+startTime+"&end_time="+endTime+"&page_size=10";
    let payload:any;try{payload=await get("https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?"+params,2500);}catch{payload=await get("https://api.coinmetrics.io/v4/timeseries/asset-metrics?"+params,2500);}
    const rows=(Array.isArray(payload?.data)?payload.data:[]).filter((row:any)=>Number(row?.SplyAct180d)>0&&Number(row?.SplyCur)>0&&Date.parse(String(row?.time))>0).sort((a:any,b:any)=>Date.parse(a.time)-Date.parse(b.time));
    if(rows.length<2)throw new Error("Coin Metrics returned insufficient daily supply history");
    const latest=rows[rows.length-1],previous=rows[rows.length-2],timestamp=Date.parse(latest.time),current=Number(latest.SplyCur)-Number(latest.SplyAct180d),prior=Number(previous.SplyCur)-Number(previous.SplyAct180d),supply=Number(latest.SplyCur);
    if(!Number.isFinite(current)||!Number.isFinite(prior)||current<0||prior<0||supply<=0||now-timestamp>4*86400_000)throw new Error("Coin Metrics long-term supply data is stale or invalid");
    const share=current/supply*100,delta=(current-prior)/supply*100,score=50+Math.max(-40,Math.min(40,delta*500)),change=(delta>=0?"+":"")+delta.toFixed(4)+" واحد درصد",benchmarkNote=base===requested.toUpperCase()?"":"؛ معیار کلان "+requested.toUpperCase()+" است و رفتار هولدرهای همین آلت‌کوین را نشان نمی‌دهد",freshness=Math.max(0,1-(now-timestamp)/(4*86400_000)),completeness=Math.min(1,rows.length/5);
    recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.6*freshness+.4*completeness,freshness,completeness});
    return cacheMacroIndicator(key,scoreIndicator(score,share.toFixed(2)+"% عرضه غیرفعال ≥۱۸۰ روز · "+change,"برآورد عرضه‌ای که در ۱۸۰ روز اخیر جابه‌جا نشده؛ تغییر روزانه سهم عرضه، داده روزانه و شاخص رفتاری شبکه"+benchmarkNote,"Coin Metrics Community API · "+requested.toUpperCase(),timestamp),6*3600_000);
   }
   if(provider==="Explore21"){
    const csv=await fetchPublicTextDirect("https://charts.explore21.com/data/bitcoin-hodl-waves.csv",{},2200),{latest,previous}=parseExplore21BitcoinHolderCsv(csv,now),delta=latest.share-previous.share,score=50+Math.max(-40,Math.min(40,delta*12)),change=(delta>=0?"+":"")+delta.toFixed(3)+" واحد درصد",benchmarkNote=base==="BTC"?"":"؛ این شاخص فقط بیت‌کوین است و رفتار هولدرهای "+base+" را نشان نمی‌دهد",freshness=Math.max(0,1-(now-latest.timestamp)/(4*86400_000));
    if(now-latest.timestamp>4*86400_000)throw new Error("Explore21 holder data is stale");
    recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.85*freshness+.15,freshness,completeness:1});
    return cacheMacroIndicator(key,scoreIndicator(score,latest.share.toFixed(2)+"% عرضه BTC در گروه‌های سنی ≥۶ ماه · "+change,"تقریب رفتار هولدرهای بلندمدت از جمع گروه‌های سنی ۶ ماه به بالا (حداقل ۱۸۰ روز) در HODL Waves؛ داده روزانه و مخصوص BTC است"+benchmarkNote+"؛ منبع Explore21 با مجوز CC BY 4.0: https://charts.explore21.com/bitcoin-hodl-waves","Explore21 Bitcoin HODL Waves · CC BY 4.0",latest.timestamp),6*3600_000);
   }
   const text=await fetchPublicTextDirect("https://r.jina.ai/http://www.coinglass.com/pro/onchain/bitcoin-long-term-holder-holdings",{},3500),parsed=parseCoinGlassLongTermHolderSummary(text,base,now),fallback={...parsed,updatedAt:Number(parsed.updatedAt)||now},freshness=Math.max(0,1-(now-fallback.updatedAt)/(4*86400_000));
   recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.8*freshness+.2,freshness,completeness:1});
   return cacheMacroIndicator(key,fallback,6*3600_000);
  }catch{recordProviderFailure("onchain",path,provider);}
 }
 return cached&&now-cached.at<72*3600_000?cached.value:unavailableIndicator("تاریخچه معتبر هولدرهای بلندمدت از منابع عمومی در دسترس نیست؛ مقدار تخمینی ساخته نمی‌شود.","Coin Metrics / Explore21 / CoinGlass");
}
const directOpenInterestHistory=new Map<string,Array<{at:number;value:number}>>();
const xoomarDerivativeCache=new Map<string,{at:number;value:any}>();
async function fetchDirectDerivatives(base:string,now:number,none:InstitutionalIndicator):Promise<Pick<MarketIndicatorsBundle,"fundingRate"|"openInterest"|"longShortRatio"|"derivativesPositioning">>{
 const pair=base+"USDT",mexcPair=base+"_USDT",path=(await getNetworkMode())==="vpn"?"vpn":"direct";
 type ProviderData={funding:any;oiRows:Array<{value:number;at:number}>;oiValue:number;ls:number};
 const fetchProvider=async(provider:"Binance"|"Bybit"|"MEXC"|"OKX"|"XOOMAR"):Promise<ProviderData>=>{
  const started=Date.now();let funding:any=null,oiRows:Array<{value:number;at:number}>=[],oiValue=NaN,ls=NaN;
  try{
   if(provider==="Binance"){
    const [f,oi,ratio]=await Promise.allSettled([
     get("https://fapi.binance.com/fapi/v1/fundingRate?symbol="+encodeURIComponent(pair)+"&limit=1",7000),
     get("https://fapi.binance.com/fapi/v1/openInterest?symbol="+encodeURIComponent(pair),7000),
     get("https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol="+encodeURIComponent(pair)+"&period=1h&limit=1",7000)
    ]);
    if(f.status==="fulfilled"&&Array.isArray(f.value)&&f.value.length)funding=f.value[0];
    if(oi.status==="fulfilled"&&Number(oi.value?.openInterest)>0)oiValue=Number(oi.value.openInterest);
    if(ratio.status==="fulfilled"&&Array.isArray(ratio.value)&&ratio.value.length)ls=Number(ratio.value[0]?.longShortRatio);
   }else if(provider==="Bybit"){
    const bybitGet=async(endpoint:string)=>{try{return await get("https://api.bybit.com"+endpoint,7000);}catch{return get("https://api.bybit.eu"+endpoint,7000);}};
    const [f,oi,ratio]=await Promise.allSettled([
     bybitGet("/v5/market/funding/history?category=linear&symbol="+encodeURIComponent(pair)+"&limit=1"),
     bybitGet("/v5/market/open-interest?category=linear&symbol="+encodeURIComponent(pair)+"&intervalTime=1h&limit=24"),
     bybitGet("/v5/market/account-ratio?category=linear&symbol="+encodeURIComponent(pair)+"&period=1h&limit=1")
    ]);
    if(f.status==="fulfilled"&&f.value?.retCode===0)funding=f.value.result?.list?.[0]||null;
    if(oi.status==="fulfilled"&&oi.value?.retCode===0&&Array.isArray(oi.value.result?.list))oiRows=oi.value.result.list.map((row:any)=>({value:Number(row?.openInterest),at:Number(row?.timestamp)})).filter((row:{value:number;at:number})=>row.value>0&&row.at>0&&now-row.at<48*3600_000).sort((a:{value:number;at:number},b:{value:number;at:number})=>a.at-b.at);
    if(ratio.status==="fulfilled"&&ratio.value?.retCode===0){const row=ratio.value.result?.list?.[0];ls=Number(row?.sellRatio)>0?Number(row.buyRatio)/Number(row.sellRatio):NaN;}
   }else if(provider==="MEXC"){
    const result=await get("https://contract.mexc.com/api/v1/contract/ticker?symbol="+encodeURIComponent(mexcPair),7000),data=result?.data&&typeof result.data==="object"&&!Array.isArray(result.data)?result.data:null;
    const timestamp=Number(data?.timestamp),fresh=Number(result?.code)===0&&timestamp>0&&now-timestamp<5*60_000&&timestamp<=now+30_000;
    if(fresh){funding=Number.isFinite(Number(data.fundingRate))?{fundingRate:data.fundingRate,timestamp}:null;oiValue=Number(data.holdVol);}
   }else if(provider==="XOOMAR"){
    let payload=xoomarDerivativeCache.get(base);
    if(!payload||now-payload.at>60_000){
     const response=await get("https://xoomar.com/api/markets/funding-rates/"+encodeURIComponent(base.toLowerCase()),6500);
     const updatedAt=Date.parse(String(response?.updatedAt||""));
     if(!response?.data||!Number.isFinite(updatedAt)||now-updatedAt>5*60_000||updatedAt>now+30000)throw Error("XOOMAR derivatives data stale or invalid");
     payload={at:now,value:response};xoomarDerivativeCache.set(base,payload);
     if(xoomarDerivativeCache.size>100){const oldest=xoomarDerivativeCache.keys().next().value;if(oldest)xoomarDerivativeCache.delete(oldest);}
    }
    const rows=Array.isArray(payload.value?.data?.current)?payload.value.data.current.filter((row:any)=>String(row?.baseAsset||"").toUpperCase()===base):[];
    const median=(values:number[])=>{const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);return sorted.length?sorted[Math.floor(sorted.length/2)]:NaN;};
    const funding8h=median(rows.map((row:any)=>Number(row?.fundingRate8h))),ratio=median(rows.map((row:any)=>Number(row?.longShortRatio)));
    if(Number.isFinite(funding8h))funding={fundingRate:funding8h,timestamp:Date.parse(String(payload.value.updatedAt))};
    ls=ratio;
   }else{
    const [f,oi,ratio]=await Promise.allSettled([
     get("https://www.okx.com/api/v5/public/funding-rate-history?instId="+encodeURIComponent(base+"-USDT-SWAP")+"&limit=1",7000),
     get("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId="+encodeURIComponent(base+"-USDT-SWAP")+"&period=1H&limit=24",7000),
     get("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy="+encodeURIComponent(base)+"&period=1H",7000)
    ]);
    if(f.status==="fulfilled"&&f.value?.code==="0")funding=f.value.data?.[0]||null;
    if(oi.status==="fulfilled"&&oi.value?.code==="0"&&Array.isArray(oi.value.data))oiRows=oi.value.data.map((row:any)=>({value:Number(row?.[1]??row?.oi??row?.oiContracts),at:Number(row?.[0]??row?.ts)})).filter((row:{value:number;at:number})=>row.value>0&&row.at>0&&now-(row.at>1e12?row.at:row.at*1000)<48*3600_000).sort((a:{value:number;at:number},b:{value:number;at:number})=>a.at-b.at);
    if(ratio.status==="fulfilled"&&ratio.value?.code==="0"&&Array.isArray(ratio.value.data))ls=Number(ratio.value.data[0]?.[1]);
   }
   const fundingValid=Number.isFinite(Number(funding?.fundingRate)),oiValid=oiValue>0||oiRows.length>0,lsValid=Number.isFinite(ls)&&ls>0,validCount=[fundingValid,oiValid,lsValid].filter(Boolean).length;
   if(!validCount)throw Error(provider+" derivatives returned no valid metric");
   const completeness=validCount/3,freshness=0.85,quality=0.55*completeness+0.45*freshness;
   recordProviderSuccess("derivatives",path,provider,Date.now()-started,{quality,freshness,completeness});
   return {funding,oiRows,oiValue,ls};
  }catch(error){recordProviderFailure("derivatives",path,provider);throw error;}
 };
 const priority=["Binance","Bybit","MEXC","OKX","XOOMAR"] as const,ranked=rankProviders("derivatives",path,priority);
 const byProvider=new Map<string,ProviderData>();
 const collect=async(providers:readonly ("Binance"|"Bybit"|"MEXC"|"OKX"|"XOOMAR")[])=>{
  const settled=await Promise.allSettled(providers.map(provider=>fetchProvider(provider)));
  settled.forEach((result,index)=>{if(result.status==="fulfilled")byProvider.set(providers[index],result.value);});
 };
 // Start with the two best locally ranked sources. Probe another only when a metric is still missing.
 await collect(ranked.slice(0,2));
 const hasMetric=(field:"funding"|"oi"|"ls")=>ranked.some(name=>{const data=byProvider.get(name);return Boolean(data&&(field==="funding"?Number.isFinite(Number(data.funding?.fundingRate)):field==="oi"?data.oiValue>0||data.oiRows.length>0:Number.isFinite(data.ls)&&data.ls>0));});
 for(const provider of ranked.slice(2)){if(hasMetric("funding")&&hasMetric("oi")&&hasMetric("ls"))break;try{byProvider.set(provider,await fetchProvider(provider));}catch{}}

 const fundingSource=ranked.find(name=>{const data=byProvider.get(name);return data&&Number.isFinite(Number(data.funding?.fundingRate));});
 const fundingData=fundingSource?byProvider.get(fundingSource)?.funding:null,funding=Number(fundingData?.fundingRate);
 const fundingRate=Number.isFinite(funding)?scoreIndicator(50-Math.max(-40,Math.min(40,funding*100000)),(funding*100).toFixed(4)+"%",fundingSource==="XOOMAR"?"نرخ funding معادل ۸ساعته؛ میانه چند صرافی از داده عمومی XOOMAR. اعتبارسنجی تازگی با زمان به‌روزرسانی منبع انجام شده؛ Data: XOOMAR (xoomar.com).":"نرخ تأمین مالی قرارداد دائمی؛ مثبت شدید می‌تواند نشانه ازدحام لانگ باشد",fundingSource+" Futures",now):none;
 const oiSource=ranked.find(name=>{const data=byProvider.get(name);return data&&(data.oiValue>0||data.oiRows.length>0);});
 const oiData=oiSource?byProvider.get(oiSource):undefined,oiRows=oiData?.oiRows||[],latestOi=oiRows[oiRows.length-1],oi=oiData&&oiData.oiValue>0?oiData.oiValue:latestOi?.value??NaN;
 let oiTrend:number|null=null,oiIntervalMs=0;
 if(oiRows.length>=2){const first=oiRows[0],last=latestOi;if(first.value>0&&last.at>first.at){oiTrend=(last.value-first.value)/first.value*100;oiIntervalMs=last.at-first.at;}}
 if(oiTrend===null&&Number.isFinite(oi)&&oi>0){const history=(directOpenInterestHistory.get(base)||[]).filter(point=>now-point.at<=24*3600_000),previous=history[history.length-1];if(previous&&previous.value>0){oiTrend=(oi-previous.value)/previous.value*100;oiIntervalMs=now-previous.at;}history.push({at:now,value:oi});while(history.length>24)history.shift();directOpenInterestHistory.set(base,history);}
 const oiTrendText=oiTrend===null?"؛ روند پس از نمونه بعدی محاسبه می‌شود":" · "+(oiTrend>=0?"+":"")+oiTrend.toFixed(2)+"٪ نسبت به "+Math.max(1,Math.round(oiIntervalMs/60000))+" دقیقه قبل";
 const oiScore=oiTrend===null?50:50+Math.max(-40,Math.min(40,oiTrend*3));
 const openInterest=Number.isFinite(oi)&&oi>0?scoreIndicator(oiScore,oi.toLocaleString("en-US",{maximumFractionDigits:2})+" قرارداد"+oiTrendText,"مقدار و تغییر Open Interest؛ واحد قرارداد صرافی است و به‌تنهایی ارزش دلاری محسوب نمی‌شود",oiSource+" Derivatives",now):none;
 const lsSource=ranked.find(name=>{const data=byProvider.get(name);return data&&Number.isFinite(data.ls)&&data.ls>0;});
 const longShort=lsSource?Number(byProvider.get(lsSource)?.ls):NaN;
 const longShortRatio=Number.isFinite(longShort)&&longShort>0?scoreIndicator(50+Math.max(-40,Math.min(40,(longShort-1)*35)),longShort.toFixed(3),"نسبت حساب‌های لانگ به شورت در بازار مشتقه",lsSource+" Derivatives",now):none;
 const derivativeScores=[fundingRate.score,longShortRatio.score].filter((x):x is number=>x!==null),derivativesPositioning=derivativeScores.length?scoreIndicator(derivativeScores.reduce((a,b)=>a+b,0)/derivativeScores.length,"Funding + Long/Short","ترکیب نرخ تأمین مالی و نسبت حساب‌های لانگ/شورت","Adaptive public derivatives providers",now):none;
 return {fundingRate,openInterest,longShortRatio,derivativesPositioning};
}

/** Fetch market indicators from public APIs directly on the handset; never proxy market data through Worker. */
async function fetchMarketIndicatorsUncached(rawSymbol:string,interval:string,asset:{kind?:"cex"|"dex";chain?:string;address?:string;name?:string}={}):Promise<MarketIndicatorsBundle>{
 const symbol=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,""),base=symbol.replace(/(USDT|USDC|USD)$/,"");
 if(!base)throw new Error("Invalid market symbol");
 const now=Date.now(),none=unavailableIndicator("این شاخص از مسیر عمومی مستقیم گوشی قابل دریافت نیست."),networkMode=await getNetworkMode(),macroPromise=Promise.all([fetchEtfFlowIndicator(base,now),fetchLongTermHolderIndicator(base,now)]),macroFields=async()=>{
  const [directEtf,directLth]=await macroPromise;
  // Market/on-chain indicators remain handset-direct; unavailable public coverage is reported honestly instead of proxying through Worker.
  return {etfFlow:directEtf,longTermHolders:directLth};
 };
 const derivativesPromise=asset.kind==="dex"?Promise.resolve({fundingRate:none,openInterest:none,longShortRatio:none,derivativesPositioning:none}):fetchDirectDerivatives(base,now,none),emptyKcexSignals:KcexTradeSignals={spotDemand:none,smartAccumulation:none,whales:none},loadKcexSignals=()=>asset.kind==="dex"?Promise.resolve(emptyKcexSignals):fetchKcexTradeSignals(base,now,none);
 if(networkMode==="fallback"){
  const market=base+"_USDT",freshCutoff=now-15*60_000;
  type LocalTrade={price:number;quantity:number;side:"buy"|"sell";time:number};
  const jobs:Record<string,()=>Promise<{source:string;trades:LocalTrade[];book?:any}>>={
   Nobitex:async()=>{const [payload,book]=await Promise.all([get("https://apiv2.nobitex.ir/v2/trades/"+encodeURIComponent(base+"USDT"),3500),get("https://apiv2.nobitex.ir/v3/orderbook/"+encodeURIComponent(base+"USDT"),1800).catch(()=>null)]);const rows=Array.isArray(payload?.trades)?payload.trades:[];return {source:"Nobitex",book,trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.volume),side:String(t.type).toLowerCase() as "buy"|"sell",time:parseSourceTime(t.time)||0})).filter((t:LocalTrade)=>Number.isFinite(t.price)&&t.price>0&&Number.isFinite(t.quantity)&&t.quantity>0&&["buy","sell"].includes(t.side)&&t.time>=freshCutoff&&t.time<=now)};},
   Wallex:async()=>{const payload=await get("https://api.wallex.ir/v1/trades?symbol="+encodeURIComponent(market),3500),rows=Array.isArray(payload?.result?.latestTrades)?payload.result.latestTrades:[];return {source:"Wallex",trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.quantity),side:t.isBuyOrder===true?"buy":t.isBuyOrder===false?"sell":"" as "buy"|"sell",time:parseSourceTime(t.timestamp)||0})).filter((t:LocalTrade)=>Number.isFinite(t.price)&&t.price>0&&Number.isFinite(t.quantity)&&t.quantity>0&&["buy","sell"].includes(t.side)&&Number.isFinite(t.time)&&t.time>=freshCutoff&&t.time<=now)};},
   Bitpin:async()=>{const [tradePayload,book]=await Promise.all([get("https://api.bitpin.org/api/v1/mth/matches/"+encodeURIComponent(market)+"/",3500),get("https://api.bitpin.org/api/v1/mth/orderbook/"+encodeURIComponent(market)+"/",1800).catch(()=>null)]);const rows=Array.isArray(tradePayload)?tradePayload:Array.isArray(tradePayload?.results)?tradePayload.results:Array.isArray(tradePayload?.data)?tradePayload.data:[];return {source:"Bitpin",book,trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.base_amount??t.amount),side:["buy","bid"].includes(String(t.side||"").toLowerCase())?"buy":["sell","ask"].includes(String(t.side||"").toLowerCase())?"sell":"" as "buy"|"sell",time:parseSourceTime(t.created_at??t.time)||0})).filter((t:LocalTrade)=>Number.isFinite(t.price)&&t.price>0&&Number.isFinite(t.quantity)&&t.quantity>0&&["buy","sell"].includes(t.side)&&Number.isFinite(t.time)&&t.time>=freshCutoff&&t.time<=now)};}
  };
  const priority=["Nobitex","Wallex","Bitpin"] as const,ranked=rankProviders("trades","direct",priority);
  const probe=async(names:readonly string[])=>Promise.allSettled(names.map(async name=>{const started=Date.now();try{const candidate=await jobs[name](),latest=candidate.trades.reduce((value,trade)=>Math.max(value,trade.time),0),freshness=latest?Math.max(0,1-(Date.now()-latest)/900_000):0,completeness=Math.min(1,candidate.trades.length/30);if(candidate.trades.length>=3)recordProviderSuccess("trades","direct",name,Date.now()-started,{quality:.6*freshness+.4*completeness,freshness,completeness});else if(!Array.isArray(candidate.book?.bids))throw Error(name+" has no usable recent trade sample");else recordProviderFailure("trades","direct",name);return candidate;}catch(error){recordProviderFailure("trades","direct",name);throw error;}}));
  let selected:{source:string;trades:LocalTrade[];book?:any}|null=null,bookOnly:{source:string;trades:LocalTrade[];book?:any}|null=null;
  const consume=(results:PromiseSettledResult<{source:string;trades:LocalTrade[];book?:any}>[])=>{for(const result of results){if(result.status!=="fulfilled")continue;const candidate=result.value;if(candidate.trades.length>=3){selected=candidate;break;}if(!bookOnly&&Array.isArray(candidate.book?.bids)&&Array.isArray(candidate.book?.asks))bookOnly=candidate;}};
  consume(await probe(ranked.slice(0,2)));
  if(!selected&&ranked.length>2)consume(await probe(ranked.slice(2)));
  selected=selected||bookOnly;
  const selectedCandidate=selected as {source:string;trades:LocalTrade[];book?:any}|null;
  if(selectedCandidate){
   const trades=selectedCandidate.trades,notionals=trades.map(t=>t.price*t.quantity).filter(n=>Number.isFinite(n)&&n>0),buyUsd=trades.filter(t=>t.side==="buy").reduce((sum,t)=>sum+t.price*t.quantity,0),sellUsd=trades.filter(t=>t.side==="sell").reduce((sum,t)=>sum+t.price*t.quantity,0),total=buyUsd+sellUsd,buyRatio=total>0?buyUsd/total:null;
   const sumBook=(levels:any[])=>levels.reduce((sum:number,row:any)=>{const price=Number(Array.isArray(row)?row[0]:row?.price),qty=Number(Array.isArray(row)?row[1]:row?.amount);return sum+(price>0&&qty>0?price*qty:0);},0);
   const bidUsd=sumBook(selectedCandidate.book?.bids||[]),askUsd=sumBook(selectedCandidate.book?.asks||[]),bookTotal=bidUsd+askUsd,bookRatio=bookTotal>0?bidUsd/bookTotal:null;
   const median=notionals.length?notionals.slice().sort((a,b)=>a-b)[Math.floor(notionals.length/2)]:0,threshold=Math.max(["BTC","ETH","BNB","SOL"].includes(base)?25000:1000,median*8);
   const largeBuys=trades.filter(t=>t.side==="buy"&&t.price*t.quantity>=threshold).length,largeSells=trades.filter(t=>t.side==="sell"&&t.price*t.quantity>=threshold).length;
   const spotDemand=buyRatio===null?none:scoreIndicator(50+(buyRatio-.5)*160,Math.round(buyRatio*100)+"% خرید در معاملات","نسبت ارزش خرید به فروش در معاملات عمومی اجراشده "+selectedCandidate.source,selectedCandidate.source+" public trades",now);
   const smartAccumulation=largeBuys+largeSells?scoreIndicator(50+Math.max(-35,Math.min(35,(largeBuys-largeSells)*12)),largeBuys+" خرید بزرگ / "+largeSells+" فروش بزرگ","برآورد معاملات بزرگ از نمونه تازه معاملات اجراشده "+selectedCandidate.source,selectedCandidate.source+" public trades",now):none;
   const orderBookImbalance=bookRatio===null?none:scoreIndicator(50+(bookRatio-.5)*180,Math.round(bookRatio*100)+"% عمق خرید","نسبت ارزش سفارش‌های خرید به مجموع عمق خرید و فروش",selectedCandidate.source+" public order book",now);
   const whales=smartAccumulation.score===null?none:scoreIndicator(smartAccumulation.score,largeBuys+largeSells+" معامله درشت · "+selectedCandidate.source,"نمونه عمومی معاملات اجراشده؛ این داده هویت اشخاص یا کیف‌پول‌ها را مشخص نمی‌کند.",selectedCandidate.source+" public trades",now);
   if(total>0||bookTotal>0)return {...(await macroFields()),whales,spotDemand,smartAccumulation,orderBookImbalance,...(await derivativesPromise!),fetchedAt:now};
  }
  const kcexSignals=await loadKcexSignals();
  if(kcexSignals.spotDemand.score!==null||kcexSignals.smartAccumulation.score!==null||kcexSignals.whales.score!==null)return {...(await macroFields()),...kcexSignals,orderBookImbalance:none,...(await derivativesPromise!),fetchedAt:now};
 }
 if(asset.kind==="dex"&&asset.chain&&asset.address){
  const chain=String(asset.chain).toLowerCase(),address=asset.address;
  const [ds,gt]=await Promise.allSettled([
   get("https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(chain)+"/"+encodeURIComponent(address),10000),
   get("https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(chain)+"/tokens/"+encodeURIComponent(address),10000)
  ]);
  const rows=ds.status==="fulfilled"&&Array.isArray(ds.value)?ds.value:[],directOk=rows.length>0||gt.status==="fulfilled"&&Boolean(gt.value?.data?.attributes?.address);
  if(directOk){
   const matching=rows.filter((row:any)=>String(row?.baseToken?.address||"").toLowerCase()===address.toLowerCase()||String(row?.quoteToken?.address||"").toLowerCase()===address.toLowerCase()).sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0));
   const best=matching[0],tx=best?.txns?.h24,buy=Number(tx?.buys)||0,sell=Number(tx?.sells)||0,total=buy+sell,ratio=total?buy/total:0.5;
   const spot=total?scoreIndicator(50+(ratio-.5)*100,Math.round(ratio*100)+"% خرید در معاملات ۲۴ساعته","نسبت تعداد خرید به فروش در معاملات ثبت‌شده DEX","DexScreener",now):none;
   return {...(await macroFields()),whales:none,spotDemand:spot,smartAccumulation:none,orderBookImbalance:none,fundingRate:none,openInterest:none,longShortRatio:none,derivativesPositioning:none,fetchedAt:now};
  }
 }
 const pair=base+"USDT";
 const jobs=await Promise.allSettled([
  getBinanceSpot("/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval=1h&limit=24",10000),
  getBinanceSpot("/api/v3/depth?symbol="+encodeURIComponent(pair)+"&limit=100",10000)
 ]);
 const kline=jobs[0].status==="fulfilled"?jobs[0].value:null,depth=jobs[1].status==="fulfilled"?jobs[1].value:null;
 const hasDirectSpot=Array.isArray(kline)&&kline.length>0||Array.isArray(depth?.bids)&&Array.isArray(depth?.asks),kcexSignals=hasDirectSpot?emptyKcexSignals:await loadKcexSignals();
 const directDerivatives=await derivativesPromise;
 if(!hasDirectSpot&&kcexSignals.spotDemand.score===null)return {...(await macroFields()),whales:none,spotDemand:none,smartAccumulation:none,orderBookImbalance:none,...directDerivatives,fetchedAt:now};
 let buyQuote=0,totalQuote=0;
 if(Array.isArray(kline))for(const row of kline){const q=Number(row?.[7]),t=Number(row?.[10]);if(Number.isFinite(q)&&q>0){totalQuote+=q;if(Number.isFinite(t)&&t>=0)buyQuote+=t;}}
 const buyRatio=totalQuote>0?buyQuote/totalQuote:null;
 const spotDemand=buyRatio===null?none:scoreIndicator(50+(buyRatio-.5)*160,Math.round(buyRatio*100)+"% خرید تهاجمی","سهم حجم خرید تهاجمی از حجم معاملات اسپات ۲۴ ساعت اخیر","Binance Spot",now);
 let bidUsd=0,askUsd=0;
 if(Array.isArray(depth?.bids)&&Array.isArray(depth?.asks)){
  for(const row of depth.bids){const p=Number(row?.[0]),q=Number(row?.[1]);if(p>0&&q>0)bidUsd+=p*q;}
  for(const row of depth.asks){const p=Number(row?.[0]),q=Number(row?.[1]);if(p>0&&q>0)askUsd+=p*q;}
 }
 const bookTotal=bidUsd+askUsd,bookRatio=bookTotal>0?bidUsd/bookTotal:null;
 const orderBook=bookRatio===null?none:scoreIndicator(50+(bookRatio-.5)*180,Math.round(bookRatio*100)+"% عمق سمت خرید","نسبت ارزش دلاری سفارش‌های خرید به مجموع عمق خرید و فروش","Binance Spot Order Book",now);
 return {...(await macroFields()),whales:kcexSignals.whales.score!==null?kcexSignals.whales:none,spotDemand:kcexSignals.spotDemand.score!==null?kcexSignals.spotDemand:spotDemand,smartAccumulation:kcexSignals.smartAccumulation,orderBookImbalance:orderBook,...directDerivatives,fetchedAt:now};
}
/**
 * Short handset-local result cache and single-flight deduplication for expensive
 * institutional indicator fan-out. It reduces duplicate provider calls across
 * panels while allowing a fresh refresh every 45 seconds; failures are never cached.
 */
const marketIndicatorCache=new Map<string,{at:number;value:MarketIndicatorsBundle}>();
const marketIndicatorInflight=new Map<string,Promise<MarketIndicatorsBundle>>();
export async function fetchMarketIndicators(rawSymbol:string,interval:string,asset:{kind?:"cex"|"dex";chain?:string;address?:string;name?:string}={}):Promise<MarketIndicatorsBundle>{
 const symbol=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(USDT|USDC|USD)$/,""),mode=await getNetworkMode();
 if(!symbol)throw new Error("Invalid market symbol");
 const key=[mode,symbol,interval,asset.kind||"cex",String(asset.chain||"").toLowerCase(),String(asset.address||"").toLowerCase()].join("|");
 const now=Date.now(),cached=marketIndicatorCache.get(key);
 if(cached&&now-cached.at<45_000)return cached.value;
 const pending=marketIndicatorInflight.get(key);if(pending)return pending;
 const request=fetchMarketIndicatorsUncached(rawSymbol,interval,asset);
 marketIndicatorInflight.set(key,request);
 try{
  const value=await request;marketIndicatorCache.set(key,{at:Date.now(),value});
  if(marketIndicatorCache.size>60){const oldest=[...marketIndicatorCache.entries()].sort((a,b)=>a[1].at-b[1].at)[0];if(oldest)marketIndicatorCache.delete(oldest[0]);}
  return value;
 }finally{if(marketIndicatorInflight.get(key)===request)marketIndicatorInflight.delete(key);}
}
export type ExchangeTicker={price:number;change:number;high:number;low:number;volume:number;sourceTime:number|null};
/** Live Coinbase spot ticker plus rolling 24h stats for a selected Coinbase product. */
export async function fetchCoinbaseTicker(rawPair:string):Promise<ExchangeTicker|null>{
 const pair=rawPair.toUpperCase().replace(/[^A-Z0-9_-]/g,"");
 if(!/^[A-Z0-9]{2,15}-(USD|USDT|USDC)$/.test(pair))return null;
 try{
  const [ticker,stats]=await Promise.all([
   get("https://api.exchange.coinbase.com/products/"+encodeURIComponent(pair)+"/ticker",5500),
   get("https://api.exchange.coinbase.com/products/"+encodeURIComponent(pair)+"/stats",5500).catch(()=>null)
  ]);
  const price=safeNum(ticker?.price);if(!price)return null;
  const open=safeNum(stats?.open),change=open?(price-open)/open*100:0;
  return {price,change:Number.isFinite(change)?change:0,high:safeNum(stats?.high)||price,low:safeNum(stats?.low)||price,volume:safeNum(stats?.volume)||0,sourceTime:Date.parse(ticker?.time)||null};
 }catch{return null;}
}
/** Fetch a ticker from the exact CEX selected by the user. */
export async function fetchCexTicker(exchange:"KCEX"|"Binance"|"KuCoin"|"Bybit"|"Coinbase"|"Gate.io"|"OKX"|"Bitget"|"MEXC",rawPair:string,assetName=""):Promise<ExchangeTicker|null>{
 const pair=rawPair.toUpperCase().replace(/[^A-Z0-9_-]/g,"");
 try{
  if(exchange==="Coinbase"){const result=await fetchCoinbaseTicker(pair);if(result)return result;}
  if(exchange==="Binance"){
   const j=await getBinanceSpot("/api/v3/ticker/24hr?symbol="+encodeURIComponent(pair.replace(/-/g,"")),12000);
   const price=safeNum(j.lastPrice);if(price)return {price,change:Number(j.priceChangePercent)||0,high:safeNum(j.highPrice)||price,low:safeNum(j.lowPrice)||price,volume:Number(j.quoteVolume)||0,sourceTime:Number(j.closeTime)||null};
  }else if(exchange==="Bybit"){
   const j=await get("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+encodeURIComponent(pair.replace(/-/g,"")),12000),x=j.result?.list?.[0],price=safeNum(x?.lastPrice);
   if(price)return {price,change:Number(x.price24hPcnt)*100||0,high:safeNum(x.highPrice24h)||price,low:safeNum(x.lowPrice24h)||price,volume:Number(x.turnover24h)||0,sourceTime:Number(j.time)||null};
  }else if(exchange==="KuCoin"){
   const kucoinPair=pair.includes("-")?pair:pair.replace(/(USDT|USDC|USD)$/,"-$1");
   const j=await get("https://api.kucoin.com/api/v1/market/stats?symbol="+encodeURIComponent(kucoinPair),12000),x=j.data,price=safeNum(x?.last);
   if(price)return {price,change:Number(x.changeRate)*100||0,high:safeNum(x.high)||price,low:safeNum(x.low)||price,volume:Number(x.volValue)||0,sourceTime:Number(x.time)||null};
  }else if(exchange==="Gate.io"){
   const gatePair=pair.includes("_")?pair:pair.replace(/(USDT|USDC|USD)$/,"_$1");
   const rows=await get("https://api.gateio.ws/api/v4/spot/tickers?currency_pair="+encodeURIComponent(gatePair),12000),x=Array.isArray(rows)?rows[0]:null,price=safeNum(x?.last);
   if(price)return {price,change:Number(x.change_percentage)||0,high:safeNum(x.high_24h)||price,low:safeNum(x.low_24h)||price,volume:Number(x.quote_volume)||0,sourceTime:Number(x.timestamp)*1000||null};
  }else if(exchange==="OKX"){
   const instId=pair.replace(/_/g,"-"),j=await get("https://www.okx.com/api/v5/market/ticker?instId="+encodeURIComponent(instId),12000),x=j.data?.[0],price=safeNum(x?.last),open=safeNum(x?.open24h);
   if(price)return {price,change:open?(price/open-1)*100:0,high:safeNum(x?.high24h)||price,low:safeNum(x?.low24h)||price,volume:Number(x?.volCcy24h)||0,sourceTime:Number(x?.ts)||null};
  }else if(exchange==="Bitget"){
   const j=await get("https://api.bitget.com/api/v2/spot/market/tickers?symbol="+encodeURIComponent(pair.replace(/[-_]/g,"")),12000),x=j.data?.[0],price=safeNum(x?.lastPr),open=safeNum(x?.open24h);
   if(price)return {price,change:open?(price/open-1)*100:0,high:safeNum(x?.high24h)||price,low:safeNum(x?.low24h)||price,volume:Number(x?.usdtVolume)||0,sourceTime:Date.now()};
  }else if(exchange==="KCEX"){
   const market=pair.replace(/[-_]/g,"").replace(/(USDT|USDC|USD)$/,"_$1").toLowerCase(),payload=await getKcexSpot("/data/api/v1/getTicker?market="+encodeURIComponent(market),4500),x=payload?.data??payload??{},price=safeNum(x?.price??x?.close??x?.last??x?.lastPrice),open=safeNum(x?.open??x?.openPrice),baseVolume=Number(x?.coinVol??x?.volume??x?.vol)||0,quoteVolume=Number(x?.moneyVol??x?.quoteVolume)||0;
   if(price)return {price,change:Number(x?.rate??x?.changePercent??x?.changeRate??x?.change)||(open?(price/open-1)*100:0),high:safeNum(x?.high||x?.high24h)||price,low:safeNum(x?.low||x?.low24h)||price,volume:quoteVolume>0?quoteVolume:baseVolume*price,sourceTime:parseSourceTime(x?.timestamp??x?.time)??Date.now()};
  }else if(exchange==="MEXC"){
   const j=await get("https://api.mexc.com/api/v3/ticker/24hr?symbol="+encodeURIComponent(pair.replace(/[-_]/g,"")),12000),price=safeNum(j?.lastPrice);
   if(price)return {price,change:Number(j.priceChangePercent)||0,high:safeNum(j.highPrice)||price,low:safeNum(j.lowPrice)||price,volume:Number(j.quoteVolume)||0,sourceTime:Number(j.closeTime)||null};
  }
 }catch{}
 return null;
}
export type CexListing={exchange:"KCEX"|"Binance"|"KuCoin"|"Bybit"|"Coinbase"|"Gate.io"|"OKX"|"Bitget"|"MEXC";symbol:string;pair:string;};
const cexListingCache=new Map<string,{at:number;rows:CexListing[]}>();
const cexListingCoverageCache=new Map<string,number>();
let kucoinSymbolsCache:{at:number;rows:any[]}|null=null;
async function getKucoinSymbols():Promise<any[]>{
 if(kucoinSymbolsCache&&Date.now()-kucoinSymbolsCache.at<10*60_000)return kucoinSymbolsCache.rows;
 const data=await get("https://api.kucoin.com/api/v2/symbols",12000);
 if(!Array.isArray(data.data))throw Error("KuCoin symbols unavailable");
 kucoinSymbolsCache={at:Date.now(),rows:data.data};return data.data;
}
export async function findCexListings(rawSymbol:string):Promise<CexListing[]>{
 const base=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,"");if(!base||base.length<2||base.length>15)return [];
 const cached=cexListingCache.get(base);if(cached&&Date.now()-cached.at<5*60_000)return cached.rows;
 const quotes=["USDT","USDC","USD"];
 const rows:CexListing[]=[];const checkedExchanges=new Set<string>();
 const add=(exchange:CexListing["exchange"],pair:string)=>{if(!rows.some(x=>x.exchange===exchange&&x.pair===pair))rows.push({exchange,symbol:base,pair});};
 // Binance's exchangeInfo supports a combined symbols filter; verify each returned pair and
 // retain a ticker-price fallback for cases where regional proxy responses omit metadata.
 const binancePairs=quotes.map(q=>base+q);
 try{
  const url="https://api.binance.com/api/v3/exchangeInfo?symbols="+encodeURIComponent(JSON.stringify(binancePairs));
  const info=await get(url,12000);
  const symbols=Array.isArray(info?.symbols)?info.symbols:Array.isArray(info?.data?.symbols)?info.data.symbols:[];checkedExchanges.add("Binance");
  for(const x of symbols)if(x.status==="TRADING"&&x.baseAsset===base&&quotes.includes(x.quoteAsset))add("Binance",x.symbol);
 }catch{}
 if(!rows.some(x=>x.exchange==="Binance")){
  const checks=await Promise.allSettled(binancePairs.map(pair=>get("https://data-api.binance.vision/api/v3/exchangeInfo?symbol="+pair,12000)));
  if(checks.some(r=>r.status==="fulfilled"))checkedExchanges.add("Binance");
  for(const r of checks)if(r.status==="fulfilled")for(const x of r.value?.symbols||[])if(x.status==="TRADING"&&x.baseAsset===base&&quotes.includes(x.quoteAsset))add("Binance",x.symbol);
 }
 const jobs=await Promise.allSettled([
  getKucoinSymbols(),
  ...quotes.map(quote=>get("https://api.exchange.coinbase.com/products/"+encodeURIComponent(base+"-"+quote),12000)),
  ...quotes.map(quote=>get("https://api.bybit.com/v5/market/instruments-info?category=spot&symbol="+encodeURIComponent(base+quote),12000)),
  get("https://api.gateio.ws/api/v4/spot/currency_pairs?currency="+encodeURIComponent(base),12000),
  get("https://www.okx.com/api/v5/public/instruments?instType=SPOT",12000),
  get("https://api.bitget.com/api/v2/spot/public/symbols?symbol="+encodeURIComponent(base+"USDT"),12000),
  get("https://api.mexc.com/api/v3/exchangeInfo?symbol="+encodeURIComponent(base+"USDT"),12000),
  getKcexSpot("/data/api/v1/getTicker?market="+encodeURIComponent(base.toLowerCase()+"_usdt"),12000),
  getKcexSpot("/data/api/v1/getMarketConfig",12000)
 ]);
 const kucoin=jobs[0];if(kucoin.status==="fulfilled"){checkedExchanges.add("KuCoin");for(const x of kucoin.value)if(x.enableTrading&&x.baseCurrency===base&&quotes.includes(x.quoteCurrency))add("KuCoin",x.symbol);}
 if(jobs.slice(1,4).some(r=>r.status==="fulfilled"))checkedExchanges.add("Coinbase");
 for(let i=0;i<quotes.length;i++){const r=jobs[1+i];if(r.status==="fulfilled"){const x=r.value;if(x.status==="online"&&!x.trading_disabled&&x.base_currency===base&&quotes.includes(x.quote_currency))add("Coinbase",x.id||base+"-"+x.quote_currency);}}
 if(jobs.slice(4,7).some(r=>r.status==="fulfilled"))checkedExchanges.add("Bybit");
 for(let i=0;i<quotes.length;i++){const r=jobs[1+quotes.length+i];if(r.status==="fulfilled"&&Number(r.value?.retCode)===0)for(const x of r.value.result?.list||[])if(x.status==="Trading"&&x.baseCoin===base&&quotes.includes(x.quoteCoin))add("Bybit",x.symbol);}
 const gate=jobs[7];if(gate.status==="fulfilled"){checkedExchanges.add("Gate.io");for(const x of gate.value||[])if(String(x.base||"").toUpperCase()===base&&quotes.includes(String(x.quote||"").toUpperCase())&&String(x.trade_status||"tradable")==="tradable")add("Gate.io",x.id||base+"_"+x.quote);}
 const okx=jobs[8];if(okx.status==="fulfilled"&&String(okx.value.code)==="0"){checkedExchanges.add("OKX");for(const x of okx.value.data||[])if(String(x.baseCcy||"").toUpperCase()===base&&quotes.includes(String(x.quoteCcy||"").toUpperCase())&&x.state==="live")add("OKX",x.instId);}
 const bitget=jobs[9];if(bitget.status==="fulfilled"&&String(bitget.value.code)==="00000"){checkedExchanges.add("Bitget");for(const x of bitget.value.data||[])if(String(x.baseCoin||"").toUpperCase()===base&&quotes.includes(String(x.quoteCoin||"").toUpperCase())&&String(x.status||"").toLowerCase()==="online")add("Bitget",x.symbol);}
 const mexc=jobs[10];if(mexc.status==="fulfilled"){checkedExchanges.add("MEXC");for(const x of mexc.value.symbols||[])if((x.status==="ENABLED"||x.status==="TRADING"||x.status==="1")&&x.baseAsset===base&&quotes.includes(x.quoteAsset))add("MEXC",x.symbol);}
 const kcex=jobs[11];if(kcex.status==="fulfilled"&&kcex.value?.data){checkedExchanges.add("KCEX");const price=Number(kcex.value.data.close||kcex.value.data.last||kcex.value.data.price||kcex.value.data.lastPrice);if(safeNum(price))add("KCEX",base+"_USDT");}const kcexConfig=jobs[12];if(kcexConfig.status==="fulfilled"){const markets=kcexConfig.value?.data&&typeof kcexConfig.value.data==="object"?kcexConfig.value.data:kcexConfig.value,marketKey=base.toLowerCase()+"_usdt";if(markets&&Object.prototype.hasOwnProperty.call(markets,marketKey)){checkedExchanges.add("KCEX");add("KCEX",base+"_USDT");}}
 // Last-resort Binance catalogue lookup. Some proxies ignore the symbols query parameter.
 if(!rows.some(x=>x.exchange==="Binance")){try{const info=await get("https://api.binance.com/api/v3/exchangeInfo",12000);const symbols=Array.isArray(info?.symbols)?info.symbols:Array.isArray(info?.data?.symbols)?info.data.symbols:[];checkedExchanges.add("Binance");for(const x of symbols)if(x.status==="TRADING"&&x.baseAsset===base&&quotes.includes(x.quoteAsset))add("Binance",x.symbol);}catch{}}
 if(!rows.some(x=>x.exchange==="Coinbase")){try{const products=await get("https://api.exchange.coinbase.com/products",12000);checkedExchanges.add("Coinbase");for(const x of products||[])if(x.status==="online"&&!x.trading_disabled&&x.base_currency===base&&quotes.includes(x.quote_currency))add("Coinbase",x.id||base+"-"+x.quote_currency);}catch{}}
 const exchangePriority:Record<CexListing["exchange"],number>={Binance:0,Coinbase:1,Bybit:2,KCEX:3,OKX:4,"Gate.io":5,Bitget:6,MEXC:7,KuCoin:8};
 const unique=rows.sort((x,y)=>exchangePriority[x.exchange]-exchangePriority[y.exchange]||x.pair.localeCompare(y.pair));
 cexListingCoverageCache.set(base,checkedExchanges.size);
 // Cache only successful lookups; empty results expire quickly so transient network failures recover.
 cexListingCache.set(base,{at:Date.now()-(unique.length?0:4*60_000+45_000),rows:unique});
 if(cexListingCache.size>250)cexListingCache.delete(cexListingCache.keys().next().value as string);
 return unique;
}
export function normalizeCexSymbol(symbol:string){return symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");}
export type CexAssetSearch={id:string;symbol:string;name:string;listings:CexListing[];};
async function quickFindCexListings(rawSymbol:string):Promise<CexListing[]>{
 const base=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,"");
 if(!base||base.length<2||base.length>15)return [];
 const cached=cexListingCache.get(base);if(cached&&Date.now()-cached.at<5*60_000)return cached.rows;
 const quotes=["USDT","USDC","USD"],rows:CexListing[]=[];
 const add=(exchange:CexListing["exchange"],pair:string)=>{if(!rows.some(x=>x.exchange===exchange&&x.pair===pair))rows.push({exchange,symbol:base,pair});};
 const jobs=await Promise.allSettled([
  ...quotes.map(q=>get("https://api.binance.com/api/v3/exchangeInfo?symbol="+encodeURIComponent(base+q),12000)),
  ...quotes.map(q=>get("https://api.exchange.coinbase.com/products/"+encodeURIComponent(base+"-"+q),12000)),
  ...quotes.map(q=>get("https://api.bybit.com/v5/market/instruments-info?category=spot&symbol="+encodeURIComponent(base+q),12000)),
  kucoinSymbolsCache&&Date.now()-kucoinSymbolsCache.at<10*60_000?Promise.resolve(kucoinSymbolsCache.rows):get("https://api.kucoin.com/api/v2/symbols",12000).then(j=>{if(Array.isArray(j.data)){kucoinSymbolsCache={at:Date.now(),rows:j.data};return j.data;}return [];})
 ]);
 for(let i=0;i<quotes.length;i++){const r=jobs[i];if(r.status!=="fulfilled")continue;const list=Array.isArray(r.value?.symbols)?r.value.symbols:[r.value];for(const x of list)if(x?.status==="TRADING"&&x.baseAsset===base&&quotes.includes(x.quoteAsset))add("Binance",x.symbol);}
 for(let i=0;i<quotes.length;i++){const r=jobs[quotes.length+i];if(r.status!=="fulfilled")continue;const x=r.value;if(x?.status==="online"&&!x.trading_disabled&&x.base_currency===base&&quotes.includes(x.quote_currency))add("Coinbase",x.id||base+"-"+x.quote_currency);}
 for(let i=0;i<quotes.length;i++){const r=jobs[quotes.length*2+i];if(r.status!=="fulfilled"||Number(r.value?.retCode)!==0)continue;for(const x of r.value.result?.list||[])if(x.status==="Trading"&&x.baseCoin===base&&quotes.includes(x.quoteCoin))add("Bybit",x.symbol);}
 const kucoin=jobs[quotes.length*3];if(kucoin.status==="fulfilled")for(const x of kucoin.value||[])if(x.enableTrading&&x.baseCurrency===base&&quotes.includes(x.quoteCurrency))add("KuCoin",x.symbol);
 const priority:Record<CexListing["exchange"],number>={Binance:0,Coinbase:1,Bybit:2,KCEX:3,OKX:4,"Gate.io":5,Bitget:6,MEXC:7,KuCoin:8};
 const unique=rows.sort((a,b)=>priority[a.exchange]-priority[b.exchange]||a.pair.localeCompare(b.pair));
 if(unique.length)cexListingCache.set(base,{at:Date.now(),rows:unique});
 return unique;
}
const cexSearchCache=new Map<string,{at:number;rows:CexAssetSearch[]}>();
export async function searchCexAssets(query:string,dexTokens:Array<{chainId:string;address:string;symbol:string;name:string}> = []):Promise<CexAssetSearch[]>{
 const q=query.trim();if(!q)return [];
 const contractLike=/^(0x[0-9a-f]{12,}|[1-9A-HJ-NP-Za-km-z]{28,})$/i.test(q);
 if(contractLike){const exact=dexTokens.filter(token=>String(token.address||"").toLowerCase()===q.toLowerCase());if(!exact.length)return [];const verified=await Promise.all(exact.map(token=>verifyDexTokenCexListing(token)));return verified.filter((item):item is CexAssetSearch=>Boolean(item&&item.listings.length));}
 const norm=(v:string)=>v.toUpperCase().replace(/[^A-Z0-9]/g,""),nq=norm(q);if(!nq)return [];
 const cached=cexSearchCache.get(nq);if(cached&&Date.now()-cached.at<120_000)return cached.rows;

 const symbolLike=/^[A-Z0-9]{2,15}$/i.test(q);
 const [direct,searchResponse]=await Promise.all([
  symbolLike?findCexListings(nq):Promise.resolve([] as CexListing[]),
  symbolLike?Promise.resolve({coins:[]} as any):get("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(q),12000).catch(()=>({coins:[]} as any))
 ]);
 const coins=(searchResponse.coins||[]) as Array<{id:string;symbol:string;name:string}>;
 const exactSymbol=coins.filter(c=>norm(c.symbol)===nq),exactName=coins.filter(c=>norm(c.name)===nq);
 const relevant=exactSymbol.length?exactSymbol:exactName.length?exactName:coins.filter(c=>norm(c.name).startsWith(nq)||norm(c.symbol).startsWith(nq));
 const unique=[...new Map(relevant.map(c=>[c.symbol.toUpperCase(),c])).values()].slice(0,3);
 const results=await Promise.all(unique.map(async c=>({id:c.id,symbol:c.symbol.toUpperCase(),name:c.name,listings:await quickFindCexListings(c.symbol)})));
 if(direct.length){const exact=results.find(x=>x.symbol===nq);if(exact)exact.listings=[...new Map([...direct,...exact.listings].map(x=>[x.exchange+":"+x.pair,x])).values()];else results.unshift({id:"cex-symbol-"+nq,symbol:nq,name:nq,listings:direct});}
 const final=results.filter(x=>x.listings.length>0).sort((a,b)=>(a.symbol===nq?0:1)-(b.symbol===nq?0:1)).slice(0,8);
 if(final.length){cexSearchCache.set(nq,{at:Date.now(),rows:final});return final;}

 cexSearchCache.set(nq,{at:Date.now(),rows:final});return final;
}

const CG_PLATFORM:Record<string,string>={ethereum:"ethereum",eth:"ethereum",solana:"solana",sol:"solana",bsc:"binance-smart-chain","56":"binance-smart-chain","binance-smart-chain":"binance-smart-chain",base:"base",arbitrum:"arbitrum-one","arbitrum-one":"arbitrum-one",optimism:"optimistic-ethereum","optimistic-ethereum":"optimistic-ethereum",polygon:"polygon-pos","polygon-pos":"polygon-pos",polygon_pos:"polygon-pos",avalanche:"avalanche",avax:"avalanche",fantom:"fantom",linea:"linea",zksync:"zksync",tron:"tron",sui:"sui",aptos:"aptos",ton:"the-open-network","the-open-network":"the-open-network",near:"near-protocol","near-protocol":"near-protocol",sei:"sei-v2","sei-v2":"sei-v2",injective:"injective",mantle:"mantle",cronos:"cronos",osmosis:"osmosis"};
export async function verifyDexTokenCexListing(token:{chainId:string;address:string;symbol:string;name:string}):Promise<CexAssetSearch|null>{
 const platform=CG_PLATFORM[token.chainId.toLowerCase()];if(!platform||!token.address)return null;
 try{
  const s=await get("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(token.name),12000);
  const candidates=(s.coins||[]) as Array<{id:string;symbol:string;name:string}>;
  const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");const exact=candidates.find(x=>x.symbol.toUpperCase()===token.symbol.toUpperCase()&&norm(x.name)===norm(token.name));
  if(!exact)return null;
  const detail=await get("https://api.coingecko.com/api/v3/coins/"+encodeURIComponent(exact.id)+"?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false",12000);
  const contract=detail.platforms?.[platform];if(!contract||String(contract).toLowerCase()!==token.address.toLowerCase())return null;
  const listings=await findCexListings(token.symbol);
  return listings.length?{id:exact.id,symbol:exact.symbol.toUpperCase(),name:exact.name,listings}:null;
 }catch{return null;}
}


type DexCexListingStatus = "listed" | "not-listed" | "unknown";

const GECKOTERMINAL_NETWORKS:Record<string,string>={ethereum:"eth",eth:"eth",bsc:"bsc","56":"bsc",polygon:"polygon_pos","polygon-pos":"polygon_pos",polygon_pos:"polygon_pos",arbitrum:"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism",base:"base",avalanche:"avax",avax:"avax",fantom:"ftm",solana:"solana",sol:"solana",tron:"tron",sui:"sui",ton:"ton",aptos:"aptos",linea:"linea",sei:"sei",mantle:"mantle",cronos:"cronos"};
async function verifyDexCexListingViaGeckoTerminal(token:{chainId:string;address:string;symbol:string;name:string}):Promise<DexCexListingStatus>{
 const network=GECKOTERMINAL_NETWORKS[token.chainId.toLowerCase()];if(!network)return "unknown";
 try{
  const result=await get("https://api.geckoterminal.com/api/v2/networks/"+network+"/tokens/"+encodeURIComponent(token.address),9000);
  const attributes=result?.data?.attributes,norm=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
  if(!attributes||String(attributes.address||"").toLowerCase()!==token.address.toLowerCase()||String(attributes.symbol||"").toUpperCase()!==token.symbol.toUpperCase()||norm(String(attributes.name||""))!==norm(token.name))return "unknown";
  const liveCexQuote=await fetchAggregatedQuote(token.symbol,token.name).catch(()=>null);
  if(liveCexQuote?.market==="CEX")return "listed";
  const paprika=await get("https://api.coinpaprika.com/v1/search?q="+encodeURIComponent(token.name)+"&c=currencies&limit=10",9000).catch(()=>null);
  const currencies=Array.isArray(paprika?.currencies)?paprika.currencies:[];
  const exact=currencies.some((item:any)=>String(item.symbol||"").toUpperCase()===token.symbol.toUpperCase()&&norm(String(item.name||""))===norm(token.name));
  const listings=await findCexListings(token.symbol);
  const coverage=cexListingCoverageCache.get(normalizeCexSymbol(token.symbol))||0;
  if(exact&&(listings.length||liveCexQuote?.source==="CoinPaprika"))return "listed";
  if(!exact&&listings.length)return "unknown";
  return coverage>=5?"not-listed":"unknown";
 }catch{return "unknown";}
}

async function getDexCexListingStatus(token:{chainId:string;address:string;symbol:string;name:string}):Promise<DexCexListingStatus>{
 const platform=CG_PLATFORM[token.chainId.toLowerCase()];
 if(platform&&token.address&&token.symbol&&token.name){
  try{
   const search=await get("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(token.name),9000);
   const norm=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
   const exact=(search.coins||[]).find((coin:any)=>String(coin.symbol||"").toUpperCase()===token.symbol.toUpperCase()&&norm(String(coin.name||""))===norm(token.name));
   if(exact){
    const detail=await get("https://api.coingecko.com/api/v3/coins/"+encodeURIComponent(exact.id)+"?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false",9000);
    const contract=detail.platforms?.[platform];
    if(contract&&String(contract).toLowerCase()===token.address.toLowerCase()){
     const [listings,tickerData]=await Promise.all([
      findCexListings(token.symbol),
      get("https://api.coingecko.com/api/v3/coins/"+encodeURIComponent(exact.id)+"/tickers?order=volume_desc&page=1&depth=true",9000).catch(()=>null)
     ]);
     const cexIds=new Set(["binance","coinbase-exchange","bybit_spot","kucoin","okx","gate","bitget","kcex","kraken","bitfinex","bitstamp","mexc","huobi","htx","bitmart","whitebit","crypto_com"]);
     const cexTicker=(tickerData?.tickers||[]).some((ticker:any)=>cexIds.has(String(ticker.market?.identifier||"").toLowerCase())&&["USD","USDT","USDC"].includes(String(ticker.target||"").toUpperCase()));
     if(listings.length||cexTicker)return "listed";
     if(tickerData)return verifyDexCexListingViaGeckoTerminal(token);
    }
   }
  }catch{/* Fall through to GeckoTerminal contract metadata and CEX catalogue coverage. */}
 }
 return verifyDexCexListingViaGeckoTerminal(token);
}

export async function fetchDexQuote(chainId:string,address:string,symbol="",name=""):Promise<AggregatedQuote|null>{
 if(!chainId||!address)return null;
 const status=await getDexCexListingStatus({chainId,address,symbol,name});
 if(status==="listed"){
  const quote=await fetchAggregatedQuote(symbol,name);
  return quote?{...quote,symbol:chainId,market:"DEX"}:null;
 }
 if(status==="unknown")return null;
 if(status!=="not-listed")return null;
 try{
  const network=DEXSCREENER_CHAIN[chainId.toLowerCase()]||chainId.toLowerCase();
  const data=await get("https://api.dexscreener.com/latest/dex/tokens/"+encodeURIComponent(address),9000);
  const aliases=networkAliasesForDex(network);
  const pairs=(data.pairs||[]).filter((pair:any)=>aliases.includes(String(pair.chainId||"").toLowerCase())&&String(pair.baseToken?.address||"").toLowerCase()===address.toLowerCase()&&["USDT","USDC","USD"].includes(String(pair.quoteToken?.symbol||"").toUpperCase())&&safeNum(pair.priceUsd)&&Number(pair.liquidity?.usd)>0).sort((a:any,b:any)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0));
  const best=pairs[0],value=safeNum(best?.priceUsd);
  if(value)return {symbol:chainId,price:value,source:"DexScreener",sourceTime:null,receivedAt:Date.now(),ageMs:null,quality:"receive-time",market:"DEX"};
 }catch{return null;}
 return null;
}
function networkAliasesForDex(network:string):string[]{
 const map:Record<string,string[]>={ethereum:["ethereum","eth"],solana:["solana","sol"],bsc:["bsc","56"],base:["base"],arbitrum:["arbitrum","arbitrum-one"],optimism:["optimism"],polygon:["polygon","polygon_pos"],avalanche:["avalanche","avax"],fantom:["fantom"],linea:["linea"],tron:["tron"],sui:["sui"],ton:["ton"],aptos:["aptos"],near:["near"],sei:["sei"],mantle:["mantle"],cronos:["cronos"]};
 return map[network]||[network];
}

/** 24h USD volume and liquidity from the token's most liquid DexScreener pair. */
export async function fetchDexVolume24h(chainId:string,address:string):Promise<{volumeUsd:number;liquidityUsd:number|null;change24h:number|null;buyCount:number|null;sellCount:number|null}|null>{if(!chainId||!address)return null;const network=DEXSCREENER_CHAIN[String(chainId).toLowerCase()]||String(chainId).toLowerCase();try{const url="https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(network)+"/"+encodeURIComponent(address);let rows:any;try{rows=await getDirect(url,12000);}catch{rows=await getEmergency(url,12000).catch(()=>null);}if(!Array.isArray(rows))return null;const pairs=rows.filter((p:any)=>(String(p?.baseToken?.address||"").toLowerCase()===address.toLowerCase()||String(p?.quoteToken?.address||"").toLowerCase()===address.toLowerCase())&&Number(p?.volume?.h24)>=0).sort((x:any,y:any)=>(Number(y?.liquidity?.usd)||0)-(Number(x?.liquidity?.usd)||0));const pair=pairs[0];if(!pair)return null;const volume=Number(pair.volume?.h24),liquidity=Number(pair.liquidity?.usd),change=Number(pair.priceChange?.h24);if(!Number.isFinite(volume)||volume<0)return null;const buys=Number(pair.txns?.h24?.buys),sells=Number(pair.txns?.h24?.sells),isBase=String(pair.baseToken?.address||"").toLowerCase()===address.toLowerCase();return {volumeUsd:volume,liquidityUsd:Number.isFinite(liquidity)?liquidity:null,change24h:Number.isFinite(change)?change:null,buyCount:Number.isFinite(buys)?(isBase?buys:sells):null,sellCount:Number.isFinite(sells)?(isBase?sells:buys):null};}catch{return null;}}

/** Refresh a DEX token 24h percentage from its most liquid DexScreener pair. */
export async function fetchDexChange24h(chainId:string,address:string):Promise<number|null>{
 if(!chainId||!address)return null;
 try{
  const url="https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(chainId)+"/"+encodeURIComponent(address);let rows:any;try{rows=await getDirect(url,12000);}catch{rows=await getEmergency(url,12000).catch(()=>null);}
  if(!Array.isArray(rows)||!rows.length)return null;
  const pairs=rows.filter((x:any)=>String(x?.baseToken?.address||"").toLowerCase()===address.toLowerCase()&&Number.isFinite(Number(x?.priceChange?.h24))&&Number(x?.liquidity?.usd)>0);
  pairs.sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0));
  return pairs.length?Number(pairs[0].priceChange.h24):null;
 }catch{return null;}
}


export type DexCandleInterval = "5m" | "15m" | "1h" | "4h" | "1d" | "1w" | "1M";
const GECKO_NETWORK:Record<string,string>={ethereum:"eth",eth:"eth",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism",polygon:"polygon_pos","polygon-pos":"polygon_pos",avalanche:"avax",avax:"avax",fantom:"ftm",linea:"linea",tron:"tron",sui:"sui",ton:"ton",aptos:"aptos",near:"near",sei:"sei",mantle:"mantle",cronos:"cronos"};
const DEXSCREENER_CHAIN:Record<string,string>={ethereum:"ethereum",eth:"ethereum",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism",polygon:"polygon",avalanche:"avalanche",avax:"avalanche",fantom:"fantom",linea:"linea",tron:"tron",sui:"sui",ton:"ton",aptos:"aptos",near:"near",sei:"sei",mantle:"mantle",cronos:"cronos"};
/** Load DEX pool OHLCV from GeckoTerminal. Weekly candles are aggregated from daily bars. */
export async function fetchDexCandles(chainId:string,poolAddress:string|undefined,tokenAddress:string,interval:DexCandleInterval,beforeTimestamp?:number){
 const network=GECKO_NETWORK[String(chainId||"").toLowerCase()];
 if(!network||!tokenAddress)throw new Error("شبکه این توکن برای دریافت کندل DEX پشتیبانی نمی‌شود.");
 let pool=String(poolAddress||"").trim();
 if(!pool){
  const dsChain=DEXSCREENER_CHAIN[String(chainId).toLowerCase()];
  if(!dsChain)throw new Error("استخر معاملاتی این توکن مشخص نیست.");
  const pairsUrl="https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(dsChain)+"/"+encodeURIComponent(tokenAddress);let pairs:any;try{pairs=await getDirect(pairsUrl,12000);}catch{pairs=await getEmergency(pairsUrl,12000).catch(()=>[]);}
  const best=(Array.isArray(pairs)?pairs:[]).filter((p:any)=>(String(p?.baseToken?.address||"").toLowerCase()===tokenAddress.toLowerCase()||String(p?.quoteToken?.address||"").toLowerCase()===tokenAddress.toLowerCase())&&Boolean(p?.pairAddress)&&Number(p?.liquidity?.usd)>0).sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0)||(Number(b?.volume?.h24)||0)-(Number(a?.volume?.h24)||0))[0];
  pool=String(best?.pairAddress||"");
 }
 if(!pool)throw new Error("استخر نقدشونده‌ای برای این توکن پیدا نشد.");
 const mapping:Record<string,{timeframe:string;aggregate:number}>={"5m":{timeframe:"minute",aggregate:5},"15m":{timeframe:"minute",aggregate:15},"1h":{timeframe:"hour",aggregate:1},"4h":{timeframe:"hour",aggregate:4},"1d":{timeframe:"day",aggregate:1},"1w":{timeframe:"day",aggregate:1},"1M":{timeframe:"day",aggregate:1}};
 const spec=mapping[interval],limit=1000,before=beforeTimestamp&&Number.isFinite(beforeTimestamp)?"&before_timestamp="+Math.floor(beforeTimestamp):"";
 const url="https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(network)+"/pools/"+encodeURIComponent(pool)+"/ohlcv/"+spec.timeframe+"?aggregate="+spec.aggregate+"&limit="+limit+before+"&currency=usd&token="+encodeURIComponent(tokenAddress);
 let data:any;try{data=await getDirect(url,12000);}catch{data=await getEmergency(url,12000);}
 const rows=data?.data?.attributes?.ohlcv_list;
 if(!Array.isArray(rows)||!rows.length)throw new Error("کندل DEX برای این تایم‌فریم در دسترس نیست.");
 let candles=rows.map((r:any[])=>({time:Number(r[0])*1000,open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter((x:any)=>[x.time,x.open,x.high,x.low,x.close,x.volume].every(Number.isFinite)).sort((a:any,b:any)=>a.time-b.time);
 if(interval==="1w"){
  const weeks=new Map<number,any[]>();for(const candle of candles){const date=new Date(candle.time),day=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-day);date.setUTCHours(0,0,0,0);const key=date.getTime(),group=weeks.get(key)||[];group.push(candle);weeks.set(key,group);}
  candles=[...weeks.entries()].sort((a,b)=>a[0]-b[0]).map(([time,group])=>({time,open:group[0].open,high:Math.max(...group.map((x:any)=>x.high)),low:Math.min(...group.map((x:any)=>x.low)),close:group[group.length-1].close,volume:group.reduce((sum:number,x:any)=>sum+x.volume,0)}));
 }
 if(interval==="1M"){
  const monthly=new Map<string,any[]>();
  for(const candle of candles){const d=new Date(candle.time),key=d.getUTCFullYear()+"-"+d.getUTCMonth();const group=monthly.get(key)||[];group.push(candle);monthly.set(key,group);}
  candles=[...monthly.values()].map(group=>({time:group[0].time,open:group[0].open,high:Math.max(...group.map((x:any)=>x.high)),low:Math.min(...group.map((x:any)=>x.low)),close:group[group.length-1].close,volume:group.reduce((sum:number,x:any)=>sum+x.volume,0)}));
 }
 return candles;
}


export type CycleInterval = "5m" | "15m" | "1h" | "4h" | "1d" | "1w";
function shiftUtcYears(timestamp:number,years:number){
 const date=new Date(timestamp),day=date.getUTCDate();date.setUTCDate(1);date.setUTCFullYear(date.getUTCFullYear()+years);const month=date.getUTCMonth();date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),month+1,0)).getUTCDate()));return date.getTime();
}
function parseHistoricalKlines(rows:unknown):Candle[]{if(!Array.isArray(rows))return [];return (rows as unknown[][]).map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter(x=>[x.time,x.open,x.high,x.low,x.close,x.volume].every(Number.isFinite)).sort((a,b)=>a.time-b.time);}
/** Fetch the same chart window shifted back four calendar years; never substitute unrelated history. */
export async function fetchFourYearComparisonCandles(input:{kind:"cex"|"dex";symbol:string;chain?:string;poolAddress?:string;tokenAddress?:string;interval:CycleInterval;currentCandles:Candle[]}):Promise<Candle[]>{
 const current=input.currentCandles.filter(x=>[x.time,x.open,x.high,x.low,x.close,x.volume].every(Number.isFinite)).sort((a,b)=>a.time-b.time);
 if(current.length<20)throw new Error("برای مقایسه چرخه، حداقل ۲۰ کندل فعلی لازم است.");
 const targetStart=shiftUtcYears(current[0].time,-4),targetEnd=shiftUtcYears(current[current.length-1].time,-4);
 if(input.kind==="cex"){
  const raw=input.symbol.toUpperCase().replace(/[^A-Z0-9]/g,""),pair=raw.endsWith("USDT")?raw:raw+"USDT";
  const url="https://api.binance.com/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval="+encodeURIComponent(input.interval)+"&startTime="+Math.floor(targetStart)+"&endTime="+Math.floor(targetEnd+1)+"&limit="+Math.min(1000,current.length);
  const candles=parseHistoricalKlines(await get(url,12000));
  if(candles.length<Math.max(20,Math.ceil(current.length*0.95)))throw new Error("پوشش تاریخچه Binance برای مقایسه منصفانه این بازه کافی نیست؛ ممکن است دارایی در آن زمان فهرست نشده یا کندل‌های معاملاتی کافی نداشته باشد.");
  return candles;
 }
 throw new Error("تاریخچه OHLCV عمومی GeckoTerminal فقط حدود ۶ ماه را پوشش می‌دهد؛ مقایسه چهار‌ساله DEX بدون منبع تاریخی معتبر ممکن نیست. اگر دارایی در صرافی متمرکز با سابقه کافی فهرست شده باشد، آن را به‌عنوان CEX انتخاب کن.");
}

// v3.24.30 regression validation marker.

// v3.24.30 full CI validation marker.

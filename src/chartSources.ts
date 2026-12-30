import {fetchMarketDirect,getNetworkMode} from "./network";
import {fetchWallexCandles,fetchBitpinCandles,fetchBinanceVisionCandles} from "./marketData";
import {rankProviders,recordProviderSuccess,recordProviderFailure} from "./providerRouter";

export type ChartCandleSource="KCEX"|"Wallex"|"Nobitex"|"Bitpin"|"Binance"|"Coinbase"|"Bybit"|"KuCoin"|"Gate.io"|"OKX"|"Bitget";
export type ChartCandleResult={source:ChartCandleSource;rows:number[][]};
export const CHART_CANDLE_SOURCES:ChartCandleSource[]=["KCEX","Wallex","Nobitex","Bitpin","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget"];
const PRIORITY={vpn:["Binance","Coinbase","Bybit","KCEX","KuCoin","Gate.io","OKX","Bitget","Wallex","Bitpin","Nobitex"],fallback:["Nobitex","Wallex","Bitpin","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget"]} as const;
const FRAME_MS:Record<string,number>={"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000,"1w":604800000,"1M":2592000000};
const validPair=(pair:string)=>/^[A-Z0-9]{2,20}$/.test(pair);
const normalize=(rows:any[],endTime?:number)=>rows.map((r:any[])=>r.map(Number)).filter((r:number[])=>r.length>=6&&r.slice(0,6).every(Number.isFinite)&&r[0]>0&&r[4]>0&&(!endTime||r[0]<=endTime)).sort((a:number[],b:number[])=>a[0]-b[0]);
function canonical(rows:number[][]){return rows.map(r=>[r[0],r[1],r[2],r[3],r[4],r[5],0,Number(r[4])*Number(r[5]),0,0,0]);}
function aggregate(rows:number[][],frame:"4h"|"1w"|"1M"){
 const buckets=new Map<number,number[]>(),width=FRAME_MS[frame];
 for(const r of rows){let key:number;if(frame==="1w"){const d=new Date(r[0]),day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);d.setUTCHours(0,0,0,0);key=d.getTime();}else if(frame==="1M"){const d=new Date(r[0]);d.setUTCDate(1);d.setUTCHours(0,0,0,0);key=d.getTime();}else key=Math.floor(r[0]/width)*width;
  const old=buckets.get(key);if(!old)buckets.set(key,[key,r[1],r[2],r[3],r[4],r[5]]);else{old[2]=Math.max(old[2],r[2]);old[3]=Math.min(old[3],r[3]);old[4]=r[4];old[5]+=r[5];}
 }
 return [...buckets.values()].sort((a,b)=>a[0]-b[0]);
}
function assertLive(rows:number[][],frame:string,limit:number,endTime?:number){
 const valid=normalize(rows,endTime),latest=valid[valid.length-1],frameMs=FRAME_MS[frame]||3600000;
 if(valid.length<Math.min(20,limit))throw Error("Insufficient candles");
 const referenceTime=endTime&&Number.isFinite(endTime)?endTime:Date.now();if(!latest||referenceTime-latest[0]>Math.max(frameMs*3,20*60_000))throw Error("Candle feed is stale");
 return canonical(valid.slice(-limit));
}
async function direct(url:string,timeout=6500,signal?:AbortSignal,extraHeaders:Record<string,string>={}){const response=await fetchMarketDirect(url,{cache:"no-store",signal,headers:{accept:"application/json",...extraHeaders}},timeout);if(!response.ok)throw Error("HTTP "+response.status);return response.json();}
async function fromSource(source:ChartCandleSource,pair:string,frame:string,limit:number,endTime?:number,signal?:AbortSignal):Promise<number[][]>{
 const base=pair.replace(/(USDT|USDC|USD)$/,""),quote=pair.slice(base.length)||"USDT",count=Math.max(20,Math.min(1000,limit)),end=endTime?Math.floor(endTime/1000):Math.floor(Date.now()/1000);
 if(source==="KCEX"){
  const type:Record<string,string>={"5m":"5min","15m":"15min","1h":"1hour","4h":"1hour","1d":"1day","1w":"7day","1M":"30day"};
  let j:any;try{j=await direct("https://api.kcex.com/data/api/v1/getKLine?market="+encodeURIComponent(base.toLowerCase()+"_"+quote.toLowerCase())+"&type="+encodeURIComponent(type[frame]||"1hour")+"&since=0",5000,signal,{"content-type":"application/x-www-form-urlencoded"});}catch{j=await direct("https://api.kkcex.com/data/api/v1/getKLine?market="+encodeURIComponent(base.toLowerCase()+"_"+quote.toLowerCase())+"&type="+encodeURIComponent(type[frame]||"1hour")+"&since=0",5000,signal,{"content-type":"application/x-www-form-urlencoded"});}
  let rows=normalize((Array.isArray(j?.datas)?j.datas:[]).map((r:any[])=>[Number(r[0])*1000,Number(r[1]),Number(r[2]),Number(r[3]),Number(r[4]),Number(r[5])]),endTime);
  if(frame==="4h")rows=aggregate(rows,"4h");return assertLive(rows,frame,count,endTime);
 }
 if(source==="Wallex")return assertLive(await fetchWallexCandles(pair,frame,count,endTime,signal),frame,count,endTime);
 if(source==="Bitpin")return assertLive(await fetchBitpinCandles(pair,frame,count,endTime,signal),frame,count,endTime);
 if(source==="Nobitex"){
  const resolution:Record<string,string>={"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"};
  if(!resolution[frame])throw Error("Unsupported Nobitex timeframe");
  const seconds:Record<string,number>={"5m":300,"15m":900,"1h":3600,"4h":14400,"1d":86400},to=end,from=to-(seconds[frame]||3600)*count;
  const j=await direct("https://apiv2.nobitex.ir/market/udf/history?symbol="+encodeURIComponent(base+"USDT")+"&resolution="+resolution[frame]+"&from="+from+"&to="+to+"&countback="+count,3500,signal);
  if(j?.s!=="ok"||!Array.isArray(j.t))throw Error("Nobitex history unavailable");
  const rows=j.t.map((t:number,i:number)=>[Number(t)*1000,Number(j.o[i]),Number(j.h[i]),Number(j.l[i]),Number(j.c[i]),Number(j.v[i])]);
  return assertLive(rows,frame,count,endTime);
 }
 if(source==="Binance"){
  try{return assertLive(await fetchBinanceVisionCandles(pair,frame,count,endTime,signal),frame,count,endTime);}catch{}
  const host=(await getNetworkMode())==="fallback"?"https://data-api.binance.vision":"https://api.binance.com";
  return assertLive(await direct(host+"/api/v3/klines?symbol="+pair+"&interval="+frame+"&limit="+count,3500,signal),frame,count,endTime);
 }
 if(source==="Coinbase"){
  const granularity:Record<string,number>={"5m":300,"15m":900,"1h":3600,"4h":3600,"1d":86400,"1w":86400,"1M":86400},g=granularity[frame]||3600,rawLimit=frame==="4h"?Math.min(1000,count*4):frame==="1w"||frame==="1M"?Math.min(1000,count*7):count;
  let rows:any[]=[];const endAt=endTime||Date.now(),startAt=endAt-g*1000*rawLimit;for(const product of [base+"-USD",base+"-USDT"]){try{rows=await direct("https://api.exchange.coinbase.com/products/"+product+"/candles?granularity="+g+"&start="+encodeURIComponent(new Date(startAt).toISOString())+"&end="+encodeURIComponent(new Date(endAt).toISOString()),3500,signal);if(Array.isArray(rows)&&rows.length)break;}catch{}}
  let mapped=normalize(rows.map((r:any[])=>[Number(r[0])*1000,Number(r[3]),Number(r[2]),Number(r[1]),Number(r[4]),Number(r[5])]),endTime);
  if(frame==="4h")mapped=aggregate(mapped,"4h");else if(frame==="1w"||frame==="1M")mapped=aggregate(mapped,frame);return assertLive(mapped,frame,count,endTime);
 }
 if(source==="Bybit"){
  const iv:Record<string,string>={"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D","1w":"W","1M":"M"};
  const j=await direct("https://api.bybit.com/v5/market/kline?category=spot&symbol="+pair+"&interval="+iv[frame]+"&limit="+count,3500,signal);
  if(j?.retCode!==0)throw Error("Bybit response invalid");
  return assertLive((j.result?.list||[]).map((r:any[])=>[Number(r[0]),Number(r[1]),Number(r[2]),Number(r[3]),Number(r[4]),Number(r[5])]),frame,count,endTime);
 }
 if(source==="KuCoin"){
  const iv:Record<string,string>={"5m":"5min","15m":"15min","1h":"1hour","4h":"4hour","1d":"1day","1w":"1week","1M":"1month"},seconds=FRAME_MS[frame]/1000||3600;
  const j=await direct("https://api.kucoin.com/api/v1/market/candles?symbol="+base+"-"+quote+"&type="+iv[frame]+"&startAt="+(end-seconds*count)+"&endAt="+end,3500,signal);
  if(j?.code!=="200000"||!Array.isArray(j.data))throw Error("KuCoin response invalid");
  return assertLive(j.data.map((r:any[])=>[Number(r[0])*1000,Number(r[1]),Number(r[3]),Number(r[4]),Number(r[2]),Number(r[5])]),frame,count,endTime);
 }
 if(source==="Gate.io"){
  const iv:Record<string,string>={"5m":"5m","15m":"15m","1h":"1h","4h":"4h","1d":"1d","1w":"7d","1M":"1d"},daily=frame==="1M",seconds=daily?86400:(FRAME_MS[frame]||3600000)/1000;
  const j=await direct("https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair="+base+"_"+quote+"&interval="+iv[frame]+"&limit="+(daily?Math.min(1000,count*31):count),3500,signal);
  let rows=normalize((Array.isArray(j)?j:[]).map((r:any[])=>[Number(r[0])*1000,Number(r[5]),Number(r[3]),Number(r[4]),Number(r[2]),Number(r[6]??r[1])]),endTime);
  if(frame==="1M")rows=aggregate(rows,"1M");return assertLive(rows,frame,count,endTime);
 }
 if(source==="OKX"){
  const bar:Record<string,string>={"5m":"5m","15m":"15m","1h":"1H","4h":"4H","1d":"1D","1w":"1W","1M":"1M"};
  const j=await direct("https://www.okx.com/api/v5/market/candles?instId="+base+"-"+quote+"&bar="+bar[frame]+"&limit="+Math.min(300,count),3500,signal);
  if(j?.code!=="0"||!Array.isArray(j.data))throw Error("OKX response invalid");
  return assertLive(j.data.map((r:any[])=>[Number(r[0]),Number(r[1]),Number(r[2]),Number(r[3]),Number(r[4]),Number(r[5])]),frame,count,endTime);
 }
 if(source==="Bitget"){
  const gran:Record<string,string>={"5m":"5m","15m":"15m","1h":"1H","4h":"4H","1d":"1D","1w":"1W","1M":"1M"};
  const j=await direct("https://api.bitget.com/api/v3/market/candles?category=SPOT&symbol="+pair+"&interval="+gran[frame]+"&limit="+count,3500,signal);
  if(j?.code!=="00000"||!Array.isArray(j.data))throw Error("Bitget response invalid");
  return assertLive(j.data.map((r:any[])=>[Number(r[0]),Number(r[1]),Number(r[2]),Number(r[3]),Number(r[4]),Number(r[5])]),frame,count,endTime);
 }
 throw Error("Unknown candle provider");
}
const availabilityCache=new Map<string,{at:number;sources:ChartCandleSource[]}>();
const chartSourceLease=new Map<string,{source:ChartCandleSource;until:number}>();
const spotProbeCache=new Map<string,{at:number;available:boolean}>();
function rememberCache<T>(cache:Map<string,T>,key:string,value:T,max=160){if(!cache.has(key)&&cache.size>=max){const oldest=cache.keys().next().value;if(oldest)cache.delete(oldest);}cache.set(key,value);}
export async function probeChartCandleSources(rawPair:string,frame:string):Promise<ChartCandleSource[]>{
 const pair=String(rawPair||"").toUpperCase().replace(/[-_/]/g,""),mode=await getNetworkMode(),key=mode+":"+pair+":"+frame,cached=availabilityCache.get(key);
 if(cached&&Date.now()-cached.at<15000)return cached.sources;
 const priority=(mode==="vpn"?PRIORITY.vpn:PRIORITY.fallback) as readonly ChartCandleSource[],available:ChartCandleSource[]=[],signal=AbortSignal.timeout(2400);
 const results=await Promise.allSettled(priority.map(async source=>{const rows=await fromSource(source,pair,frame,24,undefined,signal);if(rows.length<20)throw Error("Provider returned insufficient candles");return source;}));
 for(const result of results)if(result.status==="fulfilled")available.push(result.value);
 rememberCache(availabilityCache,key,{at:Date.now(),sources:available},120);return available;
}
const chartRequestCache=new Map<string,{at:number;promise:Promise<ChartCandleResult>}>();
export async function fetchChartCandles(rawPair:string,frame:string,limit=600,endTime?:number,preferredSource?:ChartCandleSource|"auto",signal?:AbortSignal,persistLock=true):Promise<ChartCandleResult>{
 const pair=String(rawPair||"").toUpperCase().replace(/[-_/]/g,""),mode=await getNetworkMode();
 if(!validPair(pair))throw Error("Invalid chart pair");
 const manual=Boolean(preferredSource&&preferredSource!=="auto"),requestKey=[mode,pair,frame,limit,endTime||"live",manual?preferredSource:"auto",persistLock?"persist":"transient"].join(":");
 if(!signal){const cached=chartRequestCache.get(requestKey);if(cached&&Date.now()-cached.at<12000)return cached.promise;}
 const priority=(mode==="vpn"?PRIORITY.vpn:PRIORITY.fallback) as readonly ChartCandleSource[],ranked=rankProviders("candles",mode==="vpn"?"vpn":"direct",priority),leaseKey=mode+":"+pair,lease=chartSourceLease.get(leaseKey),heldSource=!manual&&lease&&lease.until>Date.now()&&ranked.includes(lease.source)?lease.source:undefined;
 // Manual choice is strict. Auto mode keeps the last successful live provider across timeframe changes until it fails.
 const ordered:ChartCandleSource[]=manual?[preferredSource as ChartCandleSource]:heldSource?[heldSource,...ranked.filter(s=>s!==heldSource)]:[...ranked];
 const request=(async()=>{
  let lastError:unknown=null;
  for(const source of ordered){
   try{const started=Date.now(),rows=await fromSource(source,pair,frame,limit,endTime,signal),latest=rows[rows.length-1]?.[0]||0,age=Math.max(0,Date.now()-latest),freshness=Math.max(0,1-age/Math.max(FRAME_MS[frame]||3600000,20*60_000)),completeness=Math.min(1,rows.length/Math.max(1,limit)),quality=Math.min(1,0.55*freshness+0.45*completeness);recordProviderSuccess("candles",mode==="vpn"?"vpn":"direct",source,Date.now()-started,{quality,freshness,completeness});if(persistLock&&!manual)chartSourceLease.set(leaseKey,{source,until:Date.now()+30*60_000});return {source,rows};}
   catch(error){recordProviderFailure("candles",mode==="vpn"?"vpn":"direct",source);lastError=error;if(source===heldSource)chartSourceLease.delete(leaseKey);if(manual)break;}
  }
  throw lastError instanceof Error?lastError:new Error("No live direct chart source available");
 })();
 if(!signal){
  if(chartRequestCache.size>=160){const oldest=chartRequestCache.keys().next().value;if(oldest)chartRequestCache.delete(oldest);}
  const entry={at:Date.now(),promise:request};chartRequestCache.set(requestKey,entry);
  request.catch(()=>{if(chartRequestCache.get(requestKey)===entry)chartRequestCache.delete(requestKey);});
 }
 return request;
}

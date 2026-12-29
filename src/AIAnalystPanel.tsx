import {useEffect,useRef,useState,type ReactNode} from "react";
import {analyze,riskLevels,type Candle} from "./analysis";
import {fetchAggregatedQuote,fetchBitpinCandles,fetchWallexCandles,fetchBinanceVisionCandles,fetchDexCandles,fetchDexQuote,fetchDexChange24h} from "./marketData";
import {fetchMarketDirect,getNetworkMode} from "./network";
import {fetchChartCandles} from "./chartSources";
import {fetchTradeFlow,fetchDexTradeFlow} from "./intelligence";
import {fetchNewsDigest} from "./research";

import {buildLocalQuantAnalysis,fetchAIAnalysis,fetchAIStatus,type AIAnalysis,type AIStatus} from "./research";
import type {LearningProfile} from "./learning";

type Frame="5m"|"15m"|"1h"|"4h"|"1d"|"1w";
type Props={
 symbol:string;name:string;kind:"cex"|"dex";chain?:string;address?:string;pair?:string;timeframe:Frame;
 candles:Candle[];price:number;change24h:number;
 indicators:unknown;levels:unknown;
 flow:unknown;news:Array<{title:string;source?:string;publishedAt?:string}>;
 security?:unknown;learningProfile?:LearningProfile;language:"fa"|"en";deviceId:string;deviceSecret:string;hidden?:boolean;order?:number;controls?:ReactNode;
};
type CachedAIResult={analysis:AIAnalysis;model:string;provider?:string;generatedAt:number;marketData?:{fetchedAt:number;candleTime:number;quoteSource:string;candleSource:string}};
const AI_CACHE_KEY="cra-ai-analysis-cache-v1";
const CEX_INTERVALS:Record<Frame,{bybit:string;kucoin:string;seconds:number;coinbase:number}>={"5m":{bybit:"5",kucoin:"5min",seconds:300,coinbase:300},"15m":{bybit:"15",kucoin:"15min",seconds:900,coinbase:900},"1h":{bybit:"60",kucoin:"1hour",seconds:3600,coinbase:3600},"4h":{bybit:"240",kucoin:"4hour",seconds:14400,coinbase:21600},"1d":{bybit:"D",kucoin:"1day",seconds:86400,coinbase:86400},"1w":{bybit:"W",kucoin:"1week",seconds:604800,coinbase:86400}};
function mapCandleRows(rows:any[],kind:string):Candle[]{
 const mapped=rows.map((r:any[])=>kind==="binance"||kind==="bybit"||kind==="nobitex"?{time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}:kind==="kcex"?{time:Number(r[0])*1000,open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}:kind==="kucoin"?{time:Number(r[0])*1000,open:Number(r[1]),high:Number(r[3]),low:Number(r[4]),close:Number(r[2]),volume:Number(r[5])}:{time:Number(r[0])*1000,open:Number(r[3]),high:Number(r[2]),low:Number(r[1]),close:Number(r[4]),volume:Number(r[5])}).filter((x:Candle)=>[x.time,x.open,x.high,x.low,x.close,x.volume].every(Number.isFinite)&&x.time>0&&x.close>0).sort((a:Candle,b:Candle)=>a.time-b.time);
 return mapped;
}
/** Exhaust handset-accessible CEX candle providers; market candles never use Worker. */
async function fetchCexCandlesPhoneFirst(rawSymbol:string,frame:Frame,limit:number,signal:AbortSignal):Promise<Candle[]>{
 const pair=rawSymbol.toUpperCase().replace(/[-_/]/g,""),base=pair.replace(/(USDT|USDC|USD)$/,""),quote=pair.slice(base.length)||"USDT",spec=CEX_INTERVALS[frame];
 const kcexJob=async()=>{const type:Record<Frame,string>={"5m":"5min","15m":"15min","1h":"1hour","4h":"1hour","1d":"1day","1w":"7day"},market=base.toLowerCase()+"_"+quote.toLowerCase();let r=await fetchMarketDirect("https://api.kcex.com/data/api/v1/getKLine?market="+encodeURIComponent(market)+"&type="+encodeURIComponent(type[frame])+"&since=0",{cache:"no-store",signal,headers:{"content-type":"application/x-www-form-urlencoded"}},4500);if(!r.ok)r=await fetchMarketDirect("https://api.kkcex.com/data/api/v1/getKLine?market="+encodeURIComponent(market)+"&type="+encodeURIComponent(type[frame])+"&since=0",{cache:"no-store",signal,headers:{"content-type":"application/x-www-form-urlencoded"}},4500);if(!r.ok)throw Error("KCEX "+r.status);const data=await r.json(),rows=Array.isArray(data?.datas)?data.datas:[];let candles=mapCandleRows(rows,"kcex");if(frame==="4h"){const buckets=new Map<number,Candle>();for(const c of candles){const key=Math.floor(c.time/14400000)*14400000,prev=buckets.get(key);if(!prev)buckets.set(key,{...c,time:key});else{prev.high=Math.max(prev.high,c.high);prev.low=Math.min(prev.low,c.low);prev.close=c.close;prev.volume+=c.volume;}}candles=[...buckets.values()].sort((a,b)=>a.time-b.time);}if(candles.length<20)throw Error("KCEX candles insufficient");return candles;};
 const networkMode=await getNetworkMode();
 if(networkMode==="fallback"){
  try{const rows=await fetchWallexCandles(pair,frame,limit,undefined,signal),candles=mapCandleRows(rows,"binance");if(candles.length>=20)return candles.slice(-limit);}catch{}
  // Preserve the no-VPN local priority before trying international handset endpoints.
  try{const resolution:Partial<Record<Frame,string>>={"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"},seconds:Partial<Record<Frame,number>>={"5m":300,"15m":900,"1h":3600,"4h":14400,"1d":86400};if(resolution[frame]){const to=Math.floor(Date.now()/1000),from=to-(seconds[frame]||3600)*Math.min(500,limit),url="https://apiv2.nobitex.ir/market/udf/history?symbol="+encodeURIComponent(base+"USDT")+"&resolution="+resolution[frame]+"&from="+from+"&to="+to+"&countback="+Math.min(500,limit),r=await fetchMarketDirect(url,{cache:"no-store",signal});if(r.ok){const data=await r.json();if(data?.s==="ok"&&Array.isArray(data.t)){const rows=data.t.map((t:number,i:number)=>[Number(t)*1000,Number(data.o[i]),Number(data.h[i]),Number(data.l[i]),Number(data.c[i]),Number(data.v[i])]),candles=mapCandleRows(rows,"binance");if(candles.length>=20)return candles.slice(-limit);}}}}catch{}
  try{const rows=await fetchBitpinCandles(base+"_"+quote,frame,limit,undefined,signal),candles=mapCandleRows(rows,"binance");if(candles.length>=20)return candles.slice(-limit);}catch{}
 }
 const directJobs=[
  ()=> (async()=>{const rows=await fetchBinanceVisionCandles(pair,frame,limit,undefined,signal),candles=mapCandleRows(rows,"binance");if(candles.length<20)throw Error("Binance Vision candles insufficient");return candles;})(),
  ()=> (async()=>{const r=await fetchMarketDirect("https://api.binance.com/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval="+encodeURIComponent(frame)+"&limit="+Math.min(1000,limit),{cache:"no-store",signal});if(!r.ok)throw Error("Binance "+r.status);const rows=await r.json();const candles=mapCandleRows(rows,"binance");if(candles.length<20)throw Error("Binance candles insufficient");return candles;})(),
  ()=> (async()=>{if(frame==="1w")throw Error("Coinbase weekly candles not used");const product=base+"-USD",r=await fetchMarketDirect("https://api.exchange.coinbase.com/products/"+encodeURIComponent(product)+"/candles?granularity="+spec.coinbase,{cache:"no-store",signal});if(!r.ok)throw Error("Coinbase "+r.status);const rows=await r.json(),candles=mapCandleRows(Array.isArray(rows)?rows:[],"coinbase");if(candles.length<20)throw Error("Coinbase candles insufficient");return candles;})() ,
  ()=> (async()=>{const r=await fetchMarketDirect("https://api.bybit.com/v5/market/kline?category=spot&symbol="+encodeURIComponent(pair)+"&interval="+spec.bybit+"&limit="+Math.min(1000,limit),{cache:"no-store",signal});if(!r.ok)throw Error("Bybit "+r.status);const data=await r.json(),rows=data?.retCode===0?data?.result?.list:[];const candles=mapCandleRows(Array.isArray(rows)?rows:[],"bybit");if(candles.length<20)throw Error("Bybit candles insufficient");return candles;})(),
  ()=> (async()=>{const end=Math.floor(Date.now()/1000),start=end-spec.seconds*Math.min(1000,limit),r=await fetchMarketDirect("https://api.kucoin.com/api/v1/market/candles?symbol="+encodeURIComponent(base+"-"+quote)+"&type="+encodeURIComponent(spec.kucoin)+"&startAt="+start+"&endAt="+end,{cache:"no-store",signal});if(!r.ok)throw Error("KuCoin "+r.status);const data=await r.json(),candles=mapCandleRows(Array.isArray(data?.data)?data.data:[],"kucoin");if(candles.length<20)throw Error("KuCoin candles insufficient");return candles;})(),
  ()=> (async()=>{const resolution:Record<string,string>={"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"},seconds:Record<string,number>={"5m":300,"15m":900,"1h":3600,"4h":14400,"1d":86400};if(!resolution[frame])throw Error("Nobitex timeframe unavailable");const to=Math.floor(Date.now()/1000),from=to-(seconds[frame]||3600)*Math.min(500,limit),url="https://apiv2.nobitex.ir/market/udf/history?symbol="+encodeURIComponent(base+"USDT")+"&resolution="+resolution[frame]+"&from="+from+"&to="+to+"&countback="+Math.min(500,limit),r=await fetchMarketDirect(url,{cache:"no-store",signal});if(!r.ok)throw Error("Nobitex "+r.status);const data=await r.json();if(data?.s!=="ok"||!Array.isArray(data.t))throw Error("Nobitex candles unavailable");const rows=data.t.map((t:number,i:number)=>[Number(t)*1000,Number(data.o[i]),Number(data.h[i]),Number(data.l[i]),Number(data.c[i]),Number(data.v[i])]);const candles=mapCandleRows(rows,"nobitex");if(candles.length<20)throw Error("Nobitex candles insufficient");return candles;})(),
  ()=>kcexJob()
 ];
 const direct=await Promise.allSettled(directJobs.map(load=>load()));
 const winner=direct.find((result):result is PromiseFulfilledResult<Candle[]>=>result.status==="fulfilled");
 if(winner)return winner.value.slice(-limit);
 if(networkMode==="vpn"){try{const rows=await fetchWallexCandles(pair,frame,limit,undefined,signal),candles=mapCandleRows(rows,"binance");if(candles.length>=20)return candles.slice(-limit);}catch{}}
 try{const rows=await fetchBitpinCandles(base+"_"+quote,frame,limit,undefined,signal),candles=mapCandleRows(rows,"binance");if(candles.length>=20)return candles.slice(-limit);}catch{}
 // Emergency Worker candles are requested only after every phone-direct provider failed.
 // AI market inputs remain phone-direct; never require Worker candle proxy.
 throw new Error("منابع عمومی مستقیم گوشی برای کندل در دسترس نیستند؛ مسیر Worker استفاده نمی‌شود.");
}

function readAiCache(key:string):CachedAIResult|null{try{const all=JSON.parse(localStorage.getItem(AI_CACHE_KEY)||"{}");const value=all&&typeof all==="object"?all[key]:null;return value&&value.analysis?value as CachedAIResult:null;}catch{return null;}}
function saveAiCache(key:string,value:CachedAIResult){try{const all=JSON.parse(localStorage.getItem(AI_CACHE_KEY)||"{}");const next={...(all&&typeof all==="object"?all:{}),[key]:value};const entries=Object.entries(next).sort((x,y)=>Number((y[1] as any)?.generatedAt||0)-Number((x[1] as any)?.generatedAt||0)).slice(0,60);localStorage.setItem(AI_CACHE_KEY,JSON.stringify(Object.fromEntries(entries)));}catch{}}
const biasLabel=(bias:AIAnalysis["bias"],language:"fa"|"en")=>bias==="bullish"?(language==="en"?"🟢 Bullish":"🟢 صعودی"):bias==="bearish"?(language==="en"?"🔴 Bearish / correction":"🔴 نزولی / اصلاح"):(language==="en"?"🟡 Neutral":"🟡 خنثی");
export default function AIAnalystPanel(p:Props){
 const cacheKey=[p.language,p.kind,p.symbol.toUpperCase(),p.chain||"",p.address||"",p.pair||"",p.timeframe].join("|");
 const isEn=p.language==="en",t=(fa:string,en:string)=>isEn?en:fa;
 const [result,setResult]=useState<CachedAIResult|null>(()=>readAiCache(cacheKey));
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[fallbackNotice,setFallbackNotice]=useState(""),[cloudBlocked,setCloudBlocked]=useState(false),[providerStatus,setProviderStatus]=useState<AIStatus|null>(null);
 const latest=useRef(p),requestLock=useRef<string|null>(null),activeController=useRef<AbortController|null>(null),requestRef=useRef<(force?:boolean)=>Promise<void>>(async()=>{});
 latest.current=p;
 useEffect(()=>{activeController.current?.abort();activeController.current=null;requestLock.current=null;setResult(readAiCache(cacheKey));setError("");setFallbackNotice("");setCloudBlocked(false);setBusy(false);},[cacheKey]);
 useEffect(()=>{if(p.hidden)return;let active=true;const load=()=>void fetchAIStatus().then(data=>{if(active)setProviderStatus(data);}).catch(()=>{if(active)setProviderStatus(null);});load();const timer=window.setInterval(load,21600000);return()=>{active=false;window.clearInterval(timer);};},[p.hidden]);
 requestRef.current=async(force=false)=>{
  const current=latest.current,key=[current.language,current.kind,current.symbol.toUpperCase(),current.chain||"",current.address||"",current.pair||"",current.timeframe].join("|");
  if(current.hidden||requestLock.current===key||cloudBlocked&&!force)return;
  const controller=new AbortController();activeController.current=controller;requestLock.current=key;setBusy(true);setError("");if(force)setCloudBlocked(false);
  let freshFallback:{candles:Candle[];price:number;indicators:unknown;levels:unknown;flow:unknown;change24h:number;marketData:{fetchedAt:number;candleTime:number;quoteSource:string;candleSource:string}}|null=null;
  try{
   let candles:Candle[]=[],livePrice=0,liveChange=0,quoteSource="",candleSource="",quoteTime=Date.now(),liveFlow:unknown=null,liveNews:Array<{title:string;source?:string;publishedAt?:string}>=[];
   const frameMs:Record<Frame,number>={"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000,"1w":604800000};
   const inAppCandles=current.candles.filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.close>0);
   const inAppLast=inAppCandles[inAppCandles.length-1];
   const inAppFresh=inAppCandles.length>=20&&Number.isFinite(current.price)&&current.price>0&&!!inAppLast&&Date.now()-inAppLast.time<=frameMs[current.timeframe]*3;
   if(inAppFresh){
    candles=inAppCandles.slice(-60);livePrice=current.price;liveChange=current.change24h;quoteSource=current.language==="en"?"In-app live data":"داده زنده داخل برنامه";candleSource=current.language==="en"?"Fresh in-app candles":"کندل‌های تازه برنامه";quoteTime=Date.now();liveFlow=current.flow||null;liveNews=current.news||[];
    if(!liveFlow){liveFlow=current.kind==="cex"?await fetchTradeFlow(current.pair||current.symbol,1).catch(()=>null):current.chain&&current.address?await fetchDexTradeFlow(current.chain,current.address,1).catch(()=>null):null;}
   }else if(current.kind==="cex"){
    const symbol=current.symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");
    const candleResult=await fetchChartCandles(symbol,current.timeframe,60,undefined,undefined,controller.signal,false),ticker=await fetchAggregatedQuote(symbol,current.name,candleResult.source),directCandles=mapCandleRows(candleResult.rows,"binance");
    if(!ticker||!Number.isFinite(ticker.price)||ticker.price<=0)throw new Error("تمام منابع مستقیم قیمت و مسیر پشتیبان اضطراری ناموفق بودند.");
    livePrice=ticker.price;liveChange=Number.isFinite(Number(ticker.change))?Number(ticker.change):current.change24h;
    candles=directCandles;quoteSource=ticker.source;candleSource=candleResult.source;quoteTime=Number(ticker.sourceTime||ticker.receivedAt)||Date.now();
    const flow=await fetchTradeFlow(current.symbol,1).catch(()=>null);if(flow)liveFlow=flow;
   }else{
    if(!current.chain||!current.address)throw new Error("شبکه و آدرس قرارداد برای دریافت داده زنده DEX مشخص نیست.");
    const [dexCandles,quote,change,flow]=await Promise.all([
     fetchDexCandles(current.chain,current.pair,current.address,current.timeframe),
     fetchDexQuote(current.chain,current.address),
     fetchDexChange24h(current.chain,current.address),
     fetchDexTradeFlow(current.chain,current.address,1).catch(()=>null)
    ]);
    candles=dexCandles;livePrice=Number(quote?.price);liveChange=change??current.change24h;quoteSource=quote?.source||"DexScreener / GeckoTerminal";candleSource="GeckoTerminal OHLCV";quoteTime=Number(quote?.receivedAt)||Date.now();if(flow)liveFlow=flow;
   }
   if(candles.length<20||!Number.isFinite(livePrice)||livePrice<=0)throw new Error("داده زنده و معتبر کافی برای این دارایی دریافت نشد.");
   candles=candles.slice(-60);
   const analysisFrames=["15m","1h","4h","1d","1w"] as const;
   const multiTimeframeData=(await Promise.all(analysisFrames.map(async timeframe=>{
    try{
     if(timeframe===current.timeframe)return {timeframe,candles:candles.slice(-40)};
     if(current.kind==="cex"){
      const symbol=current.symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");
      const frameCandles=mapCandleRows((await fetchChartCandles(symbol,timeframe,40,undefined,undefined,controller.signal,false)).rows,"binance");
      return frameCandles.length>=20?{timeframe,candles:frameCandles.slice(-40)}:null;
     }
     if(!current.chain||!current.address)return null;
     const frameCandles=await fetchDexCandles(current.chain,current.pair,current.address,timeframe);
     return frameCandles.length>=20?{timeframe,candles:frameCandles.slice(-40)}:null;
    }catch{return null;}
   }))).filter(frame=>!!frame&&Date.now()-frame!.candles[frame!.candles.length-1].time<=({ "15m":900000,"1h":3600000,"4h":14400000,"1d":86400000,"1w":604800000 } as const)[frame!.timeframe]);
   const snapshot=analyze(candles),freshLevels=snapshot?riskLevels(livePrice,snapshot.atr,snapshot.bias):current.levels||null;
   if(!liveNews.length){const newsDigest=await fetchNewsDigest(current.symbol,current.name).catch(()=>null);if(newsDigest)liveNews=newsDigest.items.slice(0,5).map(x=>({title:x.title,source:x.source,publishedAt:x.publishedAt}));}
   const marketData={fetchedAt:Date.now(),candleTime:candles[candles.length-1].time,quoteTime,quoteSource,candleSource};
   if(Date.now()-marketData.candleTime>frameMs[current.timeframe]*3)throw new Error("آخرین کندل دریافتی بیش از حد قدیمی است؛ تحلیل متوقف شد تا داده تازه برسد.");
   freshFallback={candles,price:livePrice,indicators:snapshot||current.indicators||{},levels:freshLevels,flow:liveFlow,change24h:liveChange,marketData};
   const data=await fetchAIAnalysis({
    symbol:current.symbol,name:current.name,market:current.kind==="cex"?"CEX":"DEX",chain:current.chain||"",language:current.language,
    timeframe:current.timeframe,price:livePrice,change24h:liveChange,
    indicators:snapshot||current.indicators||{},levels:freshLevels,flow:liveFlow,
    news:liveNews,security:current.security||null,marketData,
    candles:candles.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume})),
    multiTimeframeData:multiTimeframeData.filter(Boolean).map(frame=>({timeframe:frame!.timeframe,candles:frame!.candles.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}))}))
   },controller.signal,{deviceId:current.deviceId,deviceSecret:current.deviceSecret});
   const latestP=latest.current,latestKey=[latestP.language,latestP.kind,latestP.symbol.toUpperCase(),latestP.chain||"",latestP.address||"",latestP.pair||"",latestP.timeframe].join("|");
   if(!controller.signal.aborted&&latestKey===key){setResult(data);saveAiCache(key,data);setFallbackNotice("");setCloudBlocked(false);}
  }catch(e:any){const latestP=latest.current,latestKey=[latestP.language,latestP.kind,latestP.symbol.toUpperCase(),latestP.chain||"",latestP.address||"",latestP.pair||"",latestP.timeframe].join("|");if(!controller.signal.aborted&&latestKey===key){const message=String(e?.message||"تحلیل هوش مصنوعی در دسترس نیست."),stale=message.includes("قدیمی است")||message.includes("داده بازار تازه نیست"),local=freshFallback&&!stale&&current.language!=="en"?buildLocalQuantAnalysis(freshFallback.candles,freshFallback.price,freshFallback.indicators,freshFallback.levels,freshFallback.flow,freshFallback.change24h,current.timeframe):null;if(local&&freshFallback){const localResult={analysis:local,model:"Local Quant Engine 1.0",provider:"موتور کمی داخلی · جایگزین محلی",generatedAt:Date.now(),marketData:freshFallback.marketData};setResult(localResult);saveAiCache(key,localResult);setFallbackNotice(current.language==="en"?"Cloud AI did not respond. This result was generated locally from freshly retrieved market data.":"مدل ابری پاسخ نداد؛ نتیجه فقط با داده تازه‌ای که همین حالا دریافت شد و محاسبات کمی داخل برنامه ساخته شده است. "+(message.includes("free allocation")?"سهمیه رایگان روزانه Cloudflare تمام شده است.":"جزئیات سرویس: "+message.slice(0,180)));setError("");if(message.includes("free allocation")||message.includes("HTTP 503")||message.includes("سرویس‌های هوش مصنوعی"))setCloudBlocked(true);}else setError(stale?message:"دریافت داده زنده بازار ناموفق بود؛ برای جلوگیری از تحلیل با اطلاعات قدیمی، نتیجه قبلی یا محلی تولید نشد. "+message);}}
  finally{if(activeController.current===controller){activeController.current=null;requestLock.current=null;setBusy(false);}}
 };
 // AI inference is deliberately user-initiated. Opening the app, changing panels,
 // refreshing market data, or switching timeframes must never spend model quota.
 // fetchAIStatus above is a lightweight status check and does not run inference.
 const a=result?.analysis,uiError=isEn?(error?(error.includes("قدیمی است")||error.includes("تازه نیست")?"Live market data is stale. Refresh the market data and try again.":"AI analysis is unavailable. Check your connection and try again."):""):error;
 return <section data-panel-id="aiAnalyst" className="panel aiAnalystPanel" hidden={p.hidden} style={{order:p.order}}>
  <div className="panelHead"><div><span className="eyebrow">AI QUANT · PREDICTIVE ENSEMBLE</span><h2>{t("تحلیلگر هوش مصنوعی","AI Analyst")} · {p.symbol}</h2></div><div className="aiAnalystControls">{p.controls}<button type="button" className="secondaryButton" onClick={()=>void requestRef.current(true)} disabled={busy}>{t("تحلیل با درخواست من","Analyze now")}</button><span className={"aiBias "+(a?.bias||"neutral")}>{busy?t("در حال تحلیل…","Analyzing…"):a?biasLabel(a.bias,p.language):uiError?t("نیازمند بررسی","Needs attention"):t("در انتظار داده","Waiting for data")}</span></div></div>
  <small className="aiPrivacyNote">{t("با درخواست تحلیل، داده‌های بازار همین نماد برای پردازش ارسال می‌شود؛ شناسه و رمز دستگاه فقط برای احراز هویت Worker استفاده می‌شوند و به مدل هوش مصنوعی ارسال نمی‌شوند. توکن اعلان و آمار عملکرد معاملاتی شخصی نیز ارسال نمی‌شوند.","When you request analysis, market data for this asset is sent to the AI service. Device credentials are used only by the Crypto Radar Worker for authentication and are never forwarded to the model; FCM tokens and personal trading-performance statistics are not sent.")}</small>
  {a?<><div className="aiAnalystSummary"><b>{biasLabel(a.bias,p.language)} · {t("قدرت شواهد","Evidence strength")} {a.confidence}%</b><p>{a.summary}</p>{fallbackNotice&&<small className="aiFallbackNotice">{fallbackNotice}</small>}<small>{result?.provider?result.provider+" · ":""}{result?.model||"AI"} · {t("تحلیل","Analysis")} {result?.generatedAt?new Date(result.generatedAt).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}):""}</small>{result?.marketData&&<small>{t("داده تازه بازار: ","Fresh market data: ")}{result.marketData.quoteSource} · {t("کندل: ","Candles: ")}{result.marketData.candleSource} · {t("دریافت ","Fetched ")}{new Date(result.marketData.fetchedAt).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})} · {t("آخرین کندل ","Latest candle ")}{new Date(result.marketData.candleTime).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})}</small>}</div>
   <div className="aiAnalystGrid">
    <div><b>{t("🟢 عوامل مثبت","🟢 Bullish factors")}</b>{(a.bullishFactors||[]).map((x,i)=><small key={"p"+i}>{x}</small>)}</div>
    <div><b>{t("🔴 عوامل منفی","🔴 Bearish factors")}</b>{(a.bearishFactors||[]).map((x,i)=><small key={"n"+i}>{x}</small>)}</div>
    <div><b>{t("🎯 محدوده ورود مشروط","🎯 Conditional entry zone")}</b><small>{a.entryZone}</small><b>{t("⛔ ابطال سناریو","⛔ Scenario invalidation")}</b><small>{a.invalidation}</small></div>
    <div><b>{t("📍 اهداف احتمالی","📍 Potential targets")}</b>{(a.targets||[]).map((x,i)=><small key={i}>{x}</small>)}</div>
   </div>
   {(a.timeframeOutlook||[]).length>0&&<div className="aiTimeframeGrid"><b>{t("چشم‌انداز چندتایم‌فریمی","Multi-timeframe outlook")}</b><div>{(a.timeframeOutlook||[]).map(frame=><div className={"aiTimeframeCell "+frame.bias} key={frame.timeframe}><strong>{frame.timeframe}</strong><span>{frame.bias==="bullish"?t("صعودی","Bullish"):frame.bias==="bearish"?t("نزولی","Bearish"):t("خنثی","Neutral")}</span><small>{t("قدرت شواهد","Evidence strength")} {frame.confidence}%</small><small>{frame.reason}</small><small>{frame.historicalWinRate!==null&&frame.historicalSampleCount>=30?(isEn?"Historical win rate ":"برد تاریخی ")+frame.historicalWinRate.toFixed(1)+(isEn?"% · ":"٪ · ")+frame.historicalSampleCount+(isEn?" samples":" نمونه"):(isEn?"Reliable win-rate sample unavailable":"آمار برد معتبر: نمونه ناکافی")}</small></div>)}</div><small className="muted">{t("قدرت شواهد احتمال سود نیست؛ نرخ برد تاریخی نیز تضمین‌کننده نتیجه بعدی نیست.","Evidence strength is not profit probability; historical win rates do not guarantee future results.")}</small></div>}
   {(a.scenarios||[]).length>0&&<div className="aiScenario"><b>{t("سناریوها","Scenarios")}</b>{(a.scenarios||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   {(a.risks||[]).length>0&&<div className="aiScenario"><b>{t("⚠️ ریسک‌ها","⚠️ Risks")}</b>{(a.risks||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   <small className="muted">{a.timeHorizon} · {a.disclaimer}</small>
  </>:<><small className="muted">{busy?t("در حال ارزیابی ساختار بازار، نقدینگی، مومنتوم پیش‌نگر و هم‌جهتی تایم‌فریم‌ها…","Evaluating market structure, liquidity, leading momentum and timeframe alignment…"):uiError||t("تحلیل AI هنوز آماده نیست.","AI analysis is not ready yet.")}</small>{providerStatus&&<small className="muted">{providerStatus.providers.length?(isEn?"Active models: ":"موتورهای فعال: ")+providerStatus.providers.join(" · "):(isEn?"No AI model is configured on the Worker.":"هیچ موتور هوش مصنوعی روی Worker پیکربندی نشده است.")}</small>}</>}
  <div className="aiScenario"><b>{t("📊 عملکرد واقعی سیگنال‌های ثبت‌شده","📊 Actual performance of recorded signals")}</b>{p.learningProfile&&p.learningProfile.stats.trades>=30?<><small>{p.learningProfile.stats.trades} {t("معامله بسته","closed trades")} · {t("نرخ برد","win rate")} {p.learningProfile.stats.winRate.toFixed(1)}{isEn?"%":"٪"} · {t("امید ریاضی","expectancy")} {p.learningProfile.stats.expectancyPct.toFixed(2)}{isEn?"%":"٪"} · {t("ضریب سود","profit factor")} {Number.isFinite(p.learningProfile.stats.profitFactor)?p.learningProfile.stats.profitFactor.toFixed(2):"∞"}</small>{(()=>{const best=Object.entries(p.learningProfile.byTimeframe).filter(([,s])=>s.trades>=30&&s.expectancyPct>0).sort((x,y)=>y[1].expectancyPct-x[1].expectancyPct)[0];return best?<small>{t("بازه تاریخی برتر: ","Best historical timeframe: ")}{best[0]} · {t("امید ریاضی ","expectancy ")}{best[1].expectancyPct.toFixed(2)}{isEn?"%":"٪"}</small>:<small>{t("هنوز تایم‌فریم سودده با حداقل ۳۰ نمونه تأیید نشده است.","No profitable timeframe has been validated with at least 30 samples yet.")}</small>;})()}</>:<small>{t("برای رتبه‌بندی سودآوری، حداقل ۳۰ معامله بسته‌شده لازم است.","At least 30 closed trades are required to rank profitability.")}</small>}</div><small className="aiAnalystFoot">{t("تحلیل پیش‌نگر بر پایه شواهد؛ قدرت شواهد احتمال برد نیست و سود تضمین نمی‌شود.","Evidence-based forward analysis; evidence strength is not win probability and profit is not guaranteed.")}</small>
 </section>;
}

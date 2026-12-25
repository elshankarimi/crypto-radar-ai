import {useEffect,useRef,useState,type ReactNode} from "react";
import {analyze,riskLevels,type Candle} from "./analysis";
import {fetchDexCandles,fetchDexQuote,fetchDexChange24h} from "./marketData";
import {fetchTradeFlow,fetchDexTradeFlow} from "./intelligence";
import {fetchNewsDigest} from "./research";

import {buildLocalQuantAnalysis,fetchAIAnalysis,fetchAIStatus,type AIAnalysis,type AIStatus} from "./research";
import type {LearningProfile} from "./learning";

type Frame="5m"|"15m"|"1h"|"4h"|"1d"|"1w";
type Props={
 symbol:string;name:string;kind:"cex"|"dex";chain?:string;address?:string;pair?:string;timeframe:Frame;
 candles:Candle[];price:number;change24h:number;quoteReceivedAt:number;quoteSourceTime?:number|null;quoteSource?:string;
 indicators:unknown;levels:unknown;
 flow:unknown;news:Array<{title:string;source?:string;publishedAt?:string}>;
 security?:unknown;learningProfile?:LearningProfile;language:"fa"|"en";hidden?:boolean;order?:number;controls?:ReactNode;
};
type CachedAIResult={analysis:AIAnalysis;model:string;provider?:string;generatedAt:number;marketData?:{fetchedAt:number;candleTime:number;quoteTime?:number;quoteSource:string;candleSource:string}};
const AI_CACHE_KEY="cra-ai-analysis-cache-v1";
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
 useEffect(()=>{if(p.hidden)return;let active=true;const load=()=>void fetchAIStatus().then(data=>{if(active)setProviderStatus(data);}).catch(()=>{if(active)setProviderStatus(null);});load();const timer=window.setInterval(load,300000);return()=>{active=false;window.clearInterval(timer);};},[p.hidden]);
 requestRef.current=async(force=false)=>{
  const current=latest.current,key=[current.language,current.kind,current.symbol.toUpperCase(),current.chain||"",current.address||"",current.pair||"",current.timeframe].join("|");
  if(current.hidden||requestLock.current===key||cloudBlocked&&!force)return;
  const controller=new AbortController();activeController.current=controller;requestLock.current=key;setBusy(true);setError("");if(force)setCloudBlocked(false);
  let freshFallback:{candles:Candle[];price:number;indicators:unknown;levels:unknown;flow:unknown;change24h:number;marketData:{fetchedAt:number;candleTime:number;quoteTime:number;quoteSource:string;candleSource:string}}|null=null;
  try{
   let candles:Candle[]=[],livePrice=0,liveChange=0,quoteSource="",candleSource="",quoteTime=0,liveFlow:unknown=null,liveNews:Array<{title:string;source?:string;publishedAt?:string}>=[];
   const frameMs:Record<Frame,number>={"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000,"1w":604800000};
   const inAppCandles=current.candles.filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.close>0);
   const inAppLast=inAppCandles[inAppCandles.length-1],quoteReceivedAt=Number(current.quoteReceivedAt)||0,quoteSourceTime=Number(current.quoteSourceTime)||0,quoteAge=Date.now()-quoteReceivedAt,sourceAge=quoteSourceTime?Date.now()-quoteSourceTime:0,quoteFresh=quoteReceivedAt>0&&quoteAge>=-10000&&quoteAge<=90000&&(!quoteSourceTime||sourceAge>=-10000&&sourceAge<=120000);
   const inAppFresh=inAppCandles.length>=20&&Number.isFinite(current.price)&&current.price>0&&!!inAppLast&&Date.now()-inAppLast.time<=frameMs[current.timeframe]*3&&quoteFresh;
   if(inAppFresh){
    candles=inAppCandles.slice(-60);livePrice=current.price;liveChange=current.change24h;quoteSource=current.quoteSource||(current.language==="en"?"In-app live data":"داده زنده داخل برنامه");candleSource=current.language==="en"?"Fresh in-app candles":"کندل‌های تازه برنامه";quoteTime=quoteSourceTime||quoteReceivedAt;liveFlow=current.flow||null;liveNews=current.news||[];
    if(!liveFlow){liveFlow=current.kind==="cex"?await fetchTradeFlow(current.pair||current.symbol,1).catch(()=>null):current.chain&&current.address?await fetchDexTradeFlow(current.chain,current.address,1).catch(()=>null):null;}
   }else if(current.kind==="cex"){
    const symbol=current.symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");
    const [tickerResponse,candleResponse]=await Promise.all([
     fetch("https://crypto-radar-alerts.love-elshan.workers.dev/api/market/quote?symbol="+encodeURIComponent(symbol)+"&name="+encodeURIComponent(current.name),{cache:"no-store",signal:controller.signal}),
     fetch("https://crypto-radar-alerts.love-elshan.workers.dev/api/market/candles?symbol="+encodeURIComponent(symbol)+"&interval="+encodeURIComponent(current.timeframe)+"&limit=60",{cache:"no-store",signal:controller.signal})
    ]);
    if(!tickerResponse.ok||!candleResponse.ok)throw new Error("دریافت قیمت یا کندل زنده از سرویس چندمنبعی بازار ناموفق بود.");
    const tickerData=await tickerResponse.json(),candleData=await candleResponse.json(),ticker=tickerData?.selected,rows=candleData?.candles;
    livePrice=Number(ticker?.price);const change=Number(ticker?.change24h);liveChange=Number.isFinite(change)?change:current.change24h;
    if(!Number.isFinite(livePrice)||livePrice<=0||!Array.isArray(rows))throw new Error("سرویس چندمنبعی پاسخ معتبر قیمت یا کندل برنگرداند.");
    candles=rows.map((r:any)=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter(x=>[x.time,x.open,x.high,x.low,x.close,x.volume].every(Number.isFinite));
    quoteSource=String(ticker.source||"Worker multi-source CEX");candleSource="Worker Binance / Bybit / KuCoin / Coinbase fallback";quoteTime=Number(ticker.sourceTime||ticker.receivedAt)||0;
    const flow=await fetchTradeFlow(current.symbol,1).catch(()=>null);if(flow)liveFlow=flow;
   }else{
    if(!current.chain||!current.address)throw new Error("شبکه و آدرس قرارداد برای دریافت داده زنده DEX مشخص نیست.");
    const [dexCandles,quote,change,flow]=await Promise.all([
     fetchDexCandles(current.chain,current.pair,current.address,current.timeframe),
     fetchDexQuote(current.chain,current.address),
     fetchDexChange24h(current.chain,current.address),
     fetchDexTradeFlow(current.chain,current.address,1).catch(()=>null)
    ]);
    candles=dexCandles;livePrice=Number(quote?.price);liveChange=change??current.change24h;quoteSource=quote?.source||"DexScreener / GeckoTerminal";candleSource="GeckoTerminal OHLCV";quoteTime=Number(quote?.receivedAt)||0;if(flow)liveFlow=flow;
   }
   if(candles.length<20||!Number.isFinite(livePrice)||livePrice<=0)throw new Error("داده زنده و معتبر کافی برای این دارایی دریافت نشد.");
    if(!Number.isFinite(quoteTime)||quoteTime<=0||Date.now()-quoteTime>120000||quoteTime>Date.now()+10000)throw new Error("آخرین قیمت بازار تازه نیست؛ برای جلوگیری از تحلیل با قیمت قدیمی، داده جدید دریافت کن.");
   candles=candles.slice(-60);
   const analysisFrames=["15m","1h","4h","1d","1w"] as const;
   const multiTimeframeData=(await Promise.all(analysisFrames.map(async timeframe=>{
    try{
     if(timeframe===current.timeframe)return {timeframe,candles:candles.slice(-40)};
     if(current.kind==="cex"){
      const symbol=current.symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");
      const response=await fetch("https://crypto-radar-alerts.love-elshan.workers.dev/api/market/candles?symbol="+encodeURIComponent(symbol)+"&interval="+timeframe+"&limit=40",{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw Error("multi-source candle source unavailable");
      const data=await response.json(),rows=data?.candles;
      const frameCandles=Array.isArray(rows)?rows.map((r:any)=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter((c:Candle)=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)):[];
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
    learningProfile:current.learningProfile&&current.learningProfile.stats.trades>=30?{stats:current.learningProfile.stats,byTimeframe:current.learningProfile.byTimeframe}:null,
    candles:candles.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume})),
    multiTimeframeData:multiTimeframeData.filter(Boolean).map(frame=>({timeframe:frame!.timeframe,candles:frame!.candles.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}))}))
   },controller.signal);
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
  {a?<><div className="aiAnalystSummary"><b>{biasLabel(a.bias,p.language)} · {t("قدرت شواهد","Evidence strength")} {a.confidence}%</b><p>{a.summary}</p>{fallbackNotice&&<small className="aiFallbackNotice">{fallbackNotice}</small>}<small>{result?.provider?result.provider+" · ":""}{result?.model||"AI"} · {t("تحلیل","Analysis")} {result?.generatedAt?new Date(result.generatedAt).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}):""}</small>{result?.marketData&&<small>{t("داده تازه بازار: ","Fresh market data: ")}{result.marketData.quoteSource} · {t("کندل: ","Candles: ")}{result.marketData.candleSource} · {t("دریافت ","Fetched ")}{new Date(result.marketData.fetchedAt).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})} · {t("زمان قیمت ","Quote time ")}{result.marketData.quoteTime?new Date(result.marketData.quoteTime).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}):"—"} · {t("آخرین کندل ","Latest candle ")}{new Date(result.marketData.candleTime).toLocaleTimeString("en-GB-u-ca-gregory-nu-latn",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})}</small>}</div>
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

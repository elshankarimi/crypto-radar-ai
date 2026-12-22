import {useEffect,useRef,useState,type ReactNode} from "react";
import type {Candle} from "./analysis";
import {buildLocalQuantAnalysis,fetchAIAnalysis,fetchAIStatus,type AIAnalysis,type AIStatus} from "./research";
import type {LearningProfile} from "./learning";

type Frame="5m"|"15m"|"1h"|"4h"|"1d"|"1w";
type Props={
 symbol:string;name:string;kind:"cex"|"dex";chain?:string;timeframe:Frame;
 candles:Candle[];price:number;change24h:number;
 indicators:unknown;levels:unknown;
 flow:unknown;news:Array<{title:string;source?:string;publishedAt?:string}>;
 security?:unknown;learningProfile?:LearningProfile;hidden?:boolean;order?:number;controls?:ReactNode;
};
const biasLabel=(bias:AIAnalysis["bias"])=>bias==="bullish"?"🟢 صعودی":bias==="bearish"?"🔴 نزولی / اصلاح":"🟡 خنثی";
export default function AIAnalystPanel(p:Props){
 const [result,setResult]=useState<{analysis:AIAnalysis;model:string;provider?:string;generatedAt:number}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[fallbackNotice,setFallbackNotice]=useState(""),[cloudBlocked,setCloudBlocked]=useState(false),[providerStatus,setProviderStatus]=useState<AIStatus|null>(null);
 const latest=useRef(p),requestLock=useRef<string|null>(null),activeController=useRef<AbortController|null>(null),requestRef=useRef<(force?:boolean)=>Promise<void>>(async()=>{});
 latest.current=p;
 useEffect(()=>{const key=p.symbol+"|"+p.timeframe;activeController.current?.abort();activeController.current=null;requestLock.current=null;setResult(null);setError("");setFallbackNotice("");setCloudBlocked(false);setBusy(false);},[p.symbol,p.timeframe]);
 useEffect(()=>{if(p.hidden)return;let active=true;const load=()=>void fetchAIStatus().then(data=>{if(active)setProviderStatus(data);}).catch(()=>{if(active)setProviderStatus(null);});load();const timer=window.setInterval(load,300000);return()=>{active=false;window.clearInterval(timer);};},[p.hidden]);
 requestRef.current=async(force=false)=>{
  const current=latest.current,key=current.symbol+"|"+current.timeframe;
  if(current.hidden||requestLock.current===key||cloudBlocked&&!force)return;
  if(current.candles.length<20){setError("حداقل ۲۰ کندل بسته برای تحلیل AI لازم است؛ داده نمودار هنوز کامل نشده.");return;}
  const controller=new AbortController();activeController.current=controller;requestLock.current=key;setBusy(true);setError("");if(force)setCloudBlocked(false);
  try{
   const candles=current.candles.slice(-60).map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}));
   const data=await fetchAIAnalysis({
    symbol:current.symbol,name:current.name,market:current.kind==="cex"?"CEX":"DEX",chain:current.chain||"",
    timeframe:current.timeframe,price:current.price,change24h:current.change24h,
    indicators:current.indicators||{},levels:current.levels||null,flow:current.flow||null,
    news:current.news.slice(0,5),security:current.security||null,
    learningProfile:current.learningProfile&&current.learningProfile.stats.trades>=30?{stats:current.learningProfile.stats,byTimeframe:current.learningProfile.byTimeframe}:null,candles
   },controller.signal);
   const latestKey=latest.current.symbol+"|"+latest.current.timeframe;
   if(!controller.signal.aborted&&latestKey===key){setResult(data);setFallbackNotice("");setCloudBlocked(false);}
  }catch(e:any){if(!controller.signal.aborted&&latest.current.symbol+"|"+latest.current.timeframe===key){const message=String(e?.message||"تحلیل هوش مصنوعی در دسترس نیست."),local=buildLocalQuantAnalysis(current.candles,current.price,current.indicators,current.levels,current.flow,current.change24h,current.timeframe);if(local){setResult({analysis:local,model:"Local Quant Engine 1.0",provider:"موتور کمی داخلی · جایگزین محلی",generatedAt:Date.now()});setFallbackNotice("سرویس AI ابری پاسخ نداد؛ این نتیجه با محاسبات کمی داخل برنامه ساخته شده است، نه مدل زبانی. "+(message.includes("free allocation")?"سهمیه رایگان روزانه Cloudflare تمام شده است.":"جزئیات سرویس: "+message.slice(0,180)));setError("");if(message.includes("free allocation")||message.includes("HTTP 503")||message.includes("سرویس‌های هوش مصنوعی"))setCloudBlocked(true);}else setError(message);}}
  finally{if(activeController.current===controller){activeController.current=null;requestLock.current=null;setBusy(false);}}
 };
 // AI inference is deliberately user-initiated. Opening the app, changing panels,
 // refreshing market data, or switching timeframes must never spend model quota.
 // fetchAIStatus above is a lightweight status check and does not run inference.
 const a=result?.analysis;
 return <section data-panel-id="aiAnalyst" className="panel aiAnalystPanel" hidden={p.hidden} style={{order:p.order}}>
  <div className="panelHead"><div><span className="eyebrow">AI QUANT · PREDICTIVE ENSEMBLE</span><h2>تحلیلگر هوش مصنوعی · {p.symbol}</h2></div><div className="aiAnalystControls">{p.controls}<button type="button" className="secondaryButton" onClick={()=>void requestRef.current(true)} disabled={busy||p.candles.length<20}>تحلیل با درخواست من</button><span className={"aiBias "+(a?.bias||"neutral")}>{busy?"در حال تحلیل…":a?biasLabel(a.bias):error?"نیازمند بررسی":"در انتظار داده"}</span></div></div>
  {a?<><div className="aiAnalystSummary"><b>{biasLabel(a.bias)} · قدرت شواهد {a.confidence}٪</b><p>{a.summary}</p>{fallbackNotice&&<small className="aiFallbackNotice">{fallbackNotice}</small>}<small>{result?.provider?result.provider+" · ":""}{result?.model||"AI"} · {result?.generatedAt?new Date(result.generatedAt).toLocaleTimeString("fa-IR"):""}</small></div>
   <div className="aiAnalystGrid">
    <div><b>🟢 عوامل مثبت</b>{(a.bullishFactors||[]).map((x,i)=><small key={"p"+i}>{x}</small>)}</div>
    <div><b>🔴 عوامل منفی</b>{(a.bearishFactors||[]).map((x,i)=><small key={"n"+i}>{x}</small>)}</div>
    <div><b>🎯 محدوده ورود مشروط</b><small>{a.entryZone}</small><b>⛔ ابطال سناریو</b><small>{a.invalidation}</small></div>
    <div><b>📍 اهداف احتمالی</b>{(a.targets||[]).map((x,i)=><small key={i}>{x}</small>)}</div>
   </div>
   {(a.scenarios||[]).length>0&&<div className="aiScenario"><b>سناریوها</b>{(a.scenarios||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   {(a.risks||[]).length>0&&<div className="aiScenario"><b>⚠️ ریسک‌ها</b>{(a.risks||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   <small className="muted">{a.timeHorizon} · {a.disclaimer}</small>
  </>:<><small className="muted">{busy?"در حال ارزیابی ساختار بازار، نقدینگی، مومنتوم پیش‌نگر و هم‌جهتی تایم‌فریم‌ها…":error||"تحلیل AI هنوز آماده نیست."}</small>{providerStatus&&<small className="muted">{providerStatus.providers.length?"موتورهای فعال: "+providerStatus.providers.join(" · "):"هیچ موتور هوش مصنوعی روی Worker پیکربندی نشده است."}</small>}</>}
  <div className="aiScenario"><b>📊 عملکرد واقعی سیگنال‌های ثبت‌شده</b>{p.learningProfile&&p.learningProfile.stats.trades>=30?<><small>{p.learningProfile.stats.trades} معامله بسته · نرخ برد {p.learningProfile.stats.winRate.toFixed(1)}٪ · امید ریاضی {p.learningProfile.stats.expectancyPct.toFixed(2)}٪ · ضریب سود {Number.isFinite(p.learningProfile.stats.profitFactor)?p.learningProfile.stats.profitFactor.toFixed(2):"∞"}</small>{(()=>{const best=Object.entries(p.learningProfile.byTimeframe).filter(([,s])=>s.trades>=30&&s.expectancyPct>0).sort((x,y)=>y[1].expectancyPct-x[1].expectancyPct)[0];return best?<small>بازه تاریخی برتر: {best[0]} · امید ریاضی {best[1].expectancyPct.toFixed(2)}٪</small>:<small>هنوز تایم‌فریم سودده با حداقل ۳۰ نمونه تأیید نشده است.</small>;})()}</>:<small>برای رتبه‌بندی سودآوری، حداقل ۳۰ معامله بسته‌شده لازم است.</small>}</div><small className="aiAnalystFoot">تحلیل پیش‌نگر بر پایه شواهد؛ قدرت شواهد احتمال برد نیست و سود تضمین نمی‌شود.</small>
 </section>;
}

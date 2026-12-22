import {useEffect,useRef,useState,type ReactNode} from "react";
import type {Candle} from "./analysis";
import {fetchAIAnalysis,fetchAIStatus,type AIAnalysis,type AIStatus} from "./research";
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
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0),[providerStatus,setProviderStatus]=useState<AIStatus|null>(null);
 const lastRequest=useRef(0),latest=useRef(p),lastKey=useRef(p.symbol+"|"+p.timeframe);
 latest.current=p;
 useEffect(()=>{if(p.hidden)return;let active=true;const load=()=>void fetchAIStatus().then(data=>{if(active)setProviderStatus(data);}).catch(()=>{if(active)setProviderStatus(null);});load();const timer=window.setInterval(load,300000);return()=>{active=false;window.clearInterval(timer);};},[p.hidden]);
 useEffect(()=>{
  const currentKey=p.symbol+"|"+p.timeframe;if(lastKey.current!==currentKey){lastKey.current=currentKey;setResult(null);setError("");lastRequest.current=0;}
  if(p.hidden){setBusy(false);return;}
  let active=true,inFlight=false;
  const run=async()=>{
   const current=latest.current;
   if(inFlight||Date.now()-lastRequest.current<55000)return;
   if(current.candles.length<20){if(active)setError("حداقل ۲۰ کندل بسته برای تحلیل AI لازم است.");return;}
   inFlight=true;lastRequest.current=Date.now();setBusy(true);setError("");
   try{
    const candles=current.candles.slice(-60).map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}));
    const data=await fetchAIAnalysis({
     symbol:current.symbol,name:current.name,market:current.kind==="cex"?"CEX":"DEX",chain:current.chain||"",
     timeframe:current.timeframe,price:current.price,change24h:current.change24h,
     indicators:current.indicators||{},levels:current.levels||null,flow:current.flow||null,
     news:current.news.slice(0,5),security:current.security||null,learningProfile:current.learningProfile&&current.learningProfile.stats.trades>=30?{stats:current.learningProfile.stats,byTimeframe:current.learningProfile.byTimeframe}:null,candles
    });
    if(active)setResult(data);
   }catch(e:any){if(active)setError(String(e?.message||"تحلیل هوش مصنوعی در دسترس نیست."));}
   finally{inFlight=false;if(active)setBusy(false);}
  };
  void run();
  const timer=window.setInterval(()=>void run(),300000);
  return()=>{active=false;window.clearInterval(timer);};
 },[p.symbol,p.kind,p.chain,p.timeframe,p.candles.length,p.hidden,retry]);
 const a=result?.analysis;
 const retryNow=()=>{lastRequest.current=0;setRetry(v=>v+1);};
 return <section data-panel-id="aiAnalyst" className="panel aiAnalystPanel" hidden={p.hidden} style={{order:p.order}}>
  <div className="panelHead"><div><span className="eyebrow">AI QUANT · DISCRETIONARY ENSEMBLE</span><h2>تحلیلگر هوش مصنوعی · {p.symbol}</h2></div><div className="aiAnalystControls">{p.controls}<button type="button" className="secondaryButton" onClick={retryNow} disabled={busy}>↻ تحلیل مجدد</button><span className={"aiBias "+(a?.bias||"neutral")}>{busy?"در حال تحلیل…":a?biasLabel(a.bias):error?"نیازمند بررسی":"در انتظار داده"}</span></div></div>
  {a?<><div className="aiAnalystSummary"><b>{biasLabel(a.bias)} · شواهد {a.confidence}٪</b><p>{a.summary}</p><small>{result?.provider?result.provider+" · ":""}{result?.model||"AI"} · {result?.generatedAt?new Date(result.generatedAt).toLocaleTimeString("fa-IR"):""}</small></div>
   <div className="aiAnalystGrid">
    <div><b>🟢 عوامل مثبت</b>{(a.bullishFactors||[]).map((x,i)=><small key={"p"+i}>{x}</small>)}</div>
    <div><b>🔴 عوامل منفی</b>{(a.bearishFactors||[]).map((x,i)=><small key={"n"+i}>{x}</small>)}</div>
    <div><b>🎯 محدوده ورود مشروط</b><small>{a.entryZone}</small><b>⛔ ابطال سناریو</b><small>{a.invalidation}</small></div>
    <div><b>📍 اهداف احتمالی</b>{(a.targets||[]).map((x,i)=><small key={i}>{x}</small>)}</div>
   </div>
   {(a.scenarios||[]).length>0&&<div className="aiScenario"><b>سناریوها</b>{(a.scenarios||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   {(a.risks||[]).length>0&&<div className="aiScenario"><b>⚠️ ریسک‌ها</b>{(a.risks||[]).map((x,i)=><small key={i}>• {x}</small>)}</div>}
   <small className="muted">{a.timeHorizon} · {a.disclaimer}</small>
  </>:<><small className="muted">{busy?"در حال ارزیابی ساختار بازار، نقدینگی، حجم و هم‌جهتی تایم‌فریم‌ها…":error||"تحلیل AI هنوز آماده نیست."}</small>{providerStatus&&<small className="muted">{providerStatus.providers.length?"موتورهای فعال: "+providerStatus.providers.join(" · "):"هیچ موتور هوش مصنوعی روی Worker پیکربندی نشده است."}</small>}</>}
  <div className="aiScenario"><b>📊 عملکرد واقعی سیگنال‌های ثبت‌شده</b>{p.learningProfile&&p.learningProfile.stats.trades>=30?<><small>{p.learningProfile.stats.trades} معامله بسته · نرخ برد {p.learningProfile.stats.winRate.toFixed(1)}٪ · امید ریاضی {p.learningProfile.stats.expectancyPct.toFixed(2)}٪ · ضریب سود {Number.isFinite(p.learningProfile.stats.profitFactor)?p.learningProfile.stats.profitFactor.toFixed(2):"∞"}</small>{(()=>{const best=Object.entries(p.learningProfile.byTimeframe).filter(([,s])=>s.trades>=30&&s.expectancyPct>0).sort((x,y)=>y[1].expectancyPct-x[1].expectancyPct)[0];return best?<small>بازه تاریخی برتر: {best[0]} · امید ریاضی {best[1].expectancyPct.toFixed(2)}٪</small>:<small>هنوز تایم‌فریم سودده با حداقل ۳۰ نمونه تأیید نشده است.</small>;})()}</>:<small>برای رتبه‌بندی سودآوری، حداقل ۳۰ معامله بسته‌شده لازم است.</small>}</div><small className="aiAnalystFoot">چارچوب AI کمّی و تحلیل‌گر حرفه‌ای؛ بدون ادعای سود تضمینی. قدرت شواهد، احتمال برد نیست.</small>
 </section>;
}

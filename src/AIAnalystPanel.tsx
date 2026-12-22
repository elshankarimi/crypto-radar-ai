import {useEffect,useRef,useState,type ReactNode} from "react";
import type {Candle} from "./analysis";
import {fetchAIAnalysis,type AIAnalysis} from "./research";

type Frame="5m"|"15m"|"1h"|"4h"|"1d"|"1w";
type Props={
 symbol:string;name:string;kind:"cex"|"dex";chain?:string;timeframe:Frame;
 candles:Candle[];price:number;change24h:number;
 indicators:Record<string,unknown>|null;levels:Record<string,unknown>|null;
 flow:Record<string,unknown>|null;news:Array<{title:string;source?:string;publishedAt?:string}>;
 security?:Record<string,unknown>|null;hidden?:boolean;order?:number;controls?:ReactNode;
};
const biasLabel=(bias:AIAnalysis["bias"])=>bias==="bullish"?"🟢 صعودی":bias==="bearish"?"🔴 نزولی / اصلاح":"🟡 خنثی";
export default function AIAnalystPanel(p:Props){
 const [result,setResult]=useState<{analysis:AIAnalysis;model:string;generatedAt:number}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const lastRequest=useRef(0);
 useEffect(()=>{
  if(p.hidden)return;
  let active=true,inFlight=false;
  const run=async()=>{
   if(inFlight||Date.now()-lastRequest.current<55000)return;
   if(p.candles.length<20){setError("حداقل ۲۰ کندل بسته برای تحلیل AI لازم است.");return;}
   inFlight=true;lastRequest.current=Date.now();setBusy(true);setError("");
   try{
    const candles=p.candles.slice(-60).map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}));
    const data=await fetchAIAnalysis({
     symbol:p.symbol,name:p.name,market:p.kind==="cex"?"CEX":"DEX",chain:p.chain||"",
     timeframe:p.timeframe,price:p.price,change24h:p.change24h,
     indicators:p.indicators||{},levels:p.levels||null,flow:p.flow||null,
     news:p.news.slice(0,5),security:p.security||null,candles
    });
    if(active)setResult(data);
   }catch(e:any){if(active)setError(String(e?.message||"تحلیل هوش مصنوعی در دسترس نیست."));}
   finally{inFlight=false;if(active)setBusy(false);}
  };
  void run();
  const timer=window.setInterval(()=>void run(),300000);
  return()=>{active=false;window.clearInterval(timer);};
 },[p.symbol,p.name,p.kind,p.chain,p.timeframe,p.candles.length,p.candles[p.candles.length-1]?.time,p.candles[p.candles.length-1]?.close,p.price,p.change24h,p.hidden]);
 const a=result?.analysis;
 return <section data-panel-id="aiAnalyst" className="panel aiAnalystPanel" hidden={p.hidden} style={{order:p.order}}>
  <div className="panelHead"><div><span className="eyebrow">AI QUANT · DISCRETIONARY ENSEMBLE</span><h2>تحلیلگر هوش مصنوعی · {p.symbol}</h2></div><div className="aiAnalystControls">{p.controls}<span className={"aiBias "+(a?.bias||"neutral")}>{busy?"در حال تحلیل…":a?biasLabel(a.bias):"در انتظار داده"}</span></div></div>
  {a?<><div className="aiAnalystSummary"><b>{biasLabel(a.bias)} · شواهد {a.confidence}٪</b><p>{a.summary}</p><small>{result?.model||"AI"} · {result?.generatedAt?new Date(result.generatedAt).toLocaleTimeString("fa-IR"):""}</small></div>
   <div className="aiAnalystGrid">
    <div><b>🟢 عوامل مثبت</b>{a.bullishFactors.map((x,i)=><small key={"p"+i}>{x}</small>)}</div>
    <div><b>🔴 عوامل منفی</b>{a.bearishFactors.map((x,i)=><small key={"n"+i}>{x}</small>)}</div>
    <div><b>🎯 محدوده ورود مشروط</b><small>{a.entryZone}</small><b>⛔ ابطال سناریو</b><small>{a.invalidation}</small></div>
    <div><b>📍 اهداف احتمالی</b>{a.targets.map((x,i)=><small key={i}>{x}</small>)}</div>
   </div>
   {a.scenarios.length>0&&<div className="aiScenario"><b>سناریوها</b>{a.scenarios.map((x,i)=><small key={i}>• {x}</small>)}</div>}
   {a.risks.length>0&&<div className="aiScenario"><b>⚠️ ریسک‌ها</b>{a.risks.map((x,i)=><small key={i}>• {x}</small>)}</div>}
   <small className="muted">{a.timeHorizon} · {a.disclaimer}</small>
  </>:<small className="muted">{busy?"در حال ارزیابی ساختار بازار، نقدینگی، حجم و هم‌جهتی تایم‌فریم‌ها…":error||"تحلیل AI هنوز آماده نیست."}</small>}
  <small className="aiAnalystFoot">چارچوب AI کمّی و تحلیل‌گر حرفه‌ای؛ بدون ادعای سود تضمینی. قدرت شواهد، احتمال برد نیست.</small>
 </section>;
}

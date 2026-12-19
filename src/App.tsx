import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bell, BellRing, BookmarkPlus, Check, CircleAlert, Clock3, Gauge, LineChart, Plus, RefreshCw, Search, ShieldCheck, Signal, Trash2, Wifi, X } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { analyze, riskLevels, type Candle, type IndicatorSnapshot } from "./analysis";

type Ticker={symbol:string;price:number;change:number;high:number;low:number;volume:number};
const DEFAULT=["BTCUSDT","ETHUSDT","SOLUSDT","SUIUSDT","BNBUSDT","XRPUSDT"];
const INTERVALS=["15m","1h","4h","1d"] as const;
type Interval=typeof INTERVALS[number];
const fmt=(n:number)=>n>=1000?n.toLocaleString("en-US",{maximumFractionDigits:2}):n.toLocaleString("en-US",{maximumFractionDigits:6});
const money=(n:number)=>"$"+fmt(n);
function parseCandles(rows:unknown):Candle[]{return (rows as unknown[][]).map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));}
export default function App(){
 const [watch,setWatch]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("cra-watch")||"null")||DEFAULT;}catch{return DEFAULT;}});
 const [tickers,setTickers]=useState<Record<string,Ticker>>({});
 const [selected,setSelected]=useState("BTCUSDT"),[interval,setInterval]=useState<Interval>("1h");
 const [candles,setCandles]=useState<Candle[]>([]),[query,setQuery]=useState(""),[newSymbol,setNewSymbol]=useState("");
 const [status,setStatus]=useState<"connecting"|"live"|"offline">("connecting"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [notify,setNotify]=useState(false),[alerts,setAlerts]=useState<string[]>([]);
 const socket=useRef<WebSocket|null>(null);
 useEffect(()=>{localStorage.setItem("cra-watch",JSON.stringify(watch));},[watch]);
 useEffect(()=>{
  let stopped=false,retry:number|undefined;
  const connect=()=>{if(stopped)return;setStatus("connecting");const ws=new WebSocket("wss://stream.binance.com:9443/ws/!ticker@arr");socket.current=ws;
   ws.onopen=()=>setStatus("live");ws.onmessage=e=>{try{const rows=JSON.parse(e.data) as Array<{s:string;c:string;P:string;h:string;l:string;q:string}>;setTickers(prev=>{const next={...prev};for(const r of rows)if(watch.includes(r.s))next[r.s]={symbol:r.s,price:+r.c,change:+r.P,high:+r.h,low:+r.l,volume:+r.q};return next;});}catch{/* malformed stream frame */}};
   ws.onerror=()=>setStatus("offline");ws.onclose=()=>{setStatus("offline");if(!stopped)retry=window.setTimeout(connect,2500);};
  };connect();return()=>{stopped=true;if(retry)clearTimeout(retry);socket.current?.close();};
 },[watch]);
 useEffect(()=>{let active=true;setBusy(true);setError("");fetch(`https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(selected)}&interval=${interval}&limit=200`,{headers:{Accept:"application/json"}}).then(r=>{if(!r.ok)throw new Error("دریافت کندل از بایننس ناموفق بود");return r.json();}).then(rows=>{if(active)setCandles(parseCandles(rows));}).catch(e=>{if(active){setError(e.message||"خطای شبکه");setCandles([]);}}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[selected,interval]);
 const analysis=useMemo(()=>analyze(candles),[candles]);
 const current=tickers[selected],last=candles[candles.length-1],levels=analysis&&last&&analysis.bias!=="neutral"?riskLevels(last.close,analysis.atr,analysis.bias):null;
 const filtered=watch.filter(s=>s.toLowerCase().includes(query.toLowerCase()));
 const add=()=>{const s=newSymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g,"");if(!/^[A-Z0-9]{2,15}USDT$/.test(s)||watch.includes(s)){setError("نماد را به‌شکل BTCUSDT وارد کن.");return;}setWatch(v=>[...v,s]);setSelected(s);setNewSymbol("");};
 const remove=(s:string)=>{setWatch(v=>v.filter(x=>x!==s));if(selected===s)setSelected(watch.find(x=>x!==s)||"BTCUSDT");};
 const enableAlerts=async()=>{if(!("Notification"in window)){setError("مرورگر از اعلان پشتیبانی نمی‌کند.");return;}const p=await Notification.requestPermission();setNotify(p==="granted");};
 const saveAlert=()=>{if(!analysis)return;setAlerts(v=>[...v.slice(-19),`${selected} · ${analysis.bias==="bullish"?"تمایل صعودی":analysis.bias==="bearish"?"تمایل نزولی":"خنثی"} · ${new Date().toLocaleTimeString("fa-IR")}`]);if(notify&&"Notification"in window)new Notification("Crypto Radar AI",{body:`تحلیل ${selected}: ${analysis.bias}`});};
 const biasText=analysis?.bias==="bullish"?"تمایل صعودی":analysis?.bias==="bearish"?"تمایل نزولی":"خنثی";
 return <main className="shell">
  <header className="topbar"><div className="brand"><div className="brandIcon"><Activity size={22}/></div><div><b>Crypto Radar <em>AI</em></b><small>پایش و تحلیل بازار رمزارزها</small></div></div><div className="topActions"><span className={`connection ${status}`}><i/>{status==="live"?"اتصال زنده":status==="connecting"?"در حال اتصال":"اتصال قطع است"}</span><button className="iconBtn" onClick={enableAlerts} title="فعال‌سازی اعلان"><Bell size={17}/></button></div></header>
  <section className="intro"><div><span className="eyebrow">MARKET INTELLIGENCE</span><h1>رادار بازار</h1><p>داده زنده، تحلیل تکنیکال و مدیریت واچ‌لیست در یک نگاه.</p></div><div className="updated"><Wifi size={15}/> منبع قیمت: Binance Spot</div></section>
  <section className="marketGrid">{["BTCUSDT","ETHUSDT","SOLUSDT","SUIUSDT"].map(s=>{const t=tickers[s];return <button key={s} onClick={()=>{if(!watch.includes(s))setWatch(v=>[...v,s]);setSelected(s);}} className={`marketCard ${selected===s?"active":""}`}><span>{s.replace("USDT","")} <small>/ USDT</small></span><strong>{t?money(t.price):"—"}</strong><b className={t&&t.change>=0?"up":"down"}>{t?(t.change>=0?"+":"")+t.change.toFixed(2)+"%":"در انتظار داده"}</b></button>;})}</section>
  <section className="contentGrid"><div className="panel chartPanel"><div className="panelHead"><div><span className="eyebrow">PRICE & TECHNICALS</span><h2>{selected.replace("USDT","")} <small>/ USDT</small></h2></div><span className="liveTag"><Signal size={13}/> LIVE</span></div>
   <div className="bigPrice">{current?money(current.price):last?money(last.close):"—"}</div><div className={current&&current.change>=0?"change up":"change down"}>{current?(current.change>=0?"+":"")+current.change.toFixed(2)+"% · ۲۴ ساعت":"قیمت زنده در حال دریافت است"}</div>
   <div className="intervals">{INTERVALS.map(v=><button key={v} onClick={()=>setInterval(v)} className={interval===v?"chosen":""}>{v}</button>)}</div>
   <div className="chart">{candles.length>1?<ResponsiveContainer width="100%" height="100%"><AreaChart data={candles}><defs><linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38d6a5" stopOpacity={.26}/><stop offset="100%" stopColor="#38d6a5" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#202b3d" strokeDasharray="3 3"/><XAxis dataKey="time" tick={false}/><YAxis orientation="right" domain={["auto","auto"]} tick={{fill:"#78869c",fontSize:10}} tickFormatter={v=>fmt(Number(v))} width={74}/><Tooltip labelFormatter={v=>new Date(Number(v)).toLocaleString("fa-IR")} formatter={v=>[money(Number(v)),"قیمت"]}/><Area type="monotone" dataKey="close" stroke="#38d6a5" strokeWidth={2} fill="url(#priceFill)" dot={false}/></AreaChart></ResponsiveContainer>:<div className="chartEmpty">{busy?"در حال بارگذاری نمودار…":error||"داده نمودار موجود نیست"}</div>}</div>
   <div className="stats"><div><small>بیشترین ۲۴ساعت</small><b>{current?money(current.high):"—"}</b></div><div><small>کمترین ۲۴ساعت</small><b>{current?money(current.low):"—"}</b></div><div><small>حجم ۲۴ساعت</small><b>{current?money(current.volume):"—"}</b></div></div>
  </div>
  <aside className="panel watchPanel"><div className="panelHead"><h2>واچ‌لیست</h2><BookmarkPlus size={18}/></div><label className="search"><Search size={16}/><input aria-label="جستجوی نماد" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجوی نماد…"/></label>{filtered.map(s=>{const t=tickers[s];return <div className={`watchRow ${selected===s?"chosen":""}`} key={s}><button className="watchSelect" onClick={()=>setSelected(s)}><span className="coin">{s.slice(0,1)}</span><span className="coinName"><b>{s.replace("USDT","")}</b><small>USDT</small></span><span className="coinPrice">{t?money(t.price):"—"}<small className={t&&t.change>=0?"up":"down"}>{t?(t.change>=0?"+":"")+t.change.toFixed(2)+"%":"—"}</small></span></button><button className="remove" aria-label={`حذف ${s}`} onClick={()=>remove(s)}><X size={14}/></button></div>;})}
   <div className="addRow"><input aria-label="نماد جدید" value={newSymbol} onChange={e=>setNewSymbol(e.target.value)} onKeyDown={e=>e.key==="Enter"&&add()} placeholder="مثلاً ADAUSDT"/><button onClick={add}><Plus size={15}/> افزودن</button></div>
  </aside></section>
  <section className="panel analysis"><div className="panelHead"><div><span className="eyebrow">TECHNICAL ANALYSIS</span><h2>تحلیل چندتایم‌فریمی · {selected.replace("USDT","")}</h2></div><span className={`signalBadge ${analysis?.bias||"neutral"}`}>{analysis?biasText:"در حال تحلیل"}</span></div>
   {analysis?<><div className="insightGrid"><div className="insight"><span>RSI (14)</span><b className={analysis.rsi>=70?"down":analysis.rsi<=30?"up":""}>{analysis.rsi.toFixed(1)}</b><small>{analysis.rsi>=70?"اشباع خرید":analysis.rsi<=30?"اشباع فروش":"محدوده میانی"}</small></div><div className="insight"><span>EMA 20 / 50</span><b>{analysis.ema20>analysis.ema50?"صعودی":"نزولی"}</b><small>{money(analysis.ema20)} / {money(analysis.ema50)}</small></div><div className="insight"><span>MACD</span><b className={analysis.histogram>=0?"up":"down"}>{analysis.histogram.toFixed(4)}</b><small>هیستوگرام MACD</small></div><div className="insight"><span>ATR (14)</span><b>{fmt(analysis.atr)}</b><small>میانگین دامنه واقعی</small></div><div className="insight"><span>امتیاز جهت‌گیری</span><b>{analysis.score} / 4</b><small>مدل قاعده‌محور؛ نه پیش‌بینی قطعی</small></div></div><ul className="notes">{analysis.notes.map(n=><li key={n}>{n}</li>)}</ul>{levels&&<div className="riskLevels"><div><small>حد ضرر نمونه</small><b>{money(levels.stop)}</b></div><div><small>هدف اول نمونه</small><b>{money(levels.target1)}</b></div><div><small>هدف دوم نمونه</small><b>{money(levels.target2)}</b></div></div>}<div className="analysisActions"><button onClick={saveAlert}><BellRing size={15}/> ثبت هشدار تحلیلی</button><span>قدرت سیگنال: {Math.abs(analysis.score)<=1?"ضعیف":Math.abs(analysis.score)===2?"متوسط":"قوی"}</span></div></>:<p className="muted">{busy?"در حال دریافت کندل‌ها…":error||"برای تحلیل، حداقل ۶۰ کندل لازم است."}</p>}
   <p className="disclaimer"><ShieldCheck size={15}/> تحلیل الگوریتمی و آموزشی است؛ سیگنال قطعی یا توصیه مالی نیست. سطوح حدضرر و هدف صرفاً محاسبات ATR هستند.</p>
  </section>
  <section className="panel history"><div className="panelHead"><h2>هشدارهای ثبت‌شده</h2><Clock3 size={17}/></div>{alerts.length?alerts.slice().reverse().map((a,i)=><div className="alertItem" key={i}>{a}</div>):<p className="muted">هنوز هشداری ثبت نشده است.</p>}</section>
  <footer><span>Crypto Radar AI · نسخه 0.2.0</span><span><RefreshCw size={13}/> Binance Public API · بدون دسترسی معاملاتی</span></footer>
 </main>;
}

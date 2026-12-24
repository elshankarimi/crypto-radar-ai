import {useEffect,useState,type ReactNode} from "react";
import {fetchMarket} from "./network";
import {backtestEnsemble,type Candle,type BacktestSummary} from "./analysis";
import {analyzeLIT,backtestLIT,type LitResult} from "./lit";
import {fetchDexCandles} from "./marketData";
import "./lit.css";
type Frame="5m"|"15m"|"1h"|"4h"|"1d"|"1w"|"1M";type Props={symbol:string;kind:"cex"|"dex";chain?:string;pair?:string;address?:string;hidden?:boolean;coreBias:"bullish"|"bearish"|"neutral";order?:number;controls?:ReactNode;onPriorityChange?:(priority:"LIT"|"Quant"|"none")=>void};
const frameMs:Record<Frame,number>={"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000,"1w":604800000,"1M":2592000000};
function isClosed(c:Candle,frame:Frame){if(frame==="1M"){const end=new Date(c.time);end.setUTCMonth(end.getUTCMonth()+1);return end.getTime()<=Date.now();}return c.time+frameMs[frame]<=Date.now();}
function parse(rows:unknown):Candle[]{if(!Array.isArray(rows))return [];return (rows as unknown[][]).map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)).sort((a,b)=>a.time-b.time);}
async function loadCexFallbackCandles(base:string,pair:string,frame:Frame):Promise<Candle[]>{
 const bybitInterval:Record<Frame,string>={"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D","1w":"W","1M":"M"};
 try{
  const response=await fetchMarket("https://api.bybit.com/v5/market/kline?category=spot&symbol="+encodeURIComponent(pair)+"&interval="+bybitInterval[frame]+"&limit=500",{cache:"no-store"});
  if(response.ok){const data=await response.json(),rows=data?.result?.list;if(Array.isArray(rows)&&rows.length){const candles=rows.map((r:unknown[])=>[Number(r[0]),Number(r[1]),Number(r[2]),Number(r[3]),Number(r[4]),Number(r[5])]).sort((a:number[],b:number[])=>a[0]-b[0]);const valid=parse(candles).filter(c=>isClosed(c,frame));if(valid.length>=60)return valid;}}
 }catch{}
 const kucoinInterval:Record<Frame,string>={"5m":"5min","15m":"15min","1h":"1hour","4h":"4hour","1d":"1day","1w":"1week","1M":"1month"};
 try{
  const quote=pair.endsWith("USDC")?"USDC":pair.endsWith("USD")?"USD":"USDT",kuPair=base+"-"+quote;
  const response=await fetchMarket("https://api.kucoin.com/api/v1/market/candles?symbol="+encodeURIComponent(kuPair)+"&type="+kucoinInterval[frame],{cache:"no-store"});
  if(response.ok){const data=await response.json(),rows=data?.data;if(Array.isArray(rows)&&rows.length){const candles=rows.map((r:unknown[])=>[Number(r[0])*1000,Number(r[1]),Number(r[3]),Number(r[4]),Number(r[2]),Number(r[5])]).sort((a:number[],b:number[])=>a[0]-b[0]);const valid=parse(candles).filter(c=>isClosed(c,frame));if(valid.length>=60)return valid;}}
 }catch{}
 if(frame!=="1w"&&frame!=="1M"){
  try{
   const granularity:Record<string,string>={"5m":"300","15m":"900","1h":"3600","4h":"21600","1d":"86400"};
   const product=base+"-USD";
   const response=await fetchMarket("https://api.exchange.coinbase.com/products/"+encodeURIComponent(product)+"/candles?granularity="+granularity[frame],{cache:"no-store"});
   if(response.ok){const rows=await response.json();if(Array.isArray(rows)&&rows.length){const candles=rows.map((r:unknown[])=>[Number(r[0])*1000,Number(r[3]),Number(r[2]),Number(r[1]),Number(r[4]),Number(r[5])]).sort((a:number[],b:number[])=>a[0]-b[0]);const valid=parse(candles).filter(c=>isClosed(c,frame));if(valid.length>=60)return valid;}}
  }catch{}
 }
 return [];
}
async function loadFrame(p:Props,frame:Frame):Promise<Candle[]>{
 if(p.kind==="dex"){if(!p.chain||!p.address)throw Error("شناسه شبکه یا قرارداد DEX موجود نیست.");return (await fetchDexCandles(p.chain,p.pair,p.address,frame)).filter(c=>isClosed(c,frame));}
 const base=p.symbol.toUpperCase().replace(/(USDT|USDC|USD)$/,""),pair=p.pair?p.pair.toUpperCase().replace(/[-_/]/g,""):p.symbol.toUpperCase().endsWith("USDT")||p.symbol.toUpperCase().endsWith("USDC")?p.symbol.toUpperCase():p.symbol.toUpperCase()+"USDT";
 try{const r=await fetchMarket("https://api.binance.com/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval="+frame+"&limit=500",{cache:"no-store"});if(r.ok){const rows=await r.json();if(Array.isArray(rows)&&rows.length){const valid=parse(rows).filter(c=>isClosed(c,frame));if(valid.length>=60)return valid;}}}catch{}
 const directFallback=await loadCexFallbackCandles(base,pair,frame);if(directFallback.length>=60)return directFallback;
 const fallback=await fetch("https://crypto-radar-alerts.love-elshan.workers.dev/api/market/candles?symbol="+encodeURIComponent(base)+"&interval="+frame+"&limit=500",{cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(!fallback.ok)throw Error("منابع مستقیم Binance، Bybit، KuCoin و Coinbase و سرور جایگزین در دسترس نیستند.");
 const data=await fallback.json();if(!Array.isArray(data.candles)||!data.candles.length)throw Error("کندل کافی در منابع جایگزین موجود نیست.");
 const candles=parse(data.candles).filter(c=>isClosed(c,frame));if(candles.length<60)throw Error("کمتر از ۶۰ کندل بسته از منابع بازار دریافت شد.");return candles;
}
type PerformanceComparison={lit:BacktestSummary;quant:BacktestSummary;winner:"LIT"|"Quant"|"none"};
function chooseWinner(p:PerformanceComparison):PerformanceComparison["winner"]{
 const valid=(x:BacktestSummary)=>x.trades*x.winRate/100>=20&&x.averageReturn>0&&x.profitFactor>1.05;
 const l=valid(p.lit),q=valid(p.quant);if(l&&!q)return "LIT";if(q&&!l)return "Quant";if(!l&&!q)return "none";
 return p.lit.averageReturn>p.quant.averageReturn?"LIT":p.quant.averageReturn>p.lit.averageReturn?"Quant":p.lit.profitFactor>=p.quant.profitFactor?"LIT":"Quant";
}
function performanceText(name:string,x:BacktestSummary){return name+": "+x.trades+" معامله · برد "+x.winRate.toFixed(1)+"٪ · PF "+(Number.isFinite(x.profitFactor)?x.profitFactor.toFixed(2):"∞")+" · میانگین خالص "+x.averageReturn.toFixed(3)+"٪";}
function FrameCard({frame,result,error,busy}:{frame:Frame;result:LitResult|null;error:string;busy:boolean}){const bias=result?.bias,verdict=busy?"در حال بررسی":result?.setup==="confirmed"&&bias==="bullish"?"خرید":result?.setup==="confirmed"&&bias==="bearish"?"فروش":result?.setup==="watch"?"انتظار":"خنثی",tone=busy||result?.setup==="watch"?"waiting":verdict==="خرید"?"bullish":verdict==="فروش"?"bearish":"neutral";return <div className="litFrame"><div className="litFrameHead"><b>{frame==="5m"?"۵ دقیقه":frame==="15m"?"۱۵ دقیقه":frame==="1h"?"۱ ساعت":frame==="4h"?"۴ ساعت":frame==="1d"?"روزانه":frame==="1w"?"هفتگی":"ماهانه"}</b><span className={"litVerdict "+tone}>{verdict}</span><span className={"litBadge "+(busy?"waiting":bias||"neutral")}>{busy?"…":bias==="bullish"?"ساختار صعودی":bias==="bearish"?"ساختار نزولی":"ساختار خنثی"}</span></div>{error&&<small className="litError">{error}</small>}</div>;}
export default function LitAnalysisPanel(props:Props){const [rows,setRows]=useState<Array<{frame:Frame;result:LitResult|null;error:string;busy:boolean;performance:PerformanceComparison|null}>>([]);useEffect(()=>{if(props.hidden){setRows([]);return;}let active=true;const frames:Frame[]=["5m","15m","1h","4h","1d","1w","1M"];const load=()=>{setRows(prev=>prev.length?prev.map(x=>({...x,busy:true,error:""})):frames.map(frame=>({frame,result:null,error:"",busy:true,performance:null})));void Promise.all(frames.map(async frame=>{try{const candles=await loadFrame(props,frame),result=analyzeLIT(candles);let performance:PerformanceComparison|null=null;if(frame==="1h"){const comparison={lit:backtestLIT(candles),quant:backtestEnsemble(candles),winner:"none" as const};performance={...comparison,winner:chooseWinner(comparison)};}return {frame,result,error:result?"":"داده کافی یا ساختار معتبر در دسترس نیست.",busy:false,performance};}catch(e:any){return {frame,result:null,error:e?.message||"دریافت کندل ناموفق بود.",busy:false,performance:null};}})).then(next=>{if(active)setRows(next);});};load();const timer=window.setInterval(load,300000);return()=>{active=false;window.clearInterval(timer);};},[props.symbol,props.kind,props.chain,props.pair,props.address,props.hidden]);const confirmed=rows.filter(x=>x.result?.setup==="confirmed"),performance=rows.find(x=>x.frame==="1h")?.performance,priority=performance?.winner==="LIT"?"اولویت: LIT":performance?.winner==="Quant"?"اولویت: تحلیل ترکیبی":"اولویت سودده هنوز تأیید نشده",fused:LitResult["bias"]=confirmed.length>=2&&confirmed.every(x=>x.result?.bias===confirmed[0].result?.bias)?confirmed[0].result!.bias:"neutral",fusion=props.coreBias!=="neutral"&&fused!=="neutral"?(props.coreBias===fused?"هم‌جهتی تحلیل تکنیکال و LIT":"تعارض تحلیل تکنیکال و LIT · فعلاً انتظار"):"برای جمع‌بندی ترکیبی، هر دو موتور باید جهت معتبر داشته باشند";useEffect(()=>{props.onPriorityChange?.(performance?.winner||"none");},[performance?.winner,props.onPriorityChange]);return <section data-panel-id="lit" className="panel litPanel" hidden={props.hidden} style={{order:props.order}}><div className="panelHead litHead"><div className="litTitleRow"><span className="litBrand">LIT</span><h2>{props.symbol}</h2></div><div className="litPanelControls">{props.controls}<span className="litBadge">{priority}</span><span className={"litBadge "+fused}>{rows.some(x=>x.busy)?"در حال تحلیل":fused==="bullish"?"هم‌جهتی صعودی":fused==="bearish"?"هم‌جهتی نزولی":"بدون تأیید چندتایم‌فریمی"}</span></div></div><div className="litFrames">{(["15m","1h","4h"] as Frame[]).map(frame=><FrameCard key={frame} {...(rows.find(x=>x.frame===frame)||{frame,result:null,error:"",busy:true})}/>)}</div></section>;}

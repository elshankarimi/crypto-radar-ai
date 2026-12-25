import type { Candle, BacktestSummary } from "./analysis.ts";
export type LitBias = "bullish" | "bearish" | "neutral";
export type LitResult = {bias:LitBias;setup:"confirmed"|"watch"|"none";score:number;close:number;rangeHigh:number;rangeLow:number;equilibrium:number;zone:"premium"|"discount"|"equilibrium";sweep:string;structure:string;inducement:string;orderBlock:string;invalidation:number|null;candles:number;updatedAt:number;notes:string[]};
type Pivot={index:number;price:number};
const fmt=(v:number)=>Number.isFinite(v)?v.toPrecision(7):"—";
function cleanCandles(input:Candle[]):Candle[]{
 const byTime=new Map<number,Candle>();
 for(const c of input){
  if(![c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite))continue;
  if(c.time<0||c.open<=0||c.high<=0||c.low<=0||c.close<=0||c.volume<0)continue;
  if(c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close,c.high))continue;
  byTime.set(c.time,c);
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time);
}
/** Out-of-sample walk-forward test. Each signal uses only candles before entry. */
export function backtestLIT(candles:Candle[],costPct=0.15):BacktestSummary{
 const rows=cleanCandles(candles),safeCost=Number.isFinite(costPct)&&costPct>=0?costPct:0.15;
 const returns:number[]=[],testStart=Math.max(60,Math.floor(rows.length*.7));
 for(let i=testStart;i<rows.length-3;i+=3){
  const snapshot=analyzeLIT(rows.slice(0,i));
  if(!snapshot||snapshot.setup!=="confirmed"||snapshot.bias==="neutral")continue;
  const entry=rows[i].open,exit=rows[i+3].close;
  if(!Number.isFinite(entry)||entry<=0||!Number.isFinite(exit))continue;
  const gross=((exit-entry)/entry)*(snapshot.bias==="bearish"?-1:1)*100;
  returns.push(gross-safeCost);
 }
 const wins=returns.filter(x=>x>0),losses=returns.filter(x=>x<0),grossWin=wins.reduce((a,x)=>a+x,0),grossLoss=Math.abs(losses.reduce((a,x)=>a+x,0));
 let equity=1,peak=1,maxDrawdown=0;
 for(const value of returns){equity*=Math.max(.000001,1+value/100);peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak*100);}
 return {trades:returns.length,winningTrades:wins.length,winRate:returns.length?wins.length/returns.length*100:0,averageReturn:returns.length?returns.reduce((a,x)=>a+x,0)/returns.length:0,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,sampleCandles:rows.length,testCandles:Math.max(0,rows.length-testStart),maxDrawdown,costPct:safeCost};
}

export function analyzeLIT(input:Candle[]):LitResult|null{
 const candles=cleanCandles(input);
 if(candles.length<60)return null;
 const end=candles.length-1,left=3,right=2,highs:Pivot[]=[],lows:Pivot[]=[];
 for(let i=left;i<end-right;i++){const before=candles.slice(i-left,i),after=candles.slice(i+1,i+right+1),c=candles[i];if(before.every(x=>c.high>x.high)&&after.every(x=>c.high>=x.high))highs.push({index:i,price:c.high});if(before.every(x=>c.low<x.low)&&after.every(x=>c.low<=x.low))lows.push({index:i,price:c.low});}
 const last=candles[end],prior=candles.slice(Math.max(0,end-50),end),rangeHigh=Math.max(...prior.map(c=>c.high)),rangeLow=Math.min(...prior.map(c=>c.low)),equilibrium=(rangeHigh+rangeLow)/2,span=rangeHigh-rangeLow;
 const zone:LitResult["zone"]=last.close>equilibrium+span*.04?"premium":last.close<equilibrium-span*.04?"discount":"equilibrium",tolerance=Math.max(last.close*.0012,span*.001);
 const cluster=(p:Pivot[])=>{const recent=p.filter(x=>x.index>=end-45);return recent.map(x=>({price:x.price,count:recent.filter(y=>Math.abs(y.price-x.price)<=tolerance).length,index:x.index})).sort((a,b)=>b.count-a.count||b.index-a.index)[0];};
 const buySide=cluster(highs),sellSide=cluster(lows),recentSweep=candles.slice(Math.max(0,end-5),end+1),sweptHigh=!!buySide&&recentSweep.some(c=>c.high>buySide.price+tolerance*.15&&c.close<buySide.price),sweptLow=!!sellSide&&recentSweep.some(c=>c.low<sellSide.price-tolerance*.15&&c.close>sellSide.price);
 const latestHigh=highs[highs.length-1],latestLow=lows[lows.length-1],previousHigh=highs[highs.length-2],previousLow=lows[lows.length-2];
 const bullBreak=!!latestHigh&&last.close>latestHigh.price&&candles[end-1].close<=latestHigh.price,bearBreak=!!latestLow&&last.close<latestLow.price&&candles[end-1].close>=latestLow.price;
 const bullChoch=!!previousHigh&&!!latestHigh&&latestHigh.price<previousHigh.price&&bullBreak,bearChoch=!!previousLow&&!!latestLow&&latestLow.price>previousLow.price&&bearBreak;
 const structure=bullChoch?"CHoCH صعودی":bearChoch?"CHoCH نزولی":bullBreak?"BOS صعودی":bearBreak?"BOS نزولی":"شکست ساختار تأیید نشده";
 const sweep=sweptLow?"جمع‌آوری نقدینگی زیر کف و بازگشت":sweptHigh?"جمع‌آوری نقدینگی بالای سقف و بازگشت":"Sweep معتبر در آخرین کندل بسته‌شده دیده نشد";
 const recentLows=lows.slice(-3),recentHighs=highs.slice(-3),higherLows=recentLows.length>=2&&recentLows[recentLows.length-1].price>recentLows[recentLows.length-2].price,lowerHighs=recentHighs.length>=2&&recentHighs[recentHighs.length-1].price<recentHighs[recentHighs.length-2].price;
 const inducement=sweptLow?(sellSide?"کف نقدینگی/IDM احتمالی "+fmt(sellSide.price):"IDM مشخص نیست"):sweptHigh?(buySide?"سقف نقدینگی/IDM احتمالی "+fmt(buySide.price):"IDM مشخص نیست"):higherLows?"کف بالاتر؛ نقدینگی داخلی زیر آن قابل‌توجه است":lowerHighs?"سقف پایین‌تر؛ نقدینگی داخلی بالای آن قابل‌توجه است":"نقطه IDM واضح نیست";
 const findOb=(bull:boolean)=>{const idx=bull?latestHigh?.index:latestLow?.index;if(idx===undefined)return null;for(let i=end-1;i>=Math.max(0,end-8);i--){const c=candles[i];if(bull?c.close<c.open:c.close>c.open)return c;}return null;};
 const bullOb=findOb(true),bearOb=findOb(false),orderBlock=bullBreak&&bullOb?"OB صعودی: "+fmt(bullOb.low)+" – "+fmt(bullOb.high):bearBreak&&bearOb?"OB نزولی: "+fmt(bearOb.low)+" – "+fmt(bearOb.high):"Order Block معتبر پس از displacement شناسایی نشد";
 const bullScore=(sweptLow?2:0)+(bullBreak?2:0)+(higherLows?1:0)+(zone==="discount"?1:0),bearScore=(sweptHigh?2:0)+(bearBreak?2:0)+(lowerHighs?1:0)+(zone==="premium"?1:0);
 const bullAligned=sweptLow&&bullBreak,bearAligned=sweptHigh&&bearBreak;
 // A directional lean may be shown before the stricter sweep+break entry confirmation.
 const bullDirectional=bullScore>=3&&bullScore-bearScore>=1.5,bearDirectional=bearScore>=3&&bearScore-bullScore>=1.5;
 const bias:LitBias=bullAligned&&bullScore>bearScore?"bullish":bearAligned&&bearScore>bullScore?"bearish":bullDirectional?"bullish":bearDirectional?"bearish":"neutral",setup:LitResult["setup"]=bullAligned&&bias==="bullish"||bearAligned&&bias==="bearish"?"confirmed":bias!=="neutral"||sweptLow||sweptHigh||bullBreak||bearBreak?"watch":"none";
 const invalidation=bias==="bullish"?Math.min(...candles.slice(-8).map(c=>c.low)):bias==="bearish"?Math.max(...candles.slice(-8).map(c=>c.high)):null,notes:string[]=[];
 if(!buySide||!sellSide)notes.push("تعداد swingهای تأییدشده برای نقشه نقدینگی محدود است.");
 if(setup!=="confirmed")notes.push("تا هم‌زمانی هم‌جهت sweep و شکست ساختار، این خروجی سیگنال ورود نیست.");
 if((sweptLow&&bearBreak)||(sweptHigh&&bullBreak))notes.push("جهت sweep و شکست ساختار متعارض است؛ وضعیت خنثی می‌ماند.");
 if(zone==="equilibrium")notes.push("قیمت نزدیک تعادل محدوده است؛ نسبت ریسک به بازده ممکن است نامطلوب باشد.");
 return {bias,setup,score:Math.max(bullScore,bearScore),close:last.close,rangeHigh,rangeLow,equilibrium,zone,sweep,structure,inducement,orderBlock,invalidation,candles:candles.length,updatedAt:last.time,notes};
}

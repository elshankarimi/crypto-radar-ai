export type Candle = { time:number; open:number; high:number; low:number; close:number; volume:number };
export type StrategyVote = { name:string; score:number; weight:number; rationale:string };
export type IndicatorSnapshot = { rsi:number; ema20:number; ema50:number; macd:number; signal:number; histogram:number; atr:number; score:number; bias:"bullish"|"bearish"|"neutral"; notes:string[]; ensembleScore:number; confidence:number; agreement:number; strategies:StrategyVote[]; mfi:number; stochRsi:number; leadingScore:number; leadingBias:"bullish"|"bearish"|"neutral"; leadingConfidence:number; leadingNotes:string[] };
const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);
export function ema(values:number[],period:number){if(!values.length)return 0;const k=2/(period+1);let v=values[0];for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k);return v;}
export function rsi(values:number[],period=14){
 if(values.length<period+1)return 50;
 let gains=0,losses=0;
 for(let i=1;i<=period;i++){const d=values[i]-values[i-1];if(d>0)gains+=d;else losses-=d;}
 let avgGain=gains/period,avgLoss=losses/period;
 for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}
 if(avgGain===0&&avgLoss===0)return 50;
 if(avgLoss===0)return 100;
 return 100-100/(1+avgGain/avgLoss);
}
function clamp(value:number,min=-1,max=1){return Math.max(min,Math.min(max,value));}
function moneyFlowIndex(rows:Candle[],period=14){if(rows.length<period+1)return 50;let positive=0,negative=0;for(let i=rows.length-period;i<rows.length;i++){const cur=rows[i],prev=rows[i-1],tp=(cur.high+cur.low+cur.close)/3,prior=(prev.high+prev.low+prev.close)/3,flow=tp*Math.max(0,cur.volume);if(tp>prior)positive+=flow;else if(tp<prior)negative+=flow;}return positive+negative===0?50:negative===0?100:100-100/(1+positive/negative);}
function stochasticRsi(values:number[],period=14){if(values.length<period+15)return {current:50,previous:50};const series:number[]=[];for(let i=Math.max(14,values.length-period-1);i<values.length;i++)series.push(rsi(values.slice(0,i+1)));const window=series.slice(-period),previousWindow=series.slice(-period-1,-1),value=(w:number[])=>{const lo=Math.min(...w),hi=Math.max(...w);return hi===lo?50:((w[w.length-1]-lo)/(hi-lo))*100;};return {current:value(window),previous:previousWindow.length?value(previousWindow):value(window)};}
export function normalizeAnalysisCandles(input:unknown):Candle[]{
 if(!Array.isArray(input))return [];
 const byTime=new Map<number,Candle>();
 for(const value of input){
  if(!value||typeof value!=="object")continue;
  const c=value as Candle;
  if(![c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)||c.time<=0||c.open<=0||c.high<=0||c.low<=0||c.close<=0||c.volume<0)continue;
  if(c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close,c.high))continue;
  byTime.set(c.time,{time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume});
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time);
}
export function analyze(candles:Candle[]):IndicatorSnapshot|null{
 const rows=normalizeAnalysisCandles(candles).slice(-300);
 if(rows.length<60)return null;
 const closes=rows.map(c=>c.close),last=rows[rows.length-1],r=rsi(closes);
 const e20=ema(closes,20),e50=ema(closes,50),e100=ema(closes,100);
 let fast=closes[0],slow=closes[0];const macdSeries:number[]=[];
 for(let i=0;i<closes.length;i++){if(i>0){fast+=2/13*(closes[i]-fast);slow+=2/27*(closes[i]-slow);}macdSeries.push(fast-slow);}
 const macd=macdSeries[macdSeries.length-1],signal=ema(macdSeries,9),histogram=macd-signal;
 const tr:number[]=[],plusDm:number[]=[],minusDm:number[]=[];
 for(let i=1;i<rows.length;i++){
  const c=rows[i],p=rows[i-1],up=c.high-p.high,down=p.low-c.low;
  tr.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));
  plusDm.push(up>down&&up>0?up:0);minusDm.push(down>up&&down>0?down:0);
 }
 const period=14;let atr=tr.slice(0,period).reduce((a,b)=>a+b,0)/period;
 let smoothTr=tr.slice(0,period).reduce((a,b)=>a+b,0),smoothPlus=plusDm.slice(0,period).reduce((a,b)=>a+b,0),smoothMinus=minusDm.slice(0,period).reduce((a,b)=>a+b,0);
 const dx:number[]=[];
 for(let i=period;i<tr.length;i++){
  smoothTr=smoothTr-smoothTr/period+tr[i];smoothPlus=smoothPlus-smoothPlus/period+plusDm[i];smoothMinus=smoothMinus-smoothMinus/period+minusDm[i];atr=(atr*(period-1)+tr[i])/period;
  const plus=smoothTr>0?100*smoothPlus/smoothTr:0,minus=smoothTr>0?100*smoothMinus/smoothTr:0;
  dx.push(plus+minus>0?100*Math.abs(plus-minus)/(plus+minus):0);
 }
 let adx=dx.length?mean(dx.slice(0,Math.min(period,dx.length))):0;
 for(let i=period;i<dx.length;i++)adx=(adx*(period-1)+dx[i])/period;
 const plusDI=smoothTr>0?100*smoothPlus/smoothTr:0,minusDI=smoothTr>0?100*smoothMinus/smoothTr:0;
 const prior=rows.slice(-21,-1),recentHigh=Math.max(...prior.map(c=>c.high)),recentLow=Math.min(...prior.map(c=>c.low));
 const avgVol=mean(rows.slice(-21,-1).map(c=>c.volume)),volRatio=avgVol>0?last.volume/avgVol:1;
 const trendParts=[last.close>e20?1:-1,e20>e50?1:-1,e50>e100?1:-1],trend=mean(trendParts);
 const momentum=Math.max(-1,Math.min(1,(histogram>0?.55:-.55)+Math.max(-1,Math.min(1,(r-50)/20))*.45));
 const breakout=last.close>recentHigh*1.001?1:last.close<recentLow*.999?-1:0;
 const meanReversion=r<30?1:r>70?-1:0;
 const candleRange=Math.max(last.high-last.low,Math.abs(last.close)*.000001),body=Math.max(-1,Math.min(1,(last.close-last.open)/candleRange));
 const volumeConfirm=volRatio>=1.2?body*Math.min(1,(volRatio-1)/1.5):0;
 const trendStrength=adx>=18?Math.sign(plusDI-minusDI)*Math.min(1,(adx-18)/22):0;
 const strategies:StrategyVote[]=[
  {name:"روند چندمیانگین",score:trend,weight:.28,rationale:"قیمت و چینش EMA20/50/100"},
  {name:"مومنتوم",score:momentum,weight:.22,rationale:"MACD و RSI وایلدر"},
  {name:"شکست ساختار",score:breakout,weight:.18,rationale:"شکست سقف/کف ۲۰ کندل بسته"},
  {name:"بازگشت به میانگین",score:meanReversion,weight:.07,rationale:"ناحیه افراط RSI با وزن کنترل‌شده"},
  {name:"تأیید حجم",score:volumeConfirm,weight:.12,rationale:"حجم نسبی و قدرت بدنه کندل"},
  {name:"قدرت روند ADX",score:trendStrength,weight:.13,rationale:"جهت DI و قدرت روند"}
 ];
 const ensembleScore=strategies.reduce((s,x)=>s+x.score*x.weight,0);
 const positiveVotes=strategies.reduce((s,x)=>s+Math.max(0,x.score)*x.weight,0),negativeVotes=strategies.reduce((s,x)=>s+Math.max(0,-x.score)*x.weight,0);
 const agreement=positiveVotes+negativeVotes>0?Math.abs(positiveVotes-negativeVotes)/(positiveVotes+negativeVotes):0;
 const confidence=Math.round(Math.min(95,Math.max(5,20+Math.abs(ensembleScore)*50+agreement*25+Math.max(0,adx-15)*.4)));
 const mfiValue=moneyFlowIndex(rows),stoch=stochasticRsi(closes),obvTail=rows.slice(-21);let obvDelta=0,totalObvVolume=0;for(let i=1;i<obvTail.length;i++){const v=obvTail[i].volume;totalObvVolume+=v;if(obvTail[i].close>obvTail[i-1].close)obvDelta+=v;else if(obvTail[i].close<obvTail[i-1].close)obvDelta-=v;}const obvMomentum=totalObvVolume>0?clamp(obvDelta/totalObvVolume*3):0,stochAcceleration=clamp((stoch.current-stoch.previous)/30),moneyFlowMomentum=clamp((mfiValue-50)/35),leadingScore=stochAcceleration*.4+moneyFlowMomentum*.35+obvMomentum*.25,leadingBias=leadingScore>=.22?"bullish":leadingScore<=-.22?"bearish":"neutral",leadingConfidence=Math.round(Math.min(80,Math.abs(leadingScore)*85)),leadingNotes=[`شتاب Stoch RSI: ${stoch.current.toFixed(1)} (تغییر ${(stoch.current-stoch.previous).toFixed(1)})`,`MFI: ${mfiValue.toFixed(1)}`,`جهت OBV در ۲۰ کندل: ${obvMomentum>0?"ورود حجم":obvMomentum<0?"خروج حجم":"خنثی"}`,`امتیاز پیش‌نگر: ${leadingScore.toFixed(2)}`];
 const bias=ensembleScore>=.20&&agreement>=.30?"bullish":ensembleScore<=-.20&&agreement>=.30?"bearish":"neutral";
 const notes=[`RSI وایلدر: ${r.toFixed(1)}`,`نسبت حجم به میانگین ۲۰ کندل: ${volRatio.toFixed(2)}x`,`ADX: ${adx.toFixed(1)} · DI+ ${plusDI.toFixed(1)} / DI− ${minusDI.toFixed(1)}`,`امتیاز ترکیبی: ${ensembleScore.toFixed(2)} از ۱- تا ۱+`,`توافق وزنی مدل‌ها: ${Math.round(agreement*100)}٪`];
 if(last.close>e20)notes.push("قیمت بالاتر از EMA20 است");else notes.push("قیمت پایین‌تر از EMA20 است");
 if(r>=70)notes.push("RSI در محدوده اشباع خرید است");else if(r<=30)notes.push("RSI در محدوده اشباع فروش است");
 if(adx<18)notes.push("قدرت روند پایین است؛ سیگنال‌های شکست با احتیاط ارزیابی شوند");
 return {rsi:r,ema20:e20,ema50:e50,macd,signal,histogram,atr,score:Math.round(ensembleScore*4),bias,notes,ensembleScore,confidence,agreement,strategies,mfi:mfiValue,stochRsi:stoch.current,leadingScore,leadingBias,leadingConfidence,leadingNotes};
}

export type LeadingForecast={bullishProbability:number;bearishProbability:number;neutralProbability:number;samples:number;horizonBars:number};
/** Walk-forward empirical forecast. Each historical signal sees only past candles. */
export function estimateLeadingForecast(candles:Candle[],horizonBars=3):LeadingForecast|null{
 const rows=normalizeAnalysisCandles(candles).slice(-300),horizon=Math.max(1,Math.min(12,Math.floor(horizonBars)));
 if(rows.length<120)return null;
 const current=analyze(rows);
 if(!current||current.leadingBias==="neutral")return null;
 let bullish=0,bearish=0,neutral=0,samples=0;
 const start=Math.max(60,rows.length-240);
 for(let end=start;end<=rows.length-horizon;end+=2){
  const historical=analyze(rows.slice(0,end));
  if(!historical||historical.leadingBias!==current.leadingBias||Math.abs(historical.leadingScore-current.leadingScore)>.28)continue;
  const base=rows[end-1].close,future=rows[end+horizon-1].close;
  if(!Number.isFinite(base)||base<=0||!Number.isFinite(future))continue;
  const threshold=Math.max(.0015,(historical.atr/base)*.35),move=future/base-1;
  if(move>threshold)bullish++;else if(move< -threshold)bearish++;else neutral++;
  samples++;
 }
 if(samples<20)return null;
 const denominator=samples+3;
 return {bullishProbability:Math.round((bullish+1)/denominator*100),bearishProbability:Math.round((bearish+1)/denominator*100),neutralProbability:Math.round((neutral+1)/denominator*100),samples,horizonBars:horizon};
}

export function riskLevels(price:number,atr:number,bias:"bullish"|"bearish"|"neutral"){const side=bias==="bearish"?-1:1;return {stop:price-side*1.5*atr,target1:price+side*2*atr,target2:price+side*3*atr};}

export type BacktestSummary={trades:number;winningTrades:number;winRate:number;averageReturn:number;profitFactor:number;sampleCandles:number;testCandles:number;maxDrawdown:number;costPct:number;};
export function backtestEnsemble(candles:Candle[],costPct=0.15):BacktestSummary{
 const rows=normalizeAnalysisCandles(candles),cost=Number.isFinite(costPct)?Math.max(0,Math.min(5,costPct)):.15;
 const returns:number[]=[],testStart=Math.max(60,Math.floor(rows.length*.7));
 // Rolling walk-forward: every decision sees only valid, unique candles available before entry.
 for(let i=testStart;i<rows.length-3;i+=3){
  const snapshot=analyze(rows.slice(0,i));
  if(!snapshot||Math.abs(snapshot.ensembleScore)<.22||snapshot.confidence<30)continue;
  const entry=rows[i].open,exit=rows[i+3].close;
  if(!Number.isFinite(entry)||entry<=0||!Number.isFinite(exit))continue;
  const gross=((exit-entry)/entry)*(snapshot.bias==="bearish"?-1:1)*100;
  returns.push(gross-cost);
 }
 const wins=returns.filter(x=>x>0),losses=returns.filter(x=>x<0),grossWin=wins.reduce((a,x)=>a+x,0),grossLoss=Math.abs(losses.reduce((a,x)=>a+x,0));
 let equity=1,peak=1,maxDrawdown=0;
 for(const r of returns){equity*=Math.max(.000001,1+r/100);peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak*100);}
 return {trades:returns.length,winningTrades:wins.length,winRate:returns.length?wins.length/returns.length*100:0,averageReturn:returns.length?returns.reduce((a,x)=>a+x,0)/returns.length:0,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,sampleCandles:rows.length,testCandles:Math.max(0,rows.length-testStart),maxDrawdown,costPct:cost};
}


export type FourYearCycleComparison={sampleCandles:number;currentReturnPct:number;historicalReturnPct:number;returnDifferencePct:number;correlation:number|null;currentVolatilityPct:number;historicalVolatilityPct:number;volatilityRatio:number|null;similarityScore:number|null;currentStart:number;currentEnd:number;historicalStart:number;historicalEnd:number;};
const stddev=(values:number[])=>{if(values.length<2)return 0;const avg=mean(values);return Math.sqrt(mean(values.map(x=>(x-avg)**2)));};
/** Compares aligned percentage returns, avoiding raw-price-scale distortion. */
export function compareFourYearCycle(current:Candle[],historical:Candle[]):FourYearCycleComparison|null{
 const currentRows=normalizeAnalysisCandles(current),historicalRows=normalizeAnalysisCandles(historical);
 if(currentRows.length<20||historicalRows.length<20)return null;
 const n=Math.min(currentRows.length,historicalRows.length),a=currentRows.slice(-n),b=historicalRows.slice(-n);
 const returns=(rows:Candle[])=>rows.slice(1).map((c,i)=>rows[i].close>0?(c.close/rows[i].close-1)*100:0).filter(Number.isFinite);
 const x=returns(a),y=returns(b),m=Math.min(x.length,y.length);if(m<19)return null;
 const xx=x.slice(-m),yy=y.slice(-m),mx=mean(xx),my=mean(yy),cov=mean(xx.map((v,i)=>(v-mx)*(yy[i]-my))),sx=stddev(xx),sy=stddev(yy),corr=sx>0&&sy>0?Math.max(-1,Math.min(1,cov/(sx*sy))):null;
 const currentReturnPct=(a[a.length-1].close/a[0].open-1)*100,historicalReturnPct=(b[b.length-1].close/b[0].open-1)*100,currentVolatilityPct=stddev(xx),historicalVolatilityPct=stddev(yy);
 return {sampleCandles:n,currentReturnPct,historicalReturnPct,returnDifferencePct:currentReturnPct-historicalReturnPct,correlation:corr,currentVolatilityPct,historicalVolatilityPct,volatilityRatio:historicalVolatilityPct>0?currentVolatilityPct/historicalVolatilityPct:null,similarityScore:corr===null?null:Math.round(corr*100),currentStart:a[0].time,currentEnd:a[a.length-1].time,historicalStart:b[0].time,historicalEnd:b[b.length-1].time};
}

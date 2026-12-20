export type Candle = { time:number; open:number; high:number; low:number; close:number; volume:number };
export type StrategyVote = { name:string; score:number; weight:number; rationale:string };
export type IndicatorSnapshot = { rsi:number; ema20:number; ema50:number; macd:number; signal:number; histogram:number; atr:number; score:number; bias:"bullish"|"bearish"|"neutral"; notes:string[]; ensembleScore:number; confidence:number; agreement:number; strategies:StrategyVote[] };
const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);
export function ema(values:number[],period:number){if(!values.length)return 0;const k=2/(period+1);let v=values[0];for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k);return v;}
export function rsi(values:number[],period=14){if(values.length<period+1)return 50;let gains=0,losses=0;for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>=0)gains+=d;else losses-=d;}if(losses===0)return 100;const rs=(gains/period)/(losses/period);return 100-100/(1+rs);}
export function analyze(candles:Candle[]):IndicatorSnapshot|null{
 if(candles.length<60)return null;
 const closes=candles.map(c=>c.close),last=candles[candles.length-1];
 const macdSeries=closes.map((_,i)=>ema(closes.slice(0,i+1),12)-ema(closes.slice(0,i+1),26)).slice(-40);
 const macd=macdSeries[macdSeries.length-1],signal=ema(macdSeries,9),histogram=macd-signal;
 const tr=candles.slice(-14).map((c,i)=>{const prev=candles[Math.max(0,candles.length-15+i)].close;return Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev));});
 const atr=mean(tr),r=rsi(closes),e20=ema(closes.slice(-100),20),e50=ema(closes.slice(-150),50);
 const prior=candles.slice(-21,-1),recentHigh=Math.max(...prior.map(c=>c.high)),recentLow=Math.min(...prior.map(c=>c.low));
 const avgVol=mean(candles.slice(-21,-1).map(c=>c.volume)),volRatio=avgVol>0?last.volume/avgVol:1;
 const trend=(last.close>e20?1:-1)+(e20>e50?1:-1),momentum=(histogram>0?1:-1)+(r>55?1:r<45?-1:0);
 const breakout=last.close>recentHigh?1:last.close<recentLow?-1:0,meanReversion=r<30?1:r>70?-1:0,volumeConfirm=volRatio>=1.5?(last.close>=last.open?1:-1):0;
 const strategies:StrategyVote[]=[
  {name:"روند",score:Math.max(-1,Math.min(1,trend/2)),weight:.30,rationale:"EMA20/50 و جایگاه قیمت"},
  {name:"مومنتوم",score:Math.max(-1,Math.min(1,momentum/2)),weight:.25,rationale:"MACD و RSI"},
  {name:"شکست ساختار",score:breakout,weight:.20,rationale:"شکست سقف/کف ۲۰ کندل"},
  {name:"بازگشت به میانگین",score:meanReversion,weight:.10,rationale:"ناحیه افراط RSI"},
  {name:"تأیید حجم",score:volumeConfirm,weight:.15,rationale:"حجم نسبی و جهت کندل"}
 ];
 const ensembleScore=strategies.reduce((s,x)=>s+x.score*x.weight,0),agreement=Math.abs(strategies.reduce((s,x)=>s+(x.score>0?x.weight:x.score<0?-x.weight:0),0));
 const confidence=Math.round(Math.min(95,Math.max(5,Math.abs(ensembleScore)*75+agreement*20))),bias=ensembleScore>=.18?"bullish":ensembleScore<=-.18?"bearish":"neutral";
 const notes=[`نسبت حجم به میانگین ۲۰ کندل: ${volRatio.toFixed(2)}x`,`امتیاز ترکیبی: ${ensembleScore.toFixed(2)} از ۱- تا ۱+`,`توافق وزنی مدل‌ها: ${Math.round(agreement*100)}٪`];
 if(last.close>e20)notes.push("قیمت بالاتر از EMA20 است");else notes.push("قیمت پایین‌تر از EMA20 است");
 if(r>=70)notes.push("RSI در محدوده اشباع خرید است");else if(r<=30)notes.push("RSI در محدوده اشباع فروش است");
 return {rsi:r,ema20:e20,ema50:e50,macd,signal,histogram,atr,score:Math.round(ensembleScore*4),bias,notes,ensembleScore,confidence,agreement,strategies};
}
export function riskLevels(price:number,atr:number,bias:"bullish"|"bearish"|"neutral"){const side=bias==="bearish"?-1:1;return {stop:price-side*1.5*atr,target1:price+side*2*atr,target2:price+side*3*atr};}

export type BacktestSummary={trades:number;winRate:number;averageReturn:number;profitFactor:number;sampleCandles:number;testCandles:number;maxDrawdown:number;costPct:number;};
export function backtestEnsemble(candles:Candle[],costPct=0.15):BacktestSummary{
 const returns:number[]=[],testStart=Math.max(60,Math.floor(candles.length*.7));
 // Rolling walk-forward: every decision sees only candles available before its entry.
 for(let i=testStart;i<candles.length-3;i+=3){
  const snapshot=analyze(candles.slice(0,i));
  if(!snapshot||Math.abs(snapshot.ensembleScore)<.22||snapshot.confidence<30)continue;
  const entry=candles[i].open,exit=candles[i+3].close;
  if(!Number.isFinite(entry)||entry<=0||!Number.isFinite(exit))continue;
  const gross=((exit-entry)/entry)*(snapshot.bias==="bearish"?-1:1)*100;
  returns.push(gross-costPct);
 }
 const wins=returns.filter(x=>x>0),losses=returns.filter(x=>x<0),grossWin=wins.reduce((a,x)=>a+x,0),grossLoss=Math.abs(losses.reduce((a,x)=>a+x,0));
 let equity=1,peak=1,maxDrawdown=0;
 for(const r of returns){equity*=Math.max(.000001,1+r/100);peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,(peak-equity)/peak*100);}
 return {trades:returns.length,winRate:returns.length?wins.length/returns.length*100:0,averageReturn:returns.length?returns.reduce((a,x)=>a+x,0)/returns.length:0,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,sampleCandles:candles.length,testCandles:Math.max(0,candles.length-testStart),maxDrawdown,costPct};
}


export type FourYearCycleComparison={sampleCandles:number;currentReturnPct:number;historicalReturnPct:number;returnDifferencePct:number;correlation:number|null;currentVolatilityPct:number;historicalVolatilityPct:number;volatilityRatio:number|null;similarityScore:number|null;currentStart:number;currentEnd:number;historicalStart:number;historicalEnd:number;};
const stddev=(values:number[])=>{if(values.length<2)return 0;const avg=mean(values);return Math.sqrt(mean(values.map(x=>(x-avg)**2)));};
/** Compares aligned percentage returns, avoiding raw-price-scale distortion. */
export function compareFourYearCycle(current:Candle[],historical:Candle[]):FourYearCycleComparison|null{
 if(current.length<20||historical.length<20)return null;
 const n=Math.min(current.length,historical.length),a=current.slice(-n),b=historical.slice(-n);
 const returns=(rows:Candle[])=>rows.slice(1).map((c,i)=>rows[i].close>0?(c.close/rows[i].close-1)*100:0).filter(Number.isFinite);
 const x=returns(a),y=returns(b),m=Math.min(x.length,y.length);if(m<19)return null;
 const xx=x.slice(-m),yy=y.slice(-m),mx=mean(xx),my=mean(yy),cov=mean(xx.map((v,i)=>(v-mx)*(yy[i]-my))),sx=stddev(xx),sy=stddev(yy),corr=sx>0&&sy>0?Math.max(-1,Math.min(1,cov/(sx*sy))):null;
 const currentReturnPct=(a[a.length-1].close/a[0].open-1)*100,historicalReturnPct=(b[b.length-1].close/b[0].open-1)*100,currentVolatilityPct=stddev(xx),historicalVolatilityPct=stddev(yy);
 return {sampleCandles:n,currentReturnPct,historicalReturnPct,returnDifferencePct:currentReturnPct-historicalReturnPct,correlation:corr,currentVolatilityPct,historicalVolatilityPct,volatilityRatio:historicalVolatilityPct>0?currentVolatilityPct/historicalVolatilityPct:null,similarityScore:corr===null?null:Math.round(corr*100),currentStart:a[0].time,currentEnd:a[a.length-1].time,historicalStart:b[0].time,historicalEnd:b[b.length-1].time};
}

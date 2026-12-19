export type Candle = { time:number; open:number; high:number; low:number; close:number; volume:number };
export type IndicatorSnapshot = { rsi:number; ema20:number; ema50:number; macd:number; signal:number; histogram:number; atr:number; score:number; bias:"bullish"|"bearish"|"neutral"; notes:string[] };
const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);
export function ema(values:number[],period:number){ if(!values.length)return 0; const k=2/(period+1); let v=values[0]; for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k); return v; }
export function rsi(values:number[],period=14){ if(values.length<period+1)return 50; let gains=0,losses=0; for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>=0)gains+=d;else losses-=d;} if(losses===0)return 100; const rs=(gains/period)/(losses/period);return 100-100/(1+rs); }
export function analyze(candles:Candle[]):IndicatorSnapshot|null{
 if(candles.length<60)return null;
 const closes=candles.map(c=>c.close), fast=ema(closes.slice(-80),12), slow=ema(closes.slice(-120),26), macd=fast-slow;
 const macdSeries=closes.map((_,i)=>ema(closes.slice(0,i+1),12)-ema(closes.slice(0,i+1),26)).slice(-40);
 const signal=ema(macdSeries,9), last=candles[candles.length-1];
 const tr=candles.slice(-14).map((c,i)=>{const prev=candles[Math.max(0,candles.length-15+i)].close;return Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev));});
 const atr=mean(tr), r=rsi(closes), e20=ema(closes.slice(-100),20), e50=ema(closes.slice(-150),50);
 let score=0; const notes:string[]=[];
 if(last.close>e20){score++;notes.push("قیمت بالاتر از EMA20 است");}else{score--;notes.push("قیمت پایین‌تر از EMA20 است");}
 if(e20>e50){score++;notes.push("EMA20 بالاتر از EMA50 است");}else{score--;notes.push("EMA20 پایین‌تر از EMA50 است");}
 if(macd>signal){score++;notes.push("MACD بالاتر از خط سیگنال است");}else{score--;notes.push("MACD پایین‌تر از خط سیگنال است");}
 if(r>55){score++;notes.push("RSI مومنتوم مثبت را نشان می‌دهد");}else if(r<45){score--;notes.push("RSI مومنتوم منفی را نشان می‌دهد");}else notes.push("RSI در محدوده خنثی است");
 return {rsi:r,ema20:e20,ema50:e50,macd,signal,histogram:macd-signal,atr,score,bias:score>=2?"bullish":score<=-2?"bearish":"neutral",notes};
}
export function riskLevels(price:number,atr:number,bias:"bullish"|"bearish"|"neutral"){const side=bias==="bearish"?-1:1;return {stop:price-side*1.5*atr,target1:price+side*2*atr,target2:price+side*3*atr};}

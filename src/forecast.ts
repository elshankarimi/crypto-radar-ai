import {normalizeAnalysisCandles,type Candle} from "./analysis.ts";

export type LeadingForecast={bullishProbability:number;bearishProbability:number;neutralProbability:number;samples:number;horizonBars:number};
type Features={momentum5:number;momentum20:number;momentum50:number;trend20:number;trend50:number;rsi:number;atrPct:number;volumeRatio:number};
const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/Math.max(1,values.length);
const clamp=(value:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,value));
function features(rows:Candle[],end:number):Features|null{
 const data=rows.slice(0,end),n=data.length;if(n<60)return null;
 const close=data.map(c=>c.close),last=data[n-1],ret=(period:number)=>close[n-1]/close[n-1-period]-1;
 const ema=(period:number)=>{const k=2/(period+1);let value=close[0];for(let i=1;i<n;i++)value=close[i]*k+value*(1-k);return value;};
 let gains=0,losses=0;for(let i=n-14;i<n;i++){const delta=close[i]-close[i-1];if(delta>0)gains+=delta;else losses-=delta;}
 const rsi=losses===0?(gains===0?50:100):100-100/(1+gains/losses);
 let tr=0;for(let i=n-14;i<n;i++){const cur=data[i],prev=data[i-1];tr+=Math.max(cur.high-cur.low,Math.abs(cur.high-prev.close),Math.abs(cur.low-prev.close));}
 const atr=tr/14,volumeMean=mean(data.slice(-21,-1).map(c=>c.volume));
 return {momentum5:clamp(ret(5),-.25,.25),momentum20:clamp(ret(20),-.5,.5),momentum50:clamp(ret(50),-.75,.75),trend20:clamp(last.close/ema(20)-1,-.25,.25),trend50:clamp(last.close/ema(50)-1,-.35,.35),rsi:rsi/100,atrPct:clamp(atr/last.close,0,.2),volumeRatio:clamp(volumeMean>0?last.volume/volumeMean:1,0,5)/5};
}
function distance(a:Features,b:Features){
 const scales:Features={momentum5:.04,momentum20:.08,momentum50:.12,trend20:.04,trend50:.06,rsi:.25,atrPct:.04,volumeRatio:.25};
 return Math.sqrt((Object.keys(scales) as (keyof Features)[]).reduce((sum,key)=>sum+Math.pow((a[key]-b[key])/scales[key],2),0));
}
/**
 * Independent nearest-neighbour market-regime forecast. Every analogue feature
 * is calculated using only candles available at that historical timestamp;
 * outcomes are measured strictly in the subsequent horizon, before a reserved\n * 60-bar live context window. Training outcome windows do not overlap.
 */
export function estimateLeadingForecast(input:Candle[],horizonBars=3):LeadingForecast|null{
 const rows=normalizeAnalysisCandles(input).slice(-360),horizon=Math.max(1,Math.min(12,Math.floor(horizonBars)));
 if(rows.length<140)return null;
 const target=features(rows,rows.length);if(!target)return null;
 const analogues:Array<{distance:number;direction:"bullish"|"bearish"|"neutral"}>=[];
 // Reserve the latest 60 bars exclusively for the live query. No training label\n // may include a candle from the current feature window. Non-overlapping\n // outcome windows reduce the effective-sample inflation from adjacent analogues.\n const liveContextBars=60,first=Math.max(60,rows.length-300),lastTrainingEnd=rows.length-liveContextBars-horizon;\n const sampleStride=Math.max(2,horizon);\n for(let end=first;end<=lastTrainingEnd;end+=sampleStride){
  const historical=features(rows,end);if(!historical)continue;
  const base=rows[end-1].close,future=rows[end+horizon-1].close;
  if(!Number.isFinite(base)||base<=0||!Number.isFinite(future))continue;
  const threshold=Math.max(.0015,historical.atrPct*.35),move=future/base-1;
  const direction=move>threshold?"bullish":move< -threshold?"bearish":"neutral";
  analogues.push({distance:distance(target,historical),direction});
 }
 if(analogues.length<20)return null;
 const nearest=analogues.sort((a,b)=>a.distance-b.distance).slice(0,Math.min(30,analogues.length));
 if(nearest.length<20)return null;
 let bullish=1,bearish=1,neutral=1,total=3;
 for(const sample of nearest){const weight=1/(.15+sample.distance);total+=weight;if(sample.direction==="bullish")bullish+=weight;else if(sample.direction==="bearish")bearish+=weight;else neutral+=weight;}
 return {bullishProbability:Math.round(bullish/total*100),bearishProbability:Math.round(bearish/total*100),neutralProbability:Math.round(neutral/total*100),samples:nearest.length,horizonBars:horizon};
}

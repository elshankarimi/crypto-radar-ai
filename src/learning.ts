import type { Candle, IndicatorSnapshot } from "./analysis";

export type TradeSide = "long" | "short";
export type SignalRecord = {
  id: string; assetId: string; symbol: string; timeframe: string; side: TradeSide;
  createdAt: number; entry: number; stop: number; target: number;
  score: number; rsi: number; emaTrend: "up" | "down" | "flat";
  source: "technical" | "strategy-import" | "manual";
  outcome?: "win" | "loss" | "breakeven" | "open";
  exitPrice?: number; closedAt?: number; returnPct?: number;
};
export type StrategyStats = {
  trades: number; wins: number; losses: number; breakeven: number;
  winRate: number; avgReturnPct: number; profitFactor: number;
  maxDrawdownPct: number; expectancyPct: number;
};
export type LearningProfile = {
  version: 1; updatedAt: number; samples: number; stats: StrategyStats;
  byTimeframe: Record<string, StrategyStats>; byRegime: Record<string, StrategyStats>;
};
const emptyStats=():StrategyStats=>({trades:0,wins:0,losses:0,breakeven:0,winRate:0,avgReturnPct:0,profitFactor:0,maxDrawdownPct:0,expectancyPct:0});
export function createSignal(input:Omit<SignalRecord,"id"|"createdAt"|"outcome">):SignalRecord {
  return {...input,id:globalThis.crypto?.randomUUID?.()??`sig-${Date.now()}-${Math.random().toString(36).slice(2)}`,createdAt:Date.now(),outcome:"open"};
}
export function evaluateSignal(signal:SignalRecord,candles:Candle[]):SignalRecord {
  if(signal.outcome!=="open")return signal;
  const future=candles.filter(c=>c.time>signal.createdAt);
  for(const c of future){
    const stopHit=signal.side==="long"?c.low<=signal.stop:c.high>=signal.stop;
    const targetHit=signal.side==="long"?c.high>=signal.target:c.low<=signal.target;
    // If both levels are touched inside one OHLC candle, assume the adverse stop was hit first.
    if(stopHit)return close(signal,signal.stop,"loss",c.time);
    if(targetHit)return close(signal,signal.target,"win",c.time);
  }
  return signal;
}
function close(s:SignalRecord,price:number,outcome:SignalRecord["outcome"],time:number):SignalRecord {
 const ret=(s.side==="long"?(price-s.entry)/s.entry:(s.entry-price)/s.entry)*100;
 return {...s,exitPrice:price,outcome,closedAt:time,returnPct:ret};
}
export function summarize(records:SignalRecord[]):StrategyStats {
 const done=records.filter(x=>x.outcome&&x.outcome!=="open"&&x.returnPct!==undefined);
 if(!done.length)return emptyStats();
 const wins=done.filter(x=>(x.returnPct||0)>0),losses=done.filter(x=>(x.returnPct||0)<0),breakeven=done.length-wins.length-losses.length;
 const grossWin=wins.reduce((a,x)=>a+(x.returnPct||0),0),grossLoss=-losses.reduce((a,x)=>a+(x.returnPct||0),0);
 let equity=0,peak=0,drawdown=0;for(const x of done){equity+=x.returnPct||0;peak=Math.max(peak,equity);drawdown=Math.max(drawdown,peak-equity);}
 const avg=done.reduce((a,x)=>a+(x.returnPct||0),0)/done.length;
 return {trades:done.length,wins:wins.length,losses:losses.length,breakeven,winRate:wins.length/done.length*100,avgReturnPct:avg,profitFactor:grossLoss?grossWin/grossLoss:grossWin?Infinity:0,maxDrawdownPct:drawdown,expectancyPct:avg};
}
export function buildLearningProfile(records:SignalRecord[]):LearningProfile {
 const groups=(key:(x:SignalRecord)=>string)=>Object.fromEntries([...new Set(records.map(key))].map(k=>[k,summarize(records.filter(x=>key(x)===k))]));
 return {version:1,updatedAt:Date.now(),samples:records.length,stats:summarize(records),byTimeframe:groups(x=>x.timeframe),byRegime:groups(x=>x.emaTrend)};
}
export function regimeOf(snapshot:IndicatorSnapshot):"up"|"down"|"flat" {
 return snapshot.ema20>snapshot.ema50*1.002?"up":snapshot.ema20<snapshot.ema50*.998?"down":"flat";
}
export function scoreWithEvidence(snapshot:IndicatorSnapshot,profile:LearningProfile):{score:number;sampleCount:number;historicalWinRate:number|null;label:string} {
 const group=profile.byRegime[regimeOf(snapshot)];
 if(!group||group.trades<30)return {score:snapshot.score,sampleCount:group?.trades??0,historicalWinRate:null,label:"داده تاریخی کافی نیست؛ امتیاز پایه"};
 const adjustment=Math.max(-1,Math.min(1,(group.winRate-50)/25));
 return {score:Math.max(-4,Math.min(4,snapshot.score+adjustment)),sampleCount:group.trades,historicalWinRate:group.winRate,label:"امتیاز تعدیل‌شده با عملکرد تاریخی"};
}

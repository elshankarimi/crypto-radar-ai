/** Strict, deterministic OHLCV normalization shared by chart providers and tests. */
export function normalizeChartCandles(rows:unknown,endTime?:number):number[][]{
 if(!Array.isArray(rows))return [];
 const cutoff=Number.isFinite(endTime)?Number(endTime):Date.now()+30_000;
 const byTime=new Map<number,number[]>();
 for(const raw of rows){
  if(!Array.isArray(raw)||raw.length<6)continue;
  const candle=raw.slice(0,6).map(Number),[time,open,high,low,close,volume]=candle;
  if(!candle.every(Number.isFinite)||time<=0||time>cutoff||open<=0||high<=0||low<=0||close<=0||volume<0)continue;
  if(high<Math.max(open,close,low)||low>Math.min(open,close,high))continue;
  byTime.set(time,candle);
 }
 return [...byTime.values()].sort((a,b)=>a[0]-b[0]);
}

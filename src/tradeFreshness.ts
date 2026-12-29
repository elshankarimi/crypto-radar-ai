export type TimedExecutedTrade = { price:number; quantity:number; sell:boolean; time:number };
export function normalizeTradeTimestamp(value:unknown):number|null{
 const numeric=Number(value);
 if(Number.isFinite(numeric)&&numeric>0){
  if(numeric>1e17)return numeric/1e6;
  if(numeric>1e14)return numeric/1e3;
  if(numeric>1e12)return numeric;
  if(numeric>1e9)return numeric*1000;
 }
 const parsed=Date.parse(String(value??""));
 return Number.isFinite(parsed)&&parsed>0?parsed:null;
}
export function filterFreshExecutedTrades<T extends TimedExecutedTrade>(trades:T[],now=Date.now(),maxAgeMs=180000):T[]{
 const oldest=now-maxAgeMs,future=now+30000;
 return trades.flatMap(trade=>{
  const time=normalizeTradeTimestamp(trade.time);
  if(time===null||time<oldest||time>future||!Number.isFinite(trade.price)||trade.price<=0||!Number.isFinite(trade.quantity)||trade.quantity<=0||typeof trade.sell!=="boolean")return [];
  return [{...trade,time}];
 });
}

export async function collectFreshTradeSources<T extends TimedExecutedTrade>(
 loaders:Array<()=>Promise<{name:string;trades:T[]}>>,
 now=Date.now(),
 maxAgeMs=180000,
 maxSources=2,
 batchSize=2
):Promise<Array<{name:string;trades:T[]}>>{
 const accepted:Array<{name:string;trades:T[]}>=[];
 const width=Math.max(1,Math.floor(batchSize)),limit=Math.max(1,maxSources);
 for(let offset=0;offset<loaders.length&&accepted.length<limit;offset+=width){
  const batch=loaders.slice(offset,offset+width),results=await Promise.allSettled(batch.map(load=>load()));
  // Preserve provider priority when selecting among responses from the same fallback tier.
  for(const result of results){
   if(result.status!=="fulfilled"||accepted.length>=limit)continue;
   const sample=result.value;
   if(!sample||typeof sample.name!=="string"||!Array.isArray(sample.trades))continue;
   const trades=filterFreshExecutedTrades(sample.trades,now,maxAgeMs);
   if(trades.length>=3)accepted.push({name:sample.name,trades});
  }
 }
 return accepted;
}

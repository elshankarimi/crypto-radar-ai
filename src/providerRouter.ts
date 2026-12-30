export type ProviderCategory="spot"|"candles"|"trades"|"derivatives"|"onchain"|"unlocks"|"sentiment"|"dex";
export type ProviderNetworkPath="vpn"|"direct";
type ProviderHealth={samples:number;successes:number;failures:number;ewmaLatencyMs:number;ewmaQuality:number;ewmaFreshness:number;ewmaCompleteness:number;lastSuccessAt:number;lastFailureAt:number;consecutiveFailures:number;cooldownUntil:number;};
export type ProviderQuality={quality?:number;freshness?:number;completeness?:number};
const health=new Map<string,ProviderHealth>();
const keyOf=(category:ProviderCategory,path:ProviderNetworkPath,provider:string)=>category+":"+path+":"+provider;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/**
 * Rank only from locally cached observations. This function performs no network
 * requests, so provider selection is synchronous and comfortably sub-second.
 * Each data capability and VPN/direct route has an independent health record.
 */
export function rankProviders<T extends string>(category:ProviderCategory,path:ProviderNetworkPath,priority:readonly T[],now=Date.now()):T[]{
 const rows=priority.map((provider,index)=>{
  const state=health.get(keyOf(category,path,provider));
  if(!state||state.samples===0)return {provider,index,score:1-index/Math.max(1,priority.length)*0.45,cooling:false};
  const successRate=(state.successes+2)/(state.samples+3);
  const latencyScore=1-clamp(state.ewmaLatencyMs/5000,0,1);
  const successRecency=state.lastSuccessAt>0?Math.exp(-Math.max(0,now-state.lastSuccessAt)/900_000):0;
  const cooling=state.cooldownUntil>now;
  const qualityScore=state.ewmaQuality*0.40+state.ewmaFreshness*0.35+state.ewmaCompleteness*0.25;
  const score=0.25*(1-index/Math.max(1,priority.length))+0.20*successRate+0.12*latencyScore+0.08*successRecency+0.35*qualityScore-(cooling?0.65:0);
  return {provider,index,score,cooling};
 });
 return rows.sort((a,b)=>Number(a.cooling)-Number(b.cooling)||b.score-a.score||a.index-b.index).map(row=>row.provider);
}

/** Update only after a response has passed the caller's data-quality checks. */
export function recordProviderSuccess(category:ProviderCategory,path:ProviderNetworkPath,provider:string,latencyMs:number,quality:ProviderQuality={},now=Date.now()):void{
 const key=keyOf(category,path,provider),previous=health.get(key),latency=clamp(Number.isFinite(latencyMs)?latencyMs:5000,1,30_000);
 const q=clamp(quality.quality??0.75,0,1),f=clamp(quality.freshness??0.75,0,1),c=clamp(quality.completeness??0.75,0,1);
 health.set(key,{samples:(previous?.samples||0)+1,successes:(previous?.successes||0)+1,failures:previous?.failures||0,ewmaLatencyMs:previous?previous.ewmaLatencyMs*0.7+latency*0.3:latency,ewmaQuality:previous?previous.ewmaQuality*0.7+q*0.3:q,ewmaFreshness:previous?previous.ewmaFreshness*0.7+f*0.3:f,ewmaCompleteness:previous?previous.ewmaCompleteness*0.7+c*0.3:c,lastSuccessAt:now,lastFailureAt:previous?.lastFailureAt||0,consecutiveFailures:0,cooldownUntil:0});
}

/** Failures are isolated per provider, capability and network path. */
export function recordProviderFailure(category:ProviderCategory,path:ProviderNetworkPath,provider:string,now=Date.now()):void{
 const key=keyOf(category,path,provider),previous=health.get(key),failures=(previous?.consecutiveFailures||0)+1;
 const cooldownMs=failures>=4?60_000:failures===3?30_000:failures===2?10_000:2500;
 health.set(key,{samples:(previous?.samples||0)+1,successes:previous?.successes||0,failures:(previous?.failures||0)+1,ewmaLatencyMs:previous?.ewmaLatencyMs||2500,ewmaQuality:previous?.ewmaQuality||0.5,ewmaFreshness:previous?.ewmaFreshness||0.5,ewmaCompleteness:previous?.ewmaCompleteness||0.5,lastSuccessAt:previous?.lastSuccessAt||0,lastFailureAt:now,consecutiveFailures:failures,cooldownUntil:now+cooldownMs});
}

/** Test-only reset hook; no user or device data is persisted. */
export function resetProviderHealthForTests():void{health.clear();}

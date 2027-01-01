export type ProviderCategory="spot"|"candles"|"trades"|"derivatives"|"onchain"|"unlocks"|"sentiment"|"dex";
export type ProviderNetworkPath="vpn"|"direct";
type ProviderHealth={samples:number;successes:number;failures:number;ewmaLatencyMs:number;ewmaQuality:number;ewmaFreshness:number;ewmaCompleteness:number;lastSuccessAt:number;lastFailureAt:number;lastObservedAt:number;consecutiveFailures:number;cooldownUntil:number;};
export type ProviderQuality={quality?:number;freshness?:number;completeness?:number};
const health=new Map<string,ProviderHealth>();
const keyOf=(category:ProviderCategory,path:ProviderNetworkPath,provider:string)=>category+":"+path+":"+provider;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const HALF_LIFE_MS=15*60_000;
const PRIOR_SUCCESS_RATE=2/3;
const PRIOR_LATENCY_MS=2500;
const PRIOR_QUALITY=.75;

/**
 * Rank from local observations only. Evidence decays with a 15-minute half-life,
 * so old outages and old successes cannot permanently distort source priority.
 * Network path and capability health remain isolated; no probing or telemetry.
 */
export function rankProviders<T extends string>(category:ProviderCategory,path:ProviderNetworkPath,priority:readonly T[],now=Date.now()):T[]{
 const rows=priority.map((provider,index)=>{
  const state=health.get(keyOf(category,path,provider));
  const age=state?Math.max(0,now-state.lastObservedAt):Number.POSITIVE_INFINITY,decay=state?Math.pow(.5,age/HALF_LIFE_MS):0;
  const effectiveSamples=(state?.samples||0)*decay;
  const successRate=state?(state.successes*decay+2)/(state.samples*decay+3):PRIOR_SUCCESS_RATE;
  const latency=state?state.ewmaLatencyMs*decay+PRIOR_LATENCY_MS*(1-decay):PRIOR_LATENCY_MS;
  const latencyScore=1-clamp(latency/5000,0,1);
  const quality=state?state.ewmaQuality*decay+PRIOR_QUALITY*(1-decay):PRIOR_QUALITY;
  const freshness=state?state.ewmaFreshness*decay+PRIOR_QUALITY*(1-decay):PRIOR_QUALITY;
  const completeness=state?state.ewmaCompleteness*decay+PRIOR_QUALITY*(1-decay):PRIOR_QUALITY;
  const qualityScore=quality*.40+freshness*.35+completeness*.25;
  const recency=state?.lastSuccessAt?Math.exp(-Math.max(0,now-state.lastSuccessAt)/900_000):0;
  const cooling=!!state&&state.cooldownUntil>now;
  const priorityScore=1-index/Math.max(1,priority.length);
  const score=.25*priorityScore+.20*successRate+.12*latencyScore+.08*recency+.35*qualityScore-(cooling?.65:0);
  return {provider,index,score,cooling};
 });
 return rows.sort((a,b)=>Number(a.cooling)-Number(b.cooling)||b.score-a.score||a.index-b.index).map(row=>row.provider);
}

/** Update only after a response has passed the caller's data-quality checks. */
export function recordProviderSuccess(category:ProviderCategory,path:ProviderNetworkPath,provider:string,latencyMs:number,quality:ProviderQuality={},now=Date.now()):void{
 const key=keyOf(category,path,provider),previous=health.get(key),latency=clamp(Number.isFinite(latencyMs)?latencyMs:5000,1,30_000);
 const q=clamp(quality.quality??.75,0,1),f=clamp(quality.freshness??.75,0,1),c=clamp(quality.completeness??.75,0,1);
 health.set(key,{samples:(previous?.samples||0)+1,successes:(previous?.successes||0)+1,failures:previous?.failures||0,ewmaLatencyMs:previous?previous.ewmaLatencyMs*.7+latency*.3:latency,ewmaQuality:previous?previous.ewmaQuality*.7+q*.3:q,ewmaFreshness:previous?previous.ewmaFreshness*.7+f*.3:f,ewmaCompleteness:previous?previous.ewmaCompleteness*.7+c*.3:c,lastSuccessAt:now,lastFailureAt:previous?.lastFailureAt||0,lastObservedAt:now,consecutiveFailures:0,cooldownUntil:0});
}

/** Failures are isolated per provider, capability and network path. */
export function recordProviderFailure(category:ProviderCategory,path:ProviderNetworkPath,provider:string,now=Date.now()):void{
 const key=keyOf(category,path,provider),previous=health.get(key),failures=(previous?.consecutiveFailures||0)+1;
 const cooldownMs=failures>=4?60_000:failures===3?30_000:failures===2?10_000:2500;
 health.set(key,{samples:(previous?.samples||0)+1,successes:previous?.successes||0,failures:(previous?.failures||0)+1,ewmaLatencyMs:previous?.ewmaLatencyMs||PRIOR_LATENCY_MS,ewmaQuality:previous?.ewmaQuality||PRIOR_QUALITY,ewmaFreshness:previous?.ewmaFreshness||PRIOR_QUALITY,ewmaCompleteness:previous?.ewmaCompleteness||PRIOR_QUALITY,lastSuccessAt:previous?.lastSuccessAt||0,lastFailureAt:now,lastObservedAt:now,consecutiveFailures:failures,cooldownUntil:now+cooldownMs});
}

/** Test-only reset hook; no user or device data is persisted. */
export function resetProviderHealthForTests():void{health.clear();}

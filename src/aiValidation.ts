import type {AIAnalysis} from "./research";
const BIASES=new Set(["bullish","bearish","neutral"]);
const FRAMES=new Set(["15m","1h","4h","1d","1w"]);
const boundedText=(value:unknown,max:number,fallback="")=>typeof value==="string"?value.trim().slice(0,max):fallback;
const boundedList=(value:unknown,maxItems:number,maxLength:number)=>Array.isArray(value)?[...new Set(value.filter((x):x is string=>typeof x==="string").map(x=>x.trim().slice(0,maxLength)).filter(Boolean))].slice(0,maxItems):[];
const finiteRange=(value:unknown,min:number,max:number):number|null=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):null;};

/** Convert untrusted model JSON into a bounded, UI-safe analysis contract. */
export function normalizeAIAnalysis(value:unknown):AIAnalysis{
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("پاسخ مدل هوش مصنوعی معتبر نیست.");
 const raw=value as Record<string,unknown>,bias=String(raw.bias||"");
 const summary=boundedText(raw.summary,1600);
 if(!BIASES.has(bias)||!summary)throw new Error("پاسخ مدل هوش مصنوعی فاقد حکم یا خلاصه معتبر است.");
 const outlook=Array.isArray(raw.timeframeOutlook)?raw.timeframeOutlook.slice(0,7).flatMap(item=>{
  if(!item||typeof item!=="object"||Array.isArray(item))return [];
  const row=item as Record<string,unknown>,timeframe=String(row.timeframe||""),rowBias=String(row.bias||""),reason=boundedText(row.reason,420);
  if(!FRAMES.has(timeframe)||!BIASES.has(rowBias)||!reason)return [];
  return [{timeframe:timeframe as "15m"|"1h"|"4h"|"1d"|"1w",bias:rowBias as "bullish"|"bearish"|"neutral",confidence:finiteRange(row.confidence,0,100)??0,reason,historicalWinRate:row.historicalWinRate===null?null:finiteRange(row.historicalWinRate,0,100),historicalSampleCount:Math.floor(finiteRange(row.historicalSampleCount,0,1_000_000)??0)}];
 }):undefined;
 return {
  bias:bias as AIAnalysis["bias"],
  confidence:finiteRange(raw.confidence,0,100)??0,
  summary,
  bullishFactors:boundedList(raw.bullishFactors,8,320),
  bearishFactors:boundedList(raw.bearishFactors,8,320),
  entryZone:boundedText(raw.entryZone,500,"ناحیه ورود معتبر مشخص نشده است."),
  invalidation:boundedText(raw.invalidation,500,"سطح ابطال مشخص نشده است."),
  targets:boundedList(raw.targets,6,240),
  scenarios:boundedList(raw.scenarios,6,420),
  risks:boundedList(raw.risks,8,320),
  timeHorizon:boundedText(raw.timeHorizon,160,"افق زمانی مشخص نشده است."),
  disclaimer:boundedText(raw.disclaimer,500,"این تحلیل قطعیت یا سود را تضمین نمی‌کند."),
  ...(outlook?.length?{timeframeOutlook:outlook}:{})
 };
}

import type { Candle } from "./analysis";
import type { FlowSnapshot } from "./intelligence";
import type { MarketIndicatorsBundle, InstitutionalIndicator } from "./marketData";

export type VerdictBias = "bullish" | "bearish" | "neutral";
export type VerdictGroup = "technical" | "flow" | "structure";
export type SignalEvidence = {
  id: string;
  label: string;
  group: VerdictGroup;
  bias: VerdictBias;
  score: number;
  confidence: number;
  updatedAt: number;
  maxAgeMs?: number;
  weight?: number;
  sampleCount?: number;
  note: string;
};
export type FusedVerdict = {
  bias: VerdictBias;
  label: string;
  score: number;
  confidence: number;
  agreement: number;
  evidenceCount: number;
  groupCount: number;
  status: "ready" | "conflict" | "weak" | "insufficient";
  reason: string;
};

const clamp=(value:number,min=-1,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:0));
const pct=(value:number)=>Math.max(0,Math.min(100,Number.isFinite(value)?value:0));
const mean=(values:number[])=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:0;
const ema=(values:number[],period:number)=>{if(!values.length)return 0;const k=2/(period+1);let value=values[0];for(let i=1;i<values.length;i++)value=values[i]*k+value*(1-k);return value;};
const labelFor=(bias:VerdictBias)=>bias==="bullish"?"صعودی":bias==="bearish"?"نزولی":"خنثی";

export type ChartTimeframe="5m"|"15m"|"1h"|"4h"|"1d"|"1w"|"1M";
export const flowWindowsByTimeframe:Record<ChartTimeframe,number[]>={"5m":[1/12,.25,.5,1],"15m":[.25,.5,1,4],"1h":[.25,1,4,8],"4h":[1,4,8,24],"1d":[4,8,24,168],"1w":[24,168,720,2160],"1M":[168,720,2160,4320]};
export function getTradeFlowWindowsForTimeframe(timeframe:string):number[]{return [...(flowWindowsByTimeframe[timeframe as ChartTimeframe]||flowWindowsByTimeframe["1h"])];}
const relatedFramesByTimeframe:Record<ChartTimeframe,ChartTimeframe[]>={"5m":["5m","15m","1h"],"15m":["15m","1h","4h"],"1h":["15m","1h","4h"],"4h":["1h","4h","1d"],"1d":["4h","1d","1w"],"1w":["1d","1w","1M"],"1M":["1d","1w","1M"]};
export function getRelatedTimeframes(timeframe:string):ChartTimeframe[]{return [...(relatedFramesByTimeframe[timeframe as ChartTimeframe]||relatedFramesByTimeframe["1h"])];}
export function getTradeFlowWindowWeightsForTimeframe(timeframe:string):number[]{const weights:Record<ChartTimeframe,Record<string,number>>={"5m":{"0.08333333333333333":1.2,"0.25":1,"0.5":.8,"1":.6},"15m":{"0.25":1.2,"0.5":1,"1":.8,"4":.6},"1h":{"0.25":.9,"1":1.2,"4":.9,"8":.7},"4h":{"1":.9,"4":1.2,"8":.9,"24":.7},"1d":{"4":.8,"8":.9,"24":1.2,"168":.7},"1w":{"24":.9,"168":1.2,"720":.9,"2160":.7},"1M":{"168":.9,"720":1.2,"2160":.9,"4320":.7}};return getTradeFlowWindowsForTimeframe(timeframe).map(hours=>weights[timeframe as ChartTimeframe]?.[String(hours)]??.6);}
export function formatFlowWindow(hours:number):string{const labels:Record<string,string>={"0.08333333333333333":"۵ دقیقه","0.25":"۱۵ دقیقه","0.5":"۳۰ دقیقه","1":"۱ ساعت","4":"۴ ساعت","8":"۸ ساعت","24":"۱ روز","168":"۷ روز","720":"۳۰ روز","2160":"۹۰ روز","4320":"۱۸۰ روز"};return labels[String(hours)]||String(hours)+"h";}


export function closedCandlesForTimeframe(input:Candle[],timeframe:string,now=Date.now()):Candle[]{
 const duration:Record<string,number>={"5m":300_000,"15m":900_000,"1h":3_600_000,"4h":14_400_000,"1d":86_400_000,"1w":604_800_000};
 const byTime=new Map<number,Candle>();
 for(const c of input){
  if(![c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)||c.time<0||c.open<=0||c.high<=0||c.low<=0||c.close<=0||c.volume<0||c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close,c.high))continue;
  const closed=timeframe==="1M"?(()=>{const end=new Date(c.time);end.setUTCMonth(end.getUTCMonth()+1);return end.getTime()<=now;})():(()=>{const ms=duration[timeframe];return !ms||c.time+ms<=now;})();
  if(closed)byTime.set(c.time,c);
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time);
}

export function calculateOscillatorVerdict(input:Candle[],maxAgeMs=7*24*60*60*1000):SignalEvidence|null{
 const byTime=new Map<number,Candle>();
 for(const c of input){if([c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.close>0&&c.high>=c.low&&c.volume>=0)byTime.set(c.time,c);}
 const rows=[...byTime.values()].sort((a,b)=>a.time-b.time).slice(-300);
 if(rows.length<60)return null;
 const closes=rows.map(c=>c.close),last=rows[rows.length-1],e20=ema(closes,20),e50=ema(closes,50),e200=ema(closes,200),has200=rows.length>=200;
 const emaScore=e20>e50&&(!has200||last.close>e200)?1:e20<e50&&(!has200||last.close<e200)?-1:last.close>e50?.45:last.close<e50?-.45:0;
 let gains=0,losses=0;
 for(let i=1;i<=14;i++){const change=closes[i]-closes[i-1];gains+=Math.max(0,change);losses+=Math.max(0,-change);}
 let avgGain=gains/14,avgLoss=losses/14;
 for(let i=15;i<closes.length;i++){const change=closes[i]-closes[i-1];avgGain=(avgGain*13+Math.max(0,change))/14;avgLoss=(avgLoss*13+Math.max(0,-change))/14;}
 const rsi=avgLoss===0?100:100-100/(1+avgGain/avgLoss),rsiScore=rsi>55?1:rsi<45?-1:clamp((rsi-50)/10);
 let fast=closes[0],slow=closes[0];const macdLine:number[]=[];
 for(let i=0;i<closes.length;i++){if(i>0){fast+=2/13*(closes[i]-fast);slow+=2/27*(closes[i]-slow);}macdLine.push(fast-slow);}
 const macd=macdLine[macdLine.length-1],macdSignal=ema(macdLine,9),macdScore=macd>macdSignal?1:macd<macdSignal?-1:0;
 const bb=closes.slice(-20),bbMean=mean(bb),sd=Math.sqrt(mean(bb.map(v=>(v-bbMean)**2))),width=4*sd,percentB=width>0?(last.close-(bbMean-2*sd))/width*100:50;
 const bbScore=percentB>=60?1:percentB<=40?-1:0;
 const utcDay=Date.UTC(new Date(last.time).getUTCFullYear(),new Date(last.time).getUTCMonth(),new Date(last.time).getUTCDate());
 const session=rows.filter(c=>c.time>=utcDay),sessionVolume=session.reduce((sum,c)=>sum+Math.max(0,c.volume),0);
 const vwap=sessionVolume>0?session.reduce((sum,c)=>sum+((c.high+c.low+c.close)/3)*Math.max(0,c.volume),0)/sessionVolume:null;
 const vwapScore=vwap===null?0:last.close>vwap?1:last.close<vwap?-1:0;
 const obvRows=rows.slice(-21);let obv=0,totalVolume=0;
 for(let i=1;i<obvRows.length;i++){const volume=Math.max(0,obvRows[i].volume);totalVolume+=volume;if(obvRows[i].close>obvRows[i-1].close)obv+=volume;else if(obvRows[i].close<obvRows[i-1].close)obv-=volume;}
 const obvScore=totalVolume>0?clamp(obv/totalVolume*2):-0;
 const ranges=rows.map((c,i)=>i===0?c.high-c.low:Math.max(c.high-c.low,Math.abs(c.high-rows[i-1].close),Math.abs(c.low-rows[i-1].close)));
 const atr:number[]=Array(rows.length).fill(0);let atrValue=mean(ranges.slice(0,10));atr[9]=atrValue;
 for(let i=10;i<rows.length;i++){atrValue=(atrValue*9+ranges[i])/10;atr[i]=atrValue;}
 let finalUpper=0,finalLower=0,direction=1;
 for(let i=9;i<rows.length;i++){
  const mid=(rows[i].high+rows[i].low)/2,basicUpper=mid+3*atr[i],basicLower=mid-3*atr[i];
  if(i===9){finalUpper=basicUpper;finalLower=basicLower;direction=rows[i].close>=mid?1:-1;continue;}
  const previousUpper=finalUpper,previousLower=finalLower;
  finalUpper=basicUpper<previousUpper||rows[i-1].close>previousUpper?basicUpper:previousUpper;
  finalLower=basicLower>previousLower||rows[i-1].close<previousLower?basicLower:previousLower;
  if(direction<0&&rows[i].close>finalUpper)direction=1;else if(direction>0&&rows[i].close<finalLower)direction=-1;
 }
 const superTrendScore=direction;
 const votes=[{score:emaScore,weight:1.2},{score:rsiScore,weight:.8},{score:macdScore,weight:1.0},{score:bbScore,weight:.55},{score:vwapScore,weight:.8},{score:obvScore,weight:.8},{score:superTrendScore,weight:1.0}];
 const totalWeight=votes.reduce((sum,v)=>sum+v.weight,0),score=clamp(votes.reduce((sum,v)=>sum+v.score*v.weight,0)/totalWeight);
 const gross=votes.reduce((sum,v)=>sum+Math.abs(v.score)*v.weight,0),agreement=gross>0?Math.abs(votes.reduce((sum,v)=>sum+v.score*v.weight,0))/gross:0;
 const bias:VerdictBias=score>=.16&&agreement>=.28?"bullish":score<=-.16&&agreement>=.28?"bearish":"neutral";
 const confidence=Math.round(Math.min(88,30+Math.abs(score)*40+agreement*18));
 const directional=votes.filter(v=>Math.abs(v.score)>.05).length;
 return {id:"oscillators",label:"جمع‌بندی اسیلاتورها",group:"technical",bias,score,confidence,updatedAt:last.time,maxAgeMs,weight:1,sampleCount:directional,note:"هم‌جهتی "+directional+" رأی از ۷ مؤلفه؛ RSI "+rsi.toFixed(1)+"، EMA20/50 و MACD، بولینگر، VWAP، OBV و SuperTrend."};
}

function metricScore(metric:InstitutionalIndicator):number|null{
 if(metric.signal==="unavailable")return null;
 const raw=metric.score===null?null:clamp((metric.score-50)/50);
 if(metric.signal==="bullish")return raw===null ? .35 : Math.max(.18,Math.abs(raw));
 if(metric.signal==="bearish")return raw===null ? -.35 : -Math.max(.18,Math.abs(raw));
 if(metric.signal==="neutral")return raw===null?null:Math.abs(raw)>=.15?raw:0;
 return raw;
}
export function buildInstitutionalVerdict(bundle:MarketIndicatorsBundle|null):SignalEvidence|null{
 if(!bundle)return null;
 const definitions:{key:keyof MarketIndicatorsBundle;label:string;weight:number}[]=[
  {key:"etfFlow",label:"جریان ETF",weight:.9},
  {key:"longTermHolders",label:"هولدرهای بلندمدت",weight:.85},
  {key:"whales",label:"معاملات درشت",weight:1.2},
  {key:"spotDemand",label:"تقاضای اسپات",weight:1.25},
  {key:"smartAccumulation",label:"پول هوشمند",weight:1.2},
  {key:"orderBookImbalance",label:"عدم‌تعادل عمق سفارش",weight:.7},
  {key:"fundingRate",label:"فاندینگ",weight:.55},
  {key:"openInterest",label:"Open Interest",weight:.7},
  {key:"longShortRatio",label:"لانگ/شورت",weight:.5},
  {key:"derivativesPositioning",label:"موقعیت مشتقات",weight:.65}
 ];
 const usable=definitions.flatMap(def=>{
  if(def.key==="orderBookImbalance"&&bundle.smartAccumulation&&metricScore(bundle.smartAccumulation)!==null&&Date.now()-(bundle.smartAccumulation.updatedAt||bundle.fetchedAt||0)<=60*60*1000&&(bundle.smartAccumulation.updatedAt||bundle.fetchedAt||0)<=Date.now()+60_000)return [];
  const metric=bundle[def.key] as InstitutionalIndicator|undefined;
  if(!metric||typeof metric!=="object"||!("signal" in metric))return [];
  const updatedAt=metric.updatedAt||bundle.fetchedAt||0;
  if(!updatedAt||Date.now()-updatedAt>60*60*1000||updatedAt>Date.now()+60_000)return [];
  const score=metricScore(metric);
  if(score===null)return [];
  return [{...def,score,updatedAt,source:metric.source||"منبع نامشخص"}];
 });
 if(usable.length<2)return null;
 const weight=usable.reduce((sum,x)=>sum+x.weight,0),score=clamp(usable.reduce((sum,x)=>sum+x.score*x.weight,0)/weight);
 const gross=usable.reduce((sum,x)=>sum+Math.abs(x.score)*x.weight,0),agreement=gross>0?Math.abs(usable.reduce((sum,x)=>sum+x.score*x.weight,0))/gross:0;
 const bias:VerdictBias=score>=.16&&agreement>=.3?"bullish":score<=-.16&&agreement>=.3?"bearish":"neutral";
 const confidence=Math.round(Math.min(86,35+usable.length*3+agreement*25+Math.abs(score)*20));
 return {id:"capital-flow",label:"جریان سرمایه و بازیگران بزرگ",group:"flow",bias,score,confidence,updatedAt:Math.max(...usable.map(x=>x.updatedAt)),maxAgeMs:60*60*1000,weight:1.15,sampleCount:usable.length,note:usable.length+" شاخص معتبر؛ "+usable.map(x=>x.label+" ("+x.source+")").join("، ")+"؛ داده ناموجود به‌عنوان سیگنال خنثی شمرده نشده است."};
}

export function buildTradeFlowVerdict(flows:Array<FlowSnapshot|null>,timeframe="1h"):SignalEvidence|null{
 const windowWeights=getTradeFlowWindowWeightsForTimeframe(timeframe),valid:Array<{score:number;weight:number;updatedAt:number;trades:number;large:number;window:string;sourceCount:number}>=[];
 flows.forEach((flow,index)=>{
  if(!flow||flow.coverage!=="sampled"||!flow.updatedAt||Date.now()-flow.updatedAt>30*60*1000||flow.updatedAt>Date.now()+60_000)return;
  let directionalScore:number|null=null;
  if(flow.marketKind==="DEX"){
   if((flow.tradeCount||0)<3||!Number.isFinite(flow.buyRatio))return;
   directionalScore=clamp((flow.buyRatio-.5)*2);
  }else{
   const total=Math.max(0,flow.buyUsd)+Math.max(0,flow.sellUsd);
   if(total<=0)return;
   const net=clamp((flow.buyUsd-flow.sellUsd)/total);
   const largeTotal=Math.max(0,flow.largeBuyUsd)+Math.max(0,flow.largeSellUsd);
   const largeScore=largeTotal>0?clamp((flow.largeBuyUsd-flow.largeSellUsd)/largeTotal):null;
   directionalScore=largeScore===null?net:clamp(net*.7+largeScore*.3);
  }
  const trades=Math.max(0,flow.tradeCount||0),large= Math.max(0,flow.largeTradeCount||0);
  valid.push({score:directionalScore,weight:windowWeights[index]||.6,updatedAt:flow.updatedAt,trades,large,window:formatFlowWindow(flow.windowHours),sourceCount:flow.sourceCount||1});
 });
 if(!valid.length)return null;
 const totalWeight=valid.reduce((sum,x)=>sum+x.weight,0),score=clamp(valid.reduce((sum,x)=>sum+x.score*x.weight,0)/totalWeight);
 const gross=valid.reduce((sum,x)=>sum+Math.abs(x.score)*x.weight,0),agreement=gross>0?Math.abs(valid.reduce((sum,x)=>sum+x.score*x.weight,0))/gross:0;
 const bias:VerdictBias=score>=.12&&agreement>=.28?"bullish":score<=-.12&&agreement>=.28?"bearish":"neutral";
 const sourceCount=Math.max(...valid.map(x=>x.sourceCount)),tradeCount=valid.reduce((sum,x)=>sum+x.trades,0),largeCount=valid.reduce((sum,x)=>sum+x.large,0);
 const confidence=Math.round(Math.min(88,35+Math.min(20,sourceCount*5)+Math.min(18,Math.log10(Math.max(1,tradeCount))*7)+agreement*15+(largeCount>0?8:0)));
 return {id:"trade-flow",label:"جریان معاملات",group:"flow",bias,score,confidence,updatedAt:Math.max(...valid.map(x=>x.updatedAt)),maxAgeMs:30*60*1000,weight:1,sampleCount:tradeCount,note:"بازه‌های معتبر: "+valid.map(x=>x.window).join("، ")+"؛ "+sourceCount+" منبع؛ "+tradeCount+" معامله نمونه و "+largeCount+" معامله درشت. این نمونه، کل معاملات بازار نیست."};
}

export function buildLitVerdict(bias:VerdictBias,confirmedCount:number,rows:Array<{result?:{updatedAt:number}|null}>):SignalEvidence|null{
 const available=rows.filter(row=>row.result);
 if(!available.length)return null;
 const updatedAt=Math.max(...available.map(row=>row.result?.updatedAt||0));
 const score=bias==="bullish"?Math.min(.8,.35+confirmedCount*.15):bias==="bearish"?-Math.min(.8,.35+confirmedCount*.15):0;
 return {id:"lit",label:"ساختار بازار LIT",group:"structure",bias,score,confidence:Math.min(82,42+confirmedCount*12+Math.max(0,available.length-1)*3),updatedAt,maxAgeMs:7*24*60*60*1000,weight:1,sampleCount:confirmedCount,note:confirmedCount+" تایم‌فریم دارای ساختار تأییدشده از "+available.length+" تایم‌فریم در دسترس."};
}

export function fuseMarketVerdicts(input:Array<SignalEvidence|null>,now=Date.now()):FusedVerdict{
 const valid=input.filter((item):item is SignalEvidence=>!!item&&Number.isFinite(item.score)&&Number.isFinite(item.confidence)&&item.updatedAt>0&&item.updatedAt<=now+60_000&&(!item.maxAgeMs||now-item.updatedAt<=item.maxAgeMs));
 const groupConfig:Record<VerdictGroup,number>={technical:1.15,flow:1.2,structure:1.0};
 const groups=Array.from(new Set(valid.map(x=>x.group)));
 const groupRows=groups.map(group=>{
  const rows=valid.filter(x=>x.group===group),weights=rows.map(x=>(x.weight||1)*(.45+.55*pct(x.confidence)/100));
  const sum=weights.reduce((a,b)=>a+b,0),signed=rows.reduce((total,row,i)=>total+clamp(row.score)*weights[i],0),gross=rows.reduce((total,row,i)=>total+Math.abs(clamp(row.score))*weights[i],0);
  return {group,score:sum?signed/sum:0,agreement:gross?Math.abs(signed)/gross:0,weight:groupConfig[group]};
 });
 const weight=groupRows.reduce((sum,x)=>sum+x.weight,0),signed=groupRows.reduce((sum,x)=>sum+x.score*x.weight,0),gross=groupRows.reduce((sum,x)=>sum+Math.abs(x.score)*x.weight,0);
 const score=weight?clamp(signed/weight):0,agreement=gross?Math.abs(signed)/gross:0,evidenceCount=valid.length,groupCount=groups.length;
 if(evidenceCount<3||groupCount<3)return {bias:"neutral",label:"داده کافی نیست",score,confidence:0,agreement,evidenceCount,groupCount,status:"insufficient",reason:"برای حکم اصلی، حداقل ۳ شاهد معتبر از هر سه حوزه تکنیکال، جریان سرمایه/معاملات و ساختار بازار لازم است."};
 const confidence=Math.round(Math.min(95,(20+Math.abs(score)*35+agreement*25+Math.min(1,evidenceCount/6)*12+Math.min(1,groupCount/3)*8)*(valid.reduce((s,x)=>s+pct(x.confidence)/100,0)/evidenceCount)));
 if(agreement<.35)return {bias:"neutral",label:"انتظار · تعارض سیگنال‌ها",score,confidence,agreement,evidenceCount,groupCount,status:"conflict",reason:"جهت شواهد مستقل هم‌سو نیست؛ تا رفع تعارض، حکم خرید یا فروش صادر نمی‌شود."};
 if(score>=.2)return {bias:"bullish",label:score>=.48?"صعودی قوی":"صعودی",score,confidence,agreement,evidenceCount,groupCount,status:"ready",reason:"شواهد تکنیکال، جریان سرمایه و ساختار بازار در مجموع برتری سمت خریداران را نشان می‌دهند؛ ورود همچنان به تأیید قیمت و مدیریت ریسک نیاز دارد."};
 if(score<=-.2)return {bias:"bearish",label:score<=-.48?"نزولی قوی":"نزولی",score,confidence,agreement,evidenceCount,groupCount,status:"ready",reason:"شواهد تکنیکال، جریان سرمایه و ساختار بازار در مجموع برتری سمت فروشندگان را نشان می‌دهند؛ برای موقعیت خرید عجله نکن."};
 return {bias:"neutral",label:"خنثی · انتظار",score,confidence,agreement,evidenceCount,groupCount,status:"weak",reason:"شواهد برای برتری معنادار خریداران یا فروشندگان کافی نیست؛ منتظر شکست معتبر و تأیید حجم بمان."};
}

export const verdictLabelFa=(bias:VerdictBias)=>labelFor(bias);

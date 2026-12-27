#!/usr/bin/env node
/**
 * Controlled staging-only load probe. Never point this at production.
 * Required: BASE_URL=https://<isolated-staging-host> CONFIRM_STAGING=yes
 * Optional: LOAD_PATH=/health or /api/market/quote?symbol=BTC
 *           CONCURRENCY=10,25,50,100,250,500,1000 REQUESTS_PER_LEVEL=1000
 */
import { performance } from "node:perf_hooks";

const rawBase=process.env.BASE_URL;
if(!rawBase)throw new Error("BASE_URL is required");
const base=new URL(rawBase);
if(base.protocol!=="https:")throw new Error("Staging load tests require HTTPS");
if(process.env.CONFIRM_STAGING!=="yes")throw new Error("Set CONFIRM_STAGING=yes only after confirming this is an isolated staging deployment");
if(base.hostname==="crypto-radar-alerts.love-elshan.workers.dev"||base.hostname.startsWith("crypto-radar-alerts.")||(base.hostname.endsWith(".workers.dev")&&!base.hostname.startsWith("crypto-radar-loadtest-")))throw new Error("Refusing to load-test a production/default Workers hostname; use the isolated crypto-radar-loadtest-staging host");
const path=process.env.LOAD_PATH||"/health";
const target=new URL(path,base);
const quotePath=target.pathname==="/api/market/quote";
if(path!=="/health"&&!quotePath)throw new Error("LOAD_PATH must be /health or /api/market/quote with query parameters");
if(quotePath&&!/^[A-Z0-9]{2,15}$/i.test(target.searchParams.get("symbol")||""))throw new Error("Quote load tests require a valid symbol query parameter");
const loadToken=process.env.LOAD_TEST_TOKEN||"";
if(quotePath&&!loadToken)throw new Error("LOAD_TEST_TOKEN is required for quote load tests");
const symbols=(process.env.LOAD_SYMBOLS||"").split(",").map(x=>x.trim().toUpperCase()).filter(x=>/^[A-Z0-9]{2,15}$/.test(x));
const levels=(process.env.CONCURRENCY||"10,25,50,100,250,500,1000").split(",").map(Number);
if(!levels.length||levels.some(n=>!Number.isInteger(n)||n<1||n>1000))throw new Error("CONCURRENCY values must be integers from 1 to 1000");
const requestsPerLevel=Number(process.env.REQUESTS_PER_LEVEL||1000);
if(!Number.isInteger(requestsPerLevel)||requestsPerLevel<1||requestsPerLevel>10000)throw new Error("REQUESTS_PER_LEVEL must be an integer from 1 to 10000");
const url=new URL(path,base);
const percentile=(sorted,p)=>sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]||0;
async function runLevel(concurrency){
 const samples=[],statuses={},cacheStatuses={},errors=[];
 let next=0,completed=0;
 const start=performance.now();
 async function worker(){
  while(true){
   const index=next++;
   if(index>=requestsPerLevel)return;
   const t=performance.now();
   try{
    const requestUrl=new URL(url);
    if(quotePath&&symbols.length)requestUrl.searchParams.set("symbol",symbols[index%symbols.length]);
    const headers={accept:"application/json","cache-control":"no-cache"};
    if(loadToken){headers["x-load-test-token"]=loadToken;headers["x-load-test-ip"]="sim-user-"+Math.floor(index/Math.max(1,symbols.length));}
    const response=await fetch(requestUrl,{headers,signal:AbortSignal.timeout(15000)});
    const responseBody=await response.text();
    samples.push(performance.now()-t);
    statuses[response.status]=(statuses[response.status]||0)+1;
    const cacheStatus=response.headers.get("x-price-cache")||"not-reported";
    cacheStatuses[cacheStatus]=(cacheStatuses[cacheStatus]||0)+1;
    if(!response.ok&&errors.length<8)errors.push("HTTP "+response.status+" "+responseBody.slice(0,180));
   }catch(error){statuses.NETWORK_ERROR=(statuses.NETWORK_ERROR||0)+1;if(errors.length<8)errors.push(String(error?.message||error));}
   completed++;
  }
 }
 await Promise.all(Array.from({length:Math.min(concurrency,requestsPerLevel)},worker));
 const duration=(performance.now()-start)/1000;
 samples.sort((a,b)=>a-b);
 return {concurrency,requests:requestsPerLevel,completed,durationSeconds:Number(duration.toFixed(2)),rps:Number((completed/duration).toFixed(2)),p50Ms:Number(percentile(samples,.50).toFixed(1)),p95Ms:Number(percentile(samples,.95).toFixed(1)),p99Ms:Number(percentile(samples,.99).toFixed(1)),statuses,cacheStatuses,errors};
}
async function prewarmQuoteCache(){
 if(!quotePath||!symbols.length)return;
 const source=target.searchParams.get("source")||"";
 for(const symbol of symbols){
  const requestUrl=new URL(url);requestUrl.searchParams.set("symbol",symbol);
  const headers={accept:"application/json"};if(loadToken){headers["x-load-test-token"]=loadToken;headers["x-load-test-ip"]="prewarm-"+symbol;}
  const response=await fetch(requestUrl,{headers,signal:AbortSignal.timeout(15000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok||!(Number(body.selected?.price)>0)||(source&&body.selected?.source!==source))throw new Error("Quote-cache prewarm failed for "+symbol+": HTTP "+response.status+" "+JSON.stringify(body).slice(0,200));
  console.log("CACHE PREWARM",JSON.stringify({symbol,source:body.selected.source,priceAvailable:true,cacheStatus:response.headers.get("x-price-cache")||"not-reported"}));
 }
}
console.log("STAGING LOAD TEST ONLY",JSON.stringify({host:base.host,path,levels,requestsPerLevel,simulatedSymbols:symbols.length?symbols:undefined,quotePath,authenticated:!quotePath||Boolean(loadToken)}));
await prewarmQuoteCache();
for(const level of levels){
 const result=await runLevel(level);
 console.log(JSON.stringify(result));
 if(result.completed!==requestsPerLevel||result.statuses["200"]!==requestsPerLevel||result.errors.length)throw new Error("Load test failed at concurrency "+level+": "+JSON.stringify(result));
}

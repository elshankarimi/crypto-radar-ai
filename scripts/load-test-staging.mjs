#!/usr/bin/env node
/**
 * Controlled staging-only market API load probe. Never point this at production.
 * Required: BASE_URL=https://<isolated-staging-host> CONFIRM_STAGING=yes LOAD_TEST_TOKEN=<ephemeral>
 * Quote modes: /api/market/quote (single) or /api/market/quotes (batch of up to six CEX spot assets).
 */
import { performance } from "node:perf_hooks";

const rawBase=process.env.BASE_URL;
if(!rawBase)throw new Error("BASE_URL is required");
const base=new URL(rawBase);
if(base.protocol!=="https:")throw new Error("Staging load tests require HTTPS");
if(process.env.CONFIRM_STAGING!=="yes")throw new Error("Set CONFIRM_STAGING=yes only after confirming this is an isolated staging deployment");
if(base.hostname==="crypto-radar-alerts.love-elshan.workers.dev"||base.hostname.startsWith("crypto-radar-alerts.")||(base.hostname.endsWith(".workers.dev")&&!base.hostname.startsWith("crypto-radar-loadtest-")))throw new Error("Refusing to load-test a production/default Workers hostname; use the isolated crypto-radar-loadtest host");
const path=process.env.LOAD_PATH||"/health";
const target=new URL(path,base);
const singleQuotePath=target.pathname==="/api/market/quote";
const batchQuotePath=target.pathname==="/api/market/quotes";
const quotePath=singleQuotePath||batchQuotePath;
if(path!=="/health"&&!quotePath)throw new Error("LOAD_PATH must be /health, /api/market/quote or /api/market/quotes");
const symbols=(process.env.LOAD_SYMBOLS||"").split(",").map(x=>x.trim().toUpperCase()).filter(x=>/^[A-Z0-9]{2,15}$/.test(x));
if(quotePath&&(!symbols.length||symbols.length>(batchQuotePath?6:1000)))throw new Error(batchQuotePath?"Batch quote load tests require one to six symbols":"Quote load tests require valid symbols");
const loadToken=process.env.LOAD_TEST_TOKEN||"";
if(quotePath&&!loadToken)throw new Error("LOAD_TEST_TOKEN is required for quote load tests");
const levels=(process.env.CONCURRENCY_LEVELS||process.env.CONCURRENCY||"10,25,50,100,250,500,1000").split(",").map(Number);
if(!levels.length||levels.some(n=>!Number.isInteger(n)||n<1||n>1000))throw new Error("CONCURRENCY values must be integers from 1 to 1000");
const requestsPerLevel=Number(process.env.REQUESTS_PER_LEVEL||1000);
if(!Number.isInteger(requestsPerLevel)||requestsPerLevel<1||requestsPerLevel>10000)throw new Error("REQUESTS_PER_LEVEL must be an integer from 1 to 10000");
const url=new URL(path,base);
const requestedSource=target.searchParams.get("source")||"";
const ipPoolSize=Math.max(1,Math.min(1000,Number(process.env.IP_POOL_SIZE||requestsPerLevel)));
const networkMode=target.searchParams.get("networkMode")==="vpn"?"vpn":"fallback";
const percentile=(sorted,p)=>sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]||0;

async function runLevel(concurrency){
 const samples=[],statuses={},cacheStatuses={},errors=[];
 let next=0,completed=0,totalQuotes=0,validQuotes=0,cacheHits=0,cacheMisses=0;
 const start=performance.now();
 async function worker(){
  while(true){
   const index=next++;
   if(index>=requestsPerLevel)return;
   const t=performance.now();
   try{
    const requestUrl=new URL(url);
    const headers={accept:"application/json","cache-control":"no-cache","x-load-test-token":loadToken,"x-load-test-ip":"sim-user-"+(index%ipPoolSize)};
    const options={method:"GET",headers,signal:AbortSignal.timeout(20000)};
    if(batchQuotePath){
     options.method="POST";
     headers["content-type"]="application/json";
     options.body=JSON.stringify({assets:symbols.map(symbol=>({symbol})),source:requestedSource,networkMode});
    }else if(singleQuotePath){
     requestUrl.searchParams.set("symbol",symbols[index%symbols.length]);
    }
    const response=await fetch(requestUrl,options);
    const responseBody=await response.text();
    samples.push(performance.now()-t);
    statuses[response.status]=(statuses[response.status]||0)+1;
    const cacheStatus=response.headers.get("x-price-cache")||"not-reported";
    cacheStatuses[cacheStatus]=(cacheStatuses[cacheStatus]||0)+1;
    if(!response.ok){
     if(errors.length<8)errors.push("HTTP "+response.status+" "+responseBody.slice(0,240));
    }else if(quotePath){
     let data={};try{data=JSON.parse(responseBody);}catch{}
     if(batchQuotePath){
      const quotes=Array.isArray(data.quotes)?data.quotes:[];
      totalQuotes+=symbols.length;
      const valid=quotes.filter(item=>item?.selected&&Number(item.selected.price)>0&&(!requestedSource||item.selected.source===requestedSource)).length;
      validQuotes+=valid;
      cacheHits+=Number(data.cacheHits)||0;cacheMisses+=Number(data.cacheMisses)||0;
      if(quotes.length!==symbols.length||valid!==symbols.length){if(errors.length<8)errors.push("Incomplete batch quotes: "+JSON.stringify({expected:symbols.length,returned:quotes.length,valid,source:requestedSource,body:data}).slice(0,300));}
     }else{
      totalQuotes++;const selected=data.selected;
      if(selected&&Number(selected.price)>0&&(!requestedSource||selected.source===requestedSource))validQuotes++;
      else if(errors.length<8)errors.push("Missing selected spot quote: "+responseBody.slice(0,240));
     }
    }
   }catch(error){statuses.NETWORK_ERROR=(statuses.NETWORK_ERROR||0)+1;if(errors.length<8)errors.push(String(error?.message||error));}
   completed++;
  }
 }
 await Promise.all(Array.from({length:Math.min(concurrency,requestsPerLevel)},worker));
 const duration=(performance.now()-start)/1000;samples.sort((a,b)=>a-b);
 return {concurrency,requests:requestsPerLevel,completed,durationSeconds:Number(duration.toFixed(2)),rps:Number((completed/duration).toFixed(2)),p50Ms:Number(percentile(samples,.50).toFixed(1)),p95Ms:Number(percentile(samples,.95).toFixed(1)),p99Ms:Number(percentile(samples,.99).toFixed(1)),statuses,cacheStatuses,totalQuotes,validQuotes,cacheHits,cacheMisses,errors};
}

async function clearMarketQuoteCache(){
 if(!batchQuotePath)return;
 const response=await fetch(new URL("/api/loadtest/market-cache/clear",base),{
  method:"POST",
  headers:{"x-load-test-token":loadToken},
  signal:AbortSignal.timeout(10000)
 });
 const body=await response.json().catch(()=>({}));
 if(!response.ok||body.cleared!==true)throw new Error("Could not clear isolated market cache: HTTP "+response.status+" "+JSON.stringify(body).slice(0,200));
 console.log("COLD CACHE RESET",JSON.stringify({cleared:true,isolatedHost:base.host}));
}

async function prewarmQuoteCache(){
 if(!quotePath)return;
 for(const symbol of symbols){
  const requestUrl=new URL("/api/market/quote",base);
  requestUrl.searchParams.set("symbol",symbol);
  if(requestedSource)requestUrl.searchParams.set("source",requestedSource);
  requestUrl.searchParams.set("networkMode",networkMode);
  const headers={accept:"application/json","x-load-test-token":loadToken,"x-load-test-ip":"prewarm-"+symbol};
  const response=await fetch(requestUrl,{headers,signal:AbortSignal.timeout(15000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok||!(Number(body.selected?.price)>0)||(requestedSource&&body.selected?.source!==requestedSource))throw new Error("Quote-cache prewarm failed for "+symbol+": HTTP "+response.status+" "+JSON.stringify(body).slice(0,240));
  console.log("CACHE PREWARM",JSON.stringify({symbol,source:body.selected.source,priceAvailable:true,cacheStatus:response.headers.get("x-price-cache")||"not-reported"}));
 }
}
console.log("STAGING LOAD TEST ONLY",JSON.stringify({host:base.host,path,levels,requestsPerLevel,simulatedSymbols:symbols,quotePath,batchQuotePath,ipPoolSize,requestedSource:requestedSource||"AUTO",authenticated:!quotePath||Boolean(loadToken)}));
if(batchQuotePath){
 await clearMarketQuoteCache();
 const coldConcurrency=Math.max(...levels);
 const cold=await runLevel(coldConcurrency);
 console.log("COLD CACHE LOAD",JSON.stringify(cold));
 if(cold.completed!==requestsPerLevel||cold.statuses["200"]!==requestsPerLevel||cold.errors.length||cold.validQuotes!==cold.totalQuotes)throw new Error("Cold-cache load test failed at concurrency "+coldConcurrency+": "+JSON.stringify(cold));
}
await prewarmQuoteCache();
for(const level of levels){
 const result=await runLevel(level);
 console.log(JSON.stringify(result));
 if(result.completed!==requestsPerLevel||result.statuses["200"]!==requestsPerLevel||result.errors.length||result.validQuotes!==result.totalQuotes)throw new Error("Load test failed at concurrency "+level+": "+JSON.stringify(result));
}

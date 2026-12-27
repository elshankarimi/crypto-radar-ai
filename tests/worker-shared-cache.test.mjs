import test from "node:test";
import assert from "node:assert/strict";
import worker, { getCoinbaseProducts, getEdgeJsonCache, withSharedEdgeQuoteCache } from "../cloudflare/worker.js";

function mockCache(){
  const entries=new Map();
  return {
    entries,
    async match(request){const value=entries.get(request.url);return value?value.clone():undefined;},
    async put(request,response){entries.set(request.url,response.clone());},
    async delete(request){return entries.delete(request.url);}
  };
}

test("shared edge quote cache coalesces concurrent requests and serves fresh hits",async()=>{
  const previous=globalThis.caches;
  const cache=mockCache();
  globalThis.caches={default:cache};
  try{
    const request=new Request("https://worker.test/api/market/quote?symbol=BTC&source=Binance");
    let calls=0;
    const produce=async()=>{
      calls++;
      await new Promise(resolve=>setTimeout(resolve,15));
      return new Response(JSON.stringify({selected:{source:"Binance",market:"CEX",price:90000,receivedAt:Date.now()}}),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
    };
    const responses=await Promise.all(Array.from({length:32},()=>withSharedEdgeQuoteCache(request,produce)));
    assert.equal(calls,1,"same-edge concurrent requests share one upstream quote fetch");
    assert.ok(responses.every(response=>response.status===200));
    const hit=await withSharedEdgeQuoteCache(request,produce);
    assert.equal(calls,1,"fresh shared cache hit does not refetch upstream");
    assert.equal(hit.headers.get("x-price-cache"),"HIT");
    assert.equal(hit.headers.get("cache-control"),"no-store","clients must not retain live quotes beyond Worker cache policy");
    assert.equal((await hit.json()).selected.source,"Binance");
  }finally{
    if(previous===undefined)delete globalThis.caches;else globalThis.caches=previous;
  }
});

test("shared edge quote cache isolates sources and never caches failures or invalid prices",async()=>{
  const previous=globalThis.caches;
  const cache=mockCache();
  globalThis.caches={default:cache};
  try{
    let calls=0;
    const request=(source)=>new Request("https://worker.test/api/market/quote?symbol=BTC&source="+source);
    const valid=async()=>{calls++;return new Response(JSON.stringify({selected:{source:"Coinbase",price:90001,receivedAt:Date.now()}}),{status:200});};
    await withSharedEdgeQuoteCache(request("Coinbase"),valid);
    await withSharedEdgeQuoteCache(request("Binance"),valid);
    assert.equal(calls,2,"different manually selected sources use different cache keys");
    const failed=async()=>new Response(JSON.stringify({error:"upstream unavailable"}),{status:502});
    await withSharedEdgeQuoteCache(request("Bybit"),failed);
    assert.equal(cache.entries.size,2,"failed responses are not stored");
    const invalid=async()=>new Response(JSON.stringify({selected:{source:"Binance",price:0,receivedAt:Date.now()}}),{status:200});
    await withSharedEdgeQuoteCache(request("KuCoin"),invalid);
    assert.equal(cache.entries.size,2,"invalid or empty quote payloads are not stored");
  }finally{
    if(previous===undefined)delete globalThis.caches;else globalThis.caches=previous;
  }
});


test("shared edge JSON cache coalesces public feed and indicator fetches without KV",async()=>{
  const previous=globalThis.caches;
  const cache=mockCache();globalThis.caches={default:cache};
  try{
    const env={EDGE_CACHE_ORIGIN:"https://worker.test"};
    let calls=0;
    const loader=async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,12));return {items:[{id:"btc-news"}],updatedAt:123};};
    const values=await Promise.all(Array.from({length:40},()=>getEdgeJsonCache(env,"news-feed:top",60,loader)));
    assert.equal(calls,1,"concurrent requests share one upstream public-feed fetch");
    assert.ok(values.every(value=>value.items[0].id==="btc-news"));
    const hit=await getEdgeJsonCache(env,"news-feed:top",60,async()=>{calls++;return null;});
    assert.equal(calls,1,"fresh edge JSON cache hit avoids another upstream request");
    assert.equal(hit.updatedAt,123);
    assert.equal(cache.entries.size,1);
  }finally{if(previous===undefined)delete globalThis.caches;else globalThis.caches=previous;}
});

test("shared edge JSON cache never stores rejected or empty loaders",async()=>{
  const previous=globalThis.caches;
  const cache=mockCache();globalThis.caches={default:cache};
  try{
    const env={EDGE_CACHE_ORIGIN:"https://worker.test"};let calls=0;
    await assert.rejects(()=>getEdgeJsonCache(env,"broken-feed",60,async()=>{calls++;throw new Error("upstream failure");}));
    await assert.rejects(()=>getEdgeJsonCache(env,"broken-feed",60,async()=>{calls++;throw new Error("upstream failure");}));
    assert.equal(calls,2);
    assert.equal(cache.entries.size,0);
  }finally{if(previous===undefined)delete globalThis.caches;else globalThis.caches=previous;}
});

test("isolated load-test Worker rejects requests without its ephemeral token",async()=>{
  const denied=await worker.fetch(new Request("https://staging.test/api/market/quote?symbol=BTC&source=Binance"),{LOAD_TEST_MODE:"true",LOAD_TEST_TOKEN:"expected-secret"});
  assert.equal(denied.status,404);
  const allowed=await worker.fetch(new Request("https://staging.test/api/market/quote?symbol=BTC&source=unsupported",{headers:{"x-load-test-token":"expected-secret"}}),{LOAD_TEST_MODE:"true",LOAD_TEST_TOKEN:"expected-secret"},{});
  assert.equal(allowed.status,400,"valid staging token reaches the quote handler without requiring production bindings");
});

test("Coinbase product catalogue fetch is cached and coalesced under concurrent misses",async()=>{
  const previousFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{
    calls++;
    await new Promise(resolve=>setTimeout(resolve,20));
    return new Response(JSON.stringify([{id:"BTC-USD",base_currency:"BTC",quote_currency:"USD",status:"online",trading_disabled:false}]),{status:200,headers:{"content-type":"application/json"}});
  };
  try{
    const rows=await Promise.all(Array.from({length:40},()=>getCoinbaseProducts()));
    assert.equal(calls,1,"concurrent quote requests must share one product-catalogue fetch");
    assert.ok(rows.every(value=>value.some(row=>row.id==="BTC-USD")));
  }finally{globalThis.fetch=previousFetch;}
});

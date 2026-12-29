import test from "node:test";
import assert from "node:assert/strict";
import worker, { getCoinbaseProducts, getEdgeJsonCache, withSharedEdgeQuoteCache, MarketQuoteCacheDurableObject } from "../cloudflare/worker.js";

function mockCache(){
  const entries=new Map();
  return {
    entries,
    async match(request){const value=entries.get(request.url);return value?value.clone():undefined;},
    async put(request,response){entries.set(request.url,response.clone());},
    async delete(request){return entries.delete(request.url);}
  };
}

test("shared edge quote cache returns independent responses under concurrency and serves fresh hits",async()=>{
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
    assert.equal(calls,32,"each request owns its response stream; no in-flight Response is shared across request contexts");
    assert.ok(responses.every(response=>response.status===200));
    const hit=await withSharedEdgeQuoteCache(request,produce);
    assert.equal(calls,32,"fresh shared cache hit does not refetch upstream");
    assert.equal(hit.headers.get("x-price-cache"),"HIT");
    assert.equal(hit.headers.get("cache-control"),"no-store","clients must not retain live quotes beyond Worker cache policy");
    assert.equal((await hit.json()).selected.source,"Binance");
  }finally{
    if(previous===undefined)delete globalThis.caches;else globalThis.caches=previous;
  }
});

test("macro-only indicator fallback fetches only requested ETF and LTH data in parallel",async()=>{
  const previousCache=globalThis.caches,previousFetch=globalThis.fetch;
  globalThis.caches={default:mockCache()};
  const dates=["2026-12-18","2026-12-21","2026-12-22","2026-12-23","2026-12-24","2026-12-25","2026-12-28"];
  let etfCalls=0,lthCalls=0;
  globalThis.fetch=async input=>{
    const url=new URL(typeof input==="string"?input:input.url);
    if(url.hostname==="www.coinboss.com"){
      etfCalls++;
      return new Response(JSON.stringify({success:true,asset:"BTC",data:dates.map((date,index)=>({date,flow:(index-3)*25}))}),{status:200,headers:{"content-type":"application/json"}});
    }
    if(url.hostname==="www.coinglass.com"){
      lthCalls++;
      return new Response("<html><body>Latest 13.62M 2026-12-28 · 13,617,165.2694 · BTC 30D change -5.60% Prev. 14.43M</body></html>",{status:200,headers:{"content-type":"text/html"}});
    }
    throw new Error("unexpected upstream request: "+url.hostname);
  };
  try{
    const request=new Request("https://worker.test/api/market/indicators?symbol=BTC&interval=1h&networkMode=fallback&macroOnly=1&needEtf=1&needLth=1",{headers:{"CF-Connecting-IP":"192.0.2.9"}});
    const result=await worker.fetch(request,{REQUEST_LIMITER:{limit:async()=>({success:true})}});
    assert.equal(result.status,200,await result.clone().text());
    const body=await result.json();
    assert.ok(body.indicators.etfFlow?.score!==null);
    assert.ok(body.indicators.longTermHolders?.score!==null);
    assert.equal(etfCalls,1);
    assert.equal(lthCalls,1);
    assert.deepEqual(Object.keys(body.indicators).sort(),["etfFlow","longTermHolders"]);
  }finally{
    if(previousCache===undefined)delete globalThis.caches;else globalThis.caches=previousCache;
    globalThis.fetch=previousFetch;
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


test("six-asset spot batch endpoint shares per-symbol cache across users",async()=>{
  const previousCache=globalThis.caches,previousFetch=globalThis.fetch;
  const cache=mockCache();globalThis.caches={default:cache};
  let upstreamCalls=0;
  globalThis.fetch=async input=>{
    const url=new URL(typeof input==="string"?input:input.url);
    if(url.hostname==="api.binance.com"&&url.pathname==="/api/v3/ticker/24hr"){
      upstreamCalls++;
      const symbol=url.searchParams.get("symbol")||"";
      const price=symbol.startsWith("BTC")?"90000":"3000";
      return new Response(JSON.stringify({symbol,lastPrice:price,priceChangePercent:"1.25"}),{status:200,headers:{"content-type":"application/json"}});
    }
    throw new Error("Unexpected provider request: "+url.href);
  };
  try{
    const env={EDGE_CACHE_ORIGIN:"https://worker.test",RATE_LIMITER:{limit:async()=>({success:true})}};
    const request=()=>new Request("https://worker.test/api/market/quotes",{method:"POST",headers:{"content-type":"application/json","CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify({assets:[{symbol:"BTC"},{symbol:"ETH"}],source:"Binance",networkMode:"fallback"})});
    const first=await worker.fetch(request(),env);
    assert.equal(first.status,200,await first.clone().text());
    const firstBody=await first.json();
    assert.equal(firstBody.quotes.length,2);
    assert.ok(firstBody.quotes.every(row=>row.selected?.source==="Binance"&&Number(row.selected.price)>0));
    assert.equal(first.headers.get("x-price-cache"),"MISS","first batch should populate the shared edge cache");
    assert.equal(upstreamCalls,2);
    const second=await worker.fetch(request(),env);
    assert.equal(second.status,200);
    const secondBody=await second.json();
    assert.equal(second.headers.get("x-price-cache"),"HIT","second batch should be served by the shared edge response cache");
    assert.equal(upstreamCalls,2,"second batch should not refetch upstream quotes");
  }finally{
    if(previousCache===undefined)delete globalThis.caches;else globalThis.caches=previousCache;
    if(previousFetch===undefined)delete globalThis.fetch;else globalThis.fetch=previousFetch;
  }
});

test("isolated load-test Worker rejects requests without its ephemeral token",async()=>{
  const denied=await worker.fetch(new Request("https://staging.test/api/market/quote?symbol=BTC&source=Binance"),{LOAD_TEST_MODE:"true",LOAD_TEST_TOKEN:"expected-secret"});
  assert.equal(denied.status,404);
  const allowed=await worker.fetch(new Request("https://staging.test/api/market/quote?symbol=BTC&source=unsupported",{headers:{"x-load-test-token":"expected-secret"}}),{LOAD_TEST_MODE:"true",LOAD_TEST_TOKEN:"expected-secret"},{});
  assert.equal(allowed.status,400,"valid staging token reaches the quote handler without requiring production bindings");
});

test("Coinbase product catalogue caches resolved data without sharing in-flight request promises",async()=>{
  const previousFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{
    calls++;
    await new Promise(resolve=>setTimeout(resolve,20));
    return new Response(JSON.stringify([{id:"BTC-USD",base_currency:"BTC",quote_currency:"USD",status:"online",trading_disabled:false}]),{status:200,headers:{"content-type":"application/json"}});
  };
  try{
    const rows=await Promise.all(Array.from({length:40},()=>getCoinbaseProducts()));
    assert.ok(calls>1&&calls<=40,"concurrent misses use independent request-scoped fetches rather than sharing a request-bound Promise");
    assert.ok(rows.every(value=>value.some(row=>row.id==="BTC-USD")));
    const completedCalls=calls;
    await getCoinbaseProducts();
    assert.equal(calls,completedCalls,"the resolved product catalogue is reused for subsequent requests");
  }finally{globalThis.fetch=previousFetch;}
});

test("watchlist news batch shares one RSS fetch across all requested symbols", async () => {
  const previousCache = globalThis.caches, previousFetch = globalThis.fetch;
  const cache = mockCache();
  globalThis.caches = { default: cache };
  let feedCalls = 0;
  const published = new Date().toUTCString();
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title>Bitcoin spot ETF approval receives final regulatory approval</title><link>https://www.coindesk.com/markets/bitcoin/</link><description>Bitcoin spot ETF approval receives final regulatory approval</description><pubDate>${published}</pubDate></item>
    <item><title>Ethereum major token unlock worth $500 million</title><link>https://cointelegraph.com/news/ethereum</link><description>Ethereum major token unlock worth $500 million</description><pubDate>${published}</pubDate></item>
  </channel></rss>`;
  globalThis.fetch = async () => {
    feedCalls++;
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml" } });
  };
  try {
    const request = new Request("https://worker.test/api/research/news/batch", {
      method: "POST",
      headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.5" },
      body: JSON.stringify({ assets: [{ symbol: "BTC", name: "Bitcoin" }, { symbol: "ETH", name: "Ethereum" }] })
    });
    const result = await worker.fetch(request, { REQUEST_LIMITER: { limit: async () => ({ success: true }) } });
    assert.equal(result.status, 200, await result.clone().text());
    const body = await result.json();
    assert.equal(body.results.length, 2);
    assert.ok(body.results.find(x => x.symbol === "BTC")?.digest.items.some(x => x.title.includes("Bitcoin")));
    assert.ok(body.results.find(x => x.symbol === "ETH")?.digest.items.some(x => x.title.includes("Ethereum")));
    assert.equal(feedCalls, 8, "one shared batch should fetch the eight RSS sources once, not once per token");
  } finally {
    if (previousCache === undefined) delete globalThis.caches; else globalThis.caches = previousCache;
    globalThis.fetch = previousFetch;
  }
});


test("market cache Durable Object coalesces 64 concurrent batches without sharing request-bound promises",async()=>{
  const previousCache=globalThis.caches,previousFetch=globalThis.fetch;
  const cache=mockCache();globalThis.caches={default:cache};
  let upstreamCalls=0;
  globalThis.fetch=async input=>{
    const url=new URL(typeof input==="string"?input:input.url);
    assert.equal(url.hostname,"api.binance.com");
    assert.equal(url.pathname,"/api/v3/ticker/24hr");
    upstreamCalls++;
    const symbol=url.searchParams.get("symbol")||"";
    const price=symbol.startsWith("ADA")?0.5:150;
    return new Response(JSON.stringify({symbol,lastPrice:String(price),priceChangePercent:"1.2",highPrice:String(price*1.03),lowPrice:String(price*.97),quoteVolume:"1000000",closeTime:Date.now()}),{status:200,headers:{"content-type":"application/json"}});
  };
  try{
    const marketCache=new MarketQuoteCacheDurableObject({},{}); 
    const env={
      MARKET_CACHE:{idFromName:name=>name,get:()=>({fetch:(input,init)=>marketCache.fetch(input instanceof Request?input:new Request(input,init))})},
      REQUEST_LIMITER:{limit:async()=>({success:true})}
    };
    const request=()=>new Request("https://worker.test/api/market/quotes",{method:"POST",headers:{"content-type":"application/json","CF-Connecting-IP":"192.0.2.44"},body:JSON.stringify({assets:[{symbol:"ADA"},{symbol:"SOL"}],source:"Binance",networkMode:"fallback"})});
    const responses=await Promise.all(Array.from({length:64},()=>worker.fetch(request(),env)));
    assert.ok(responses.every(response=>response.status===200),"all concurrent market batches must succeed");
    const bodies=await Promise.all(responses.map(response=>response.json()));
    assert.ok(bodies.every(body=>body.quotes.length===2&&body.quotes.every(row=>Number(row.selected?.price)>0)));
    assert.equal(upstreamCalls,2,"one upstream quote per unique asset is fetched while concurrent callers poll the resolved DO cache");
  }finally{
    if(previousCache===undefined)delete globalThis.caches;else globalThis.caches=previousCache;
    if(previousFetch===undefined)delete globalThis.fetch;else globalThis.fetch=previousFetch;
  }
});

import {fetchMarketDirect,getNetworkMode} from "./network";
import {fetchBitpinCandles} from "./marketData";
import {collectFreshTradeSources,filterFreshExecutedTrades,normalizeTradeTimestamp} from "./tradeFreshness";
import {rankProviders,recordProviderSuccess,recordProviderFailure} from "./providerRouter";
export type FundamentalSnapshot={id:string;name:string;symbol:string;marketCap:number|null;fdv:number|null;circulating:number|null;totalSupply:number|null;maxSupply:number|null;volume24h:number|null;marketCapFdv:number|null;athChange:number|null;source:string;sources:string[];updatedAt:number;};
export type FlowSnapshot={symbol:string;windowHours:number;buyUsd:number;sellUsd:number;netUsd:number;buyRatio:number;largeBuyUsd:number;largeSellUsd:number;largeTradeCount:number;whaleBuyCount?:number;whaleSellCount?:number;tradeCount:number;coverage:"sampled"|"unavailable";sampleNote:string;updatedAt:number;marketKind?:"CEX"|"DEX";source?:string;sources?:string[];sourceCount?:number;buyCount?:number;sellCount?:number;volumeUsd?:number;directionalSource?:string;whaleSampleCount?:number;whaleSource?:string;whaleSampleNote?:string;recentBuyUsd?:number;recentSellUsd?:number;recentTradeCount?:number;recentDirectionalSource?:string;recentLargeBuyUsd?:number;recentLargeSellUsd?:number;recentLargeTradeCount?:number;recentLastTradeAt?:number;recentSourceCount?:number;onchainWhaleFlow?:{buyUsd:number;sellUsd:number;netUsd:number;tradeCount:number;walletCount:number;latestAt:number;ageMs:number;chain:string;source:string;coverageNote:string;};};
const CG="https://api.coingecko.com/api/v3";
async function getJson(url:string,timeout=14000,extraHeaders:Record<string,string>={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);try{const r=await fetchMarketDirect(url,{signal:c.signal,cache:"no-store",headers:{accept:"application/json",...extraHeaders}});if(!r.ok)throw new Error("HTTP "+r.status);return await r.json();}finally{clearTimeout(t);}}
async function getKcexJson(path:string,timeout=4500){let lastError:unknown;for(const host of ["https://api.kcex.com","https://api.kkcex.com"]){try{return await getJson(host+path,timeout,{"content-type":"application/x-www-form-urlencoded"});}catch(error){lastError=error;}}throw lastError||new Error("KCEX public REST unavailable");}
/** Direct handset retry helper; it never contacts the Worker. */
async function getJsonDirectRetry(url:string,timeout=14000){return getJson(url,timeout);}
export async function fetchFundamentals(id:string):Promise<FundamentalSnapshot|null>{
 if(!id)return null;const j=await getJson(`${CG}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`),m=j.market_data||{},num=(v:any)=>Number.isFinite(Number(v))?Number(v):null;
 const marketCap=num(m.market_cap?.usd),fdv=num(m.fully_diluted_valuation?.usd);
 return {id:j.id,name:j.name,symbol:String(j.symbol||"").toUpperCase(),marketCap,fdv,circulating:num(m.circulating_supply),totalSupply:num(m.total_supply),maxSupply:num(m.max_supply),volume24h:num(m.total_volume?.usd),marketCapFdv:marketCap&&fdv?marketCap/fdv:null,athChange:num(m.ath_change_percentage?.usd),source:"CoinGecko public API",sources:["CoinGecko"],updatedAt:Date.now()};
}
type RawTrade={price:number;quantity:number;sell:boolean;time:number};
function summarizeExchangeTrades(trades:RawTrade[],pair:string,source:string){
 const notionals=trades.map(t=>t.price*t.quantity).filter(Number.isFinite).sort((a,b)=>a-b);
 const median=notionals[Math.floor(notionals.length/2)]||0,largeTradeFloor=["BTC","ETH","BNB","SOL"].includes(pair.toUpperCase())?25000:1000,threshold=Math.max(largeTradeFloor,median*8);
 let buyUsd=0,sellUsd=0,largeBuyUsd=0,largeSellUsd=0,whaleBuyCount=0,whaleSellCount=0,buyCount=0,sellCount=0;
 for(const t of trades){const usd=t.price*t.quantity;if(!Number.isFinite(usd)||usd<=0)continue;
  if(t.sell){sellUsd+=usd;sellCount++;if(usd>=threshold){largeSellUsd+=usd;whaleSellCount++;}}
  else{buyUsd+=usd;buyCount++;if(usd>=threshold){largeBuyUsd+=usd;whaleBuyCount++;}}
 }
 return {source,buyUsd,sellUsd,largeBuyUsd,largeSellUsd,whaleBuyCount,whaleSellCount,buyCount,sellCount,tradeCount:buyCount+sellCount};
}
type ExchangeTradeSample={name:string;trades:RawTrade[]};
const recentCexTradeCache=new Map<string,{at:number;promise:Promise<ExchangeTradeSample[]>}>();
function fetchRecentCexTradeSamples(base:string,maxAgeMs=180000,shareAcrossWindows=false):Promise<ExchangeTradeSample[]>{
 // No-VPN near-chart windows share one one-hour trade sample per symbol; VPN keeps its existing per-window freshness cache.
 const sampleMaxAgeMs=shareAcrossWindows?60*60_000:maxAgeMs,cacheKey=shareAcrossWindows?base+":no-vpn":base+":"+maxAgeMs,cached=recentCexTradeCache.get(cacheKey),now=Date.now();if(cached&&now-cached.at<30_000)return cached.promise;
 const pair=base+"USDT",coinbasePair=base+"-USD",kucoinPair=base+"-USDT";
 const kcexJob=()=> (async()=>{
  const payload=await getKcexJson("/data/api/v1/getTrades?market="+encodeURIComponent(base.toLowerCase()+"_usdt"),3500);
  // KCEX public REST schema: [timestamp_ms, price, quantity, "bid"|"ask", trade_id].
  const rows=Array.isArray(payload)?payload:Array.isArray(payload?.datas)?payload.datas:Array.isArray(payload?.data?.records)?payload.data.records:Array.isArray(payload?.data?.trades)?payload.data.trades:Array.isArray(payload?.data)?payload.data:Array.isArray(payload?.results)?payload.results:Array.isArray(payload?.result?.list)?payload.result.list:[];
  if(!rows.length)throw Error("KCEX returned no recent public trades");
  const trades:RawTrade[]=rows.flatMap((t:any)=>{
   const side=String(Array.isArray(t)?t[3]:t?.type??t?.side??"").toLowerCase();
   const isSell=side==="ask"||side==="sell",isBuy=side==="bid"||side==="buy";
   if(!isSell&&!isBuy)return [];
   const rawTime=Number(Array.isArray(t)?t[0]:t?.time??t?.timestamp??t?.ts),price=Number(Array.isArray(t)?t[1]:t?.price),quantity=Number(Array.isArray(t)?t[2]:t?.amount??t?.quantity??t?.size);
   return Number.isFinite(rawTime)&&rawTime>0&&Number.isFinite(price)&&price>0&&Number.isFinite(quantity)&&quantity>0?[{price,quantity,sell:isSell,time:rawTime}]:[];
  });
  if(!trades.length)throw Error("KCEX returned no valid bid/ask executed trades");
  return {name:"KCEX",trades};
 })();
 const bitpinJob=()=> (async()=>{
  const payload=await getJson("https://api.bitpin.org/api/v1/mth/matches/"+encodeURIComponent(base+"_USDT")+"/",3500);
  const rows=Array.isArray(payload)?payload:Array.isArray(payload?.results)?payload.results:Array.isArray(payload?.data)?payload.data:[];
  const trades:RawTrade[]=rows.flatMap((trade:any)=>{
   const side=String(trade?.side??trade?.type??trade?.user_type??"").toLowerCase(),isSell=side==="sell"||side==="ask",isBuy=side==="buy"||side==="bid";
   if(!isSell&&!isBuy)return [];
   const time=normalizeTradeTimestamp(trade?.created_at??trade?.time??trade?.timestamp??trade?.ts),price=Number(trade?.price),quantity=Number(trade?.base_amount??trade?.amount??trade?.quantity??trade?.size);
   return time!==null&&Number.isFinite(price)&&price>0&&Number.isFinite(quantity)&&quantity>0?[{price,quantity,sell:isSell,time}]:[];
  });
  if(trades.length<3)throw Error("Bitpin returned fewer than three valid recent executed trades");
  return {name:"Bitpin",trades};
 })();
 const nobitexJob=()=> (async()=>{const payload=await getJson("https://apiv2.nobitex.ir/v2/trades/"+encodeURIComponent(pair),3500),rows=Array.isArray(payload?.trades)?payload.trades:[];const trades:RawTrade[]=rows.flatMap((t:any)=>{const side=String(t.type||"").toLowerCase(),price=Number(t.price),quantity=Number(t.volume),time=normalizeTradeTimestamp(t.time)||0;return (side==="buy"||side==="sell")&&price>0&&quantity>0&&time>0?[{price,quantity,sell:side==="sell",time}]:[];});if(trades.length<3)throw Error("Nobitex returned fewer than three valid recent executed trades");return {name:"Nobitex",trades};})();
 const wallexJob=()=> (async()=>{const payload=await getJson("https://api.wallex.ir/v1/trades?symbol="+encodeURIComponent(base+"_USDT"),3500),rows=Array.isArray(payload?.result?.latestTrades)?payload.result.latestTrades:[];const trades:RawTrade[]=rows.flatMap((t:any)=>{const price=Number(t.price),quantity=Number(t.quantity),time=normalizeTradeTimestamp(t.timestamp)||0;return typeof t.isBuyOrder==="boolean"&&price>0&&quantity>0&&time>0?[{price,quantity,sell:!t.isBuyOrder,time}]:[];});if(trades.length<3)throw Error("Wallex returned fewer than three valid recent executed trades");return {name:"Wallex",trades};})();
 const jobs=[
  ()=> (async()=>{const mode=await getNetworkMode(),hosts=mode==="vpn"?["https://api.binance.com","https://data-api.binance.vision"]:["https://data-api.binance.vision","https://api.binance.com"];let rows:any=null;for(const host of hosts){try{rows=await getJson(host+"/api/v3/aggTrades?symbol="+encodeURIComponent(pair)+"&limit=1000",1500);if(Array.isArray(rows)&&rows.length)break;rows=null;}catch{rows=null;}}if(!Array.isArray(rows)||!rows.length)throw Error("Binance executed trades unavailable");return {name:"Binance",trades:rows.map((t:any)=>({price:Number(t.p),quantity:Number(t.q),sell:Boolean(t.m),time:Number(t.T)}))};})(),
  ()=> (async()=>{let rows:any=null;for(const product of [base+"-USD",base+"-USDT"]){try{rows=await getJson("https://api.exchange.coinbase.com/products/"+encodeURIComponent(product)+"/trades?limit=1000",1500);if(Array.isArray(rows)&&rows.length)break;}catch{}}if(!Array.isArray(rows)||!rows.length)throw Error("Coinbase trades unavailable");return {name:"Coinbase",trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.size),sell:String(t.side).toLowerCase()==="buy",time:Date.parse(t.time)}))};})(),
  ()=> (async()=>{let j:any;try{j=await getJson("https://api.bybit.com/v5/market/recent-trade?category=spot&symbol="+encodeURIComponent(pair)+"&limit=1000",1500);}catch{j=await getJson("https://api.bybit.eu/v5/market/recent-trade?category=spot&symbol="+encodeURIComponent(pair)+"&limit=1000",1500);}const rows=j.result?.list||[];if(!rows.length)throw Error("Bybit trades unavailable");return {name:"Bybit",trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.size),sell:String(t.side).toLowerCase()==="sell",time:Number(t.time)}))};})(),
  ()=> (async()=>{const j=await getJson("https://api.kucoin.com/api/v1/market/histories?symbol="+encodeURIComponent(kucoinPair),1500);const rows=Array.isArray(j?.data)?j.data:[];if(!rows.length)throw Error("KuCoin trades unavailable");return {name:"KuCoin",trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.size),sell:String(t.side).toLowerCase()==="sell",time:Number(t.time)}))};})(),
  ()=> (async()=>{const rows=await getJson("https://api.mexc.com/api/v3/trades?symbol="+encodeURIComponent(pair)+"&limit=1000",1500);if(!Array.isArray(rows)||!rows.length)throw Error("MEXC trades unavailable");return {name:"MEXC",trades:rows.map((t:any)=>{if(typeof t.isBuyerMaker!=="boolean")throw Error("MEXC trade side unavailable");return {price:Number(t.price),quantity:Number(t.qty),sell:t.isBuyerMaker,time:Number(t.time)};})};})(),
  ()=> (async()=>{const j=await getJson("https://www.okx.com/api/v5/market/trades?instId="+encodeURIComponent(base+"-USDT")+"&limit=500",1500);const rows=j.code==="0"&&Array.isArray(j.data)?j.data:[];if(!rows.length)throw Error("OKX trades unavailable");return {name:"OKX",trades:rows.map((t:any)=>({price:Number(t.px),quantity:Number(t.sz),sell:String(t.side).toLowerCase()==="sell",time:Number(t.ts)}))};})(),
  ()=> (async()=>{const rows=await getJson("https://api.gateio.ws/api/v4/spot/trades?currency_pair="+encodeURIComponent(base+"_USDT")+"&limit=1000",1500);if(!Array.isArray(rows)||!rows.length)throw Error("Gate.io trades unavailable");return {name:"Gate.io",trades:rows.map((t:any)=>({price:Number(t.price),quantity:Number(t.amount),sell:String(t.side).toLowerCase()==="sell",time:Number(t.create_time_ms)||Number(t.create_time)*1000}))};})(),
  ()=>kcexJob()
 ];
 const promise=(async()=>{
   const mode=await getNetworkMode();
   // Without VPN, try the local-direct KCEX and Bitpin trade feeds first; this avoids timing out before regionally reachable venues are reached.
   // VPN retains the global CEX priority. Both paths accept only fresh, timestamped executed trades.
   const path=mode==="vpn"?"vpn":"direct";
   const jobByName:Record<string,()=>Promise<ExchangeTradeSample>>={Nobitex:nobitexJob,Wallex:wallexJob,Bitpin:bitpinJob,KCEX:kcexJob,Binance:jobs[0],Coinbase:jobs[1],Bybit:jobs[2],KuCoin:jobs[3],MEXC:jobs[4],OKX:jobs[5],"Gate.io":jobs[6]};
   const priority=mode==="fallback"?["Nobitex","Wallex","Bitpin","KCEX","Binance","Coinbase","Bybit","KuCoin","MEXC","OKX","Gate.io"]:["Binance","Coinbase","Bybit","KuCoin","MEXC","OKX","Gate.io","KCEX"];
   const orderedJobs=rankProviders("trades",path,priority).map(name=>async()=>{
    const started=Date.now();try{const sample=await jobByName[name](),checkedAt=Date.now(),freshTrades=filterFreshExecutedTrades(sample.trades,checkedAt,sampleMaxAgeMs);if(freshTrades.length<3)throw Error("Insufficient fresh executed trades");const latestAt=Math.max(...freshTrades.map(trade=>trade.time)),freshness=Math.max(0,1-(checkedAt-latestAt)/sampleMaxAgeMs),completeness=Math.min(1,freshTrades.length/30),quality=0.6*freshness+0.4*completeness;recordProviderSuccess("trades",path,name,checkedAt-started,{quality,freshness,completeness});return sample;}
    catch(error){recordProviderFailure("trades",path,name);throw error;}
   });
   // Probe a bounded priority batch; cached health changes the order without a network preflight.
   return collectFreshTradeSources(orderedJobs,Date.now(),sampleMaxAgeMs,1,3);
  })();
 const resilientPromise=promise.then(samples=>{
  // Do not cache an empty failure result: the next refresh must be allowed to retry immediately.
  if(!samples.length&&recentCexTradeCache.get(cacheKey)?.promise===resilientPromise)recentCexTradeCache.delete(cacheKey);
  return samples;
 },error=>{if(recentCexTradeCache.get(cacheKey)?.promise===resilientPromise)recentCexTradeCache.delete(cacheKey);throw error;});
 if(recentCexTradeCache.size>=80){const oldest=recentCexTradeCache.keys().next().value;if(oldest)recentCexTradeCache.delete(oldest);}
 recentCexTradeCache.set(cacheKey,{at:now,promise:resilientPromise});
 return resilientPromise;
}
async function fetchTradeFlowUncached(symbol:string,windowHours:number):Promise<FlowSnapshot>{
 const base=symbol.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(USDT|USDC|USD)$/,"");
 if(!base||base.length<2)throw new Error("نماد معاملاتی نامعتبر است.");
 const pair=base+"USDT",coinbasePair=base+"-USD",kucoinPair=base+"-USDT";
 const spec:Record<string,{interval:string;limit:number;coinbase:number;kucoin:string;bybit:string}>={"0.08333333333333333":{interval:"1m",limit:12,coinbase:60,kucoin:"1min",bybit:"1"},"0.25":{interval:"1m",limit:20,coinbase:60,kucoin:"1min",bybit:"1"},"0.5":{interval:"1m",limit:35,coinbase:60,kucoin:"1min",bybit:"1"},"1":{interval:"1m",limit:75,coinbase:60,kucoin:"1min",bybit:"1"},"4":{interval:"1m",limit:260,coinbase:300,kucoin:"1min",bybit:"1"},"8":{interval:"5m",limit:110,coinbase:300,kucoin:"5min",bybit:"5"},"24":{interval:"15m",limit:110,coinbase:900,kucoin:"15min",bybit:"15"},"168":{interval:"1h",limit:180,coinbase:3600,kucoin:"1hour",bybit:"60"},"720":{interval:"1d",limit:31,coinbase:86400,kucoin:"1day",bybit:"D"},"2160":{interval:"1d",limit:93,coinbase:86400,kucoin:"1day",bybit:"D"},"4320":{interval:"1d",limit:180,coinbase:86400,kucoin:"1day",bybit:"D"}};
 const cfg=spec[String(windowHours)];if(!cfg)throw new Error("بازه جریان معاملات پشتیبانی نمی‌شود.");
 const networkMode=await getNetworkMode();
 const sampleMaxAgeMs=Math.max(180000,Math.min(windowHours*3600_000,60*60_000));
 // No-VPN windows share one fresh sample; VPN retains its original per-window cache behavior.
 const tradeSamplePromise=fetchRecentCexTradeSamples(base,sampleMaxAgeMs,networkMode==="fallback");
 const now=Date.now(),start=now-windowHours*3600_000;
 const loadKcexCandles=async(timeoutMs=4500)=>{
  const kcexInterval:Record<string,string>={"1m":"1min","5m":"5min","15m":"15min","1h":"1hour","1d":"1day"};
  const j=await getKcexJson("/data/api/v1/getKLine?market="+encodeURIComponent(base.toLowerCase()+"_usdt")+"&type="+encodeURIComponent(kcexInterval[cfg.interval]||"1hour")+"&since="+Math.max(0,Math.floor(start/1000)-60),timeoutMs);
  const rows=Array.isArray(j?.datas)?j.datas:[],bars=rows.filter((r:any)=>Array.isArray(r)&&Number(r[0])*1000>=start&&Number(r[0])*1000<=now);
  const volume=bars.reduce((sum:number,r:any)=>{const turnover=Number(r[6]),baseVolume=Number(r[5]),close=Number(r[4]);return sum+(Number.isFinite(turnover)&&turnover>0?turnover:Math.max(0,baseVolume)*Math.max(0,close));},0);
  if(!(volume>0))throw Error("KCEX candle quote volume unavailable");
  return {name:"KCEX candles",volume};
 };
 const loadVolumeSources=async()=>{
  const mode=await getNetworkMode(),binanceHost=mode==="fallback"?"https://data-api.binance.vision":"https://api.binance.com";
  let kcexAttempted=false;
  const loadBinance=async(timeoutMs=6500)=>{
   let rows:any;
   try{rows=await getJson(binanceHost+"/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval="+cfg.interval+"&limit="+cfg.limit,timeoutMs);}
   catch{const alternate=binanceHost==="https://api.binance.com"?"https://data-api.binance.vision":"https://api.binance.com";rows=await getJson(alternate+"/api/v3/klines?symbol="+encodeURIComponent(pair)+"&interval="+cfg.interval+"&limit="+cfg.limit,timeoutMs);}
   if(!Array.isArray(rows))throw Error("Binance candles unavailable");
   const closed=rows.filter((r:any)=>Array.isArray(r)&&Number(r[6])<=now&&Number(r[0])>=start);
   if(!closed.length)throw Error("Binance closed candles unavailable");
   let total=0,buy=0,count=0;
   for(const r of closed){const q=Number(r[7]),takerBuyQuote=Number(r[10]);if(Number.isFinite(q)&&q>=0){total+=q;if(Number.isFinite(takerBuyQuote)&&takerBuyQuote>=0)buy+=Math.min(q,takerBuyQuote);}count+=Math.max(0,Number(r[8])||0);}
   if(total<=0)throw Error("Binance quote volume unavailable");
   return {name:binanceHost.includes("vision")?"Binance Vision":"Binance",volume:total,buy,sell:Math.max(0,total-buy),tradeCount:count};
  };
  // No-VPN flow stays within a short direct-phone budget. The executed-trade sample
  // is the directional source; candles are an optional volume supplement, not a reason
  // to wait through every blocked global exchange before returning real trade data.
  if(mode==="fallback"){
   kcexAttempted=true;try{return [await loadKcexCandles(2200)];}catch{}
   try{return [await loadBinance(3000)];}catch{}
   return [];
  }
  try{return [await loadBinance()];}catch{}
  // Only fan out to secondary candle feeds when Binance direct candles fail.
  // First backup tier: Coinbase, Bybit and KuCoin. KCEX is queried only if all three fail.
  const backupResults=await Promise.allSettled([
   (async()=>{let rows:any=null;for(const product of [base+"-USD",base+"-USDT"]){try{rows=await getJson("https://api.exchange.coinbase.com/products/"+encodeURIComponent(product)+"/candles?granularity="+cfg.coinbase+"&start="+encodeURIComponent(new Date(start).toISOString())+"&end="+encodeURIComponent(new Date(now).toISOString()),6500);if(Array.isArray(rows)&&rows.length)break;}catch{}}if(!Array.isArray(rows)||!rows.length)throw Error("Coinbase candles unavailable");const bars=rows.filter((r:any)=>Array.isArray(r)&&Number(r[0])>=Math.floor(start/1000)&&Number(r[0])<=Math.floor(now/1000)),volume=bars.reduce((sum:number,r:any)=>sum+Math.max(0,Number(r[4])||0)*Math.max(0,Number(r[5])||0),0);if(volume<=0)throw Error("Coinbase quote volume unavailable");return {name:"Coinbase",volume};})(),
   (async()=>{let rows:any;try{rows=await getJson("https://api.bybit.com/v5/market/kline?category=spot&symbol="+encodeURIComponent(pair)+"&interval="+cfg.bybit+"&start="+Math.floor(start)+"&end="+now+"&limit=1000",6500);}catch{rows=await getJson("https://api.bybit.eu/v5/market/kline?category=spot&symbol="+encodeURIComponent(pair)+"&interval="+cfg.bybit+"&start="+Math.floor(start)+"&end="+now+"&limit=1000",6500);}const bars=rows.result?.list||[];const volume=bars.filter((r:any)=>Array.isArray(r)&&Number(r[0])>=start&&Number(r[0])<=now).reduce((sum:number,r:any)=>sum+Math.max(0,Number(r[6])||0),0);if(volume<=0)throw Error("Bybit quote volume unavailable");return {name:"Bybit",volume};})(),
   (async()=>{const rows=await getJson("https://api.kucoin.com/api/v1/market/candles?symbol="+encodeURIComponent(kucoinPair)+"&type="+cfg.kucoin+"&startAt="+Math.floor(start/1000)+"&endAt="+Math.floor(now/1000),6500);const bars=Array.isArray(rows?.data)?rows.data:[];const volume=bars.filter((r:any)=>Array.isArray(r)&&Number(r[0])*1000>=start&&Number(r[0])*1000<=now).reduce((sum:number,r:any)=>sum+Math.max(0,Number(r[2])||0)*Math.max(0,Number(r[6])||0),0);if(volume<=0)throw Error("KuCoin quote volume unavailable");return {name:"KuCoin",volume};})()
  ]);
  const backups=backupResults.flatMap(result=>result.status==="fulfilled"?[result.value]:[]);
  if(backups.length)return backups;
  if(!kcexAttempted){try{return [await loadKcexCandles()];}catch{}}
  return [];
 };
 const [tradeSources,valid]=await Promise.all([tradeSamplePromise,loadVolumeSources()]);
 const parseTime=(value:number)=>normalizeTradeTimestamp(value)||0;
 const sampled:RawTrade[]=tradeSources.flatMap((source:any)=>source.trades.map((t:RawTrade)=>({...t,time:parseTime(t.time)})).filter((t:RawTrade)=>t.time>=start&&t.time<=now&&Number.isFinite(t.price)&&t.price>0&&Number.isFinite(t.quantity)&&t.quantity>0));
 const sampleTimes=sampled.map(t=>t.time),sampleSpan=sampleTimes.length>1?Math.max(...sampleTimes)-Math.min(...sampleTimes):0,sampleCoverage=sampleSpan/(windowHours*3600_000),sampleLatestAge=sampleTimes.length?now-Math.max(...sampleTimes):Infinity,hasFreshTradeSample=sampled.length>=3&&sampleLatestAge<=900000,useSampled=hasFreshTradeSample&&sampleCoverage>=(windowHours<=1?.45:.65);
 // Use executed-trade samples for directional flow only when they adequately cover the requested window, or when Binance full-window candles are unavailable. Recent prints remain a separate whale signal.
 const hasBinanceDirectional=valid.some(x=>x.name==="Binance"||x.name==="Binance Vision");
 const useTradeSample=hasFreshTradeSample&&(useSampled||!hasBinanceDirectional);
 if(!valid.length&&!hasFreshTradeSample)throw new Error("نه حجم کندلی معتبر دریافت شد و نه نمونه معاملات واقعی تازه در دسترس بود.");
 const freshWhaleTrades=sampled.filter(t=>t.time>=now-900000&&t.time<=now);
 const freshWhaleSources=tradeSources.filter(source=>source.trades.some((t:any)=>{const time=parseTime(t.time);return time>=now-900000&&time<=now;})).map(source=>source.name);
 const whaleDirectional=freshWhaleTrades.length>=3?summarizeExchangeTrades(freshWhaleTrades,base,freshWhaleSources.join(" + ")+" recent prints"):{buyUsd:0,sellUsd:0,largeBuyUsd:0,largeSellUsd:0,whaleBuyCount:0,whaleSellCount:0,tradeCount:0};
 const whaleSource=freshWhaleSources.join(" + ");
 const sampleVolumeUsd=sampled.reduce((sum,t)=>sum+t.price*t.quantity,0);
 const volumeUsd=valid.length?valid.reduce((sum,x)=>sum+x.volume,0):sampleVolumeUsd;
 let directional:any;
 if(useTradeSample){
  directional=summarizeExchangeTrades(sampled,base,tradeSources.filter(source=>source.trades.some((t:any)=>parseTime(t.time)>=start&&parseTime(t.time)<=now)).map(source=>source.name).join(" + "));
 }else{
  const binance=valid.find(x=>x.name==="Binance"||x.name==="Binance Vision") as any|undefined;
  directional=binance
   ?{buyUsd:binance.buy,sellUsd:binance.sell,largeBuyUsd:0,largeSellUsd:0,whaleBuyCount:0,whaleSellCount:0,buyCount:0,sellCount:0,tradeCount:binance.tradeCount}
   :{buyUsd:0,sellUsd:0,largeBuyUsd:0,largeSellUsd:0,whaleBuyCount:0,whaleSellCount:0,buyCount:0,sellCount:0,tradeCount:0};
 }
 const directionalNames=useTradeSample?tradeSources.filter(source=>source.trades.some((t:any)=>parseTime(t.time)>=start&&parseTime(t.time)<=now)).map(source=>source.name):valid.some(x=>x.name==="Binance"||x.name==="Binance Vision")?[(valid.find(x=>x.name==="Binance"||x.name==="Binance Vision")?.name||"Binance")+" candles"]:[];
 const directionalSource=directionalNames.join(" + ");
 const volumeSources=valid.length?valid.map(x=>x.name):directionalNames;
 const totalDirectional=directional.buyUsd+directional.sellUsd;
 const tradeCount=directional.tradeCount;
 const coverageNote=useTradeSample
  ?"تفکیک خرید/فروش از معاملات اجراشده اخیر صرافی‌های "+directionalSource+" محاسبه شده است؛ نمونه محدود به تاریخچه عمومی API و فقط پوشش‌دهنده معاملات دریافت‌شده در همین بازه است، نه کل حجم بازه."
  :directionalSource?"تفکیک خرید/فروش از Taker Buy Quote Volume کندل‌های Binance محاسبه شده است؛ حجم کل از صرافی‌های پاسخ‌دهنده تجمیع شده است."
  :"داده حجم کندلی دریافت شده، اما منبعی برای تفکیک معتبر خرید و فروش در دسترس نیست؛ هیچ جهت‌گیری از روی کندل حدس زده نشده است.";
 const volumeNote=valid.length?"حجم کل کندلی تجمیعی از "+volumeSources.join(" + "):"حجم کل فقط از معاملات واقعی نمونه‌برداری‌شده "+volumeSources.join(" + ")+" محاسبه شده است";
 return {symbol:base,windowHours,buyUsd:directional.buyUsd,sellUsd:directional.sellUsd,netUsd:directional.buyUsd-directional.sellUsd,buyRatio:totalDirectional>0?directional.buyUsd/totalDirectional:0,largeBuyUsd:whaleDirectional.largeBuyUsd??0,largeSellUsd:whaleDirectional.largeSellUsd??0,largeTradeCount:(whaleDirectional.whaleBuyCount??0)+(whaleDirectional.whaleSellCount??0),whaleBuyCount:whaleDirectional.whaleBuyCount??0,whaleSellCount:whaleDirectional.whaleSellCount??0,whaleSampleCount:whaleDirectional.tradeCount??0,whaleSource:whaleSource||"No fresh executed-trade sample",whaleSampleNote:"نمونه معاملات اجراشده تازه ۱۵ دقیقه اخیر؛ سفارش بزرگ بر اساس میانه اندازه معاملات نمونه است، نه شناسایی کیف‌پول یا هویت معامله‌گر.",tradeCount,coverage:useTradeSample||Boolean(directionalSource)?"sampled":"unavailable",sampleNote:volumeNote+"؛ "+coverageNote,updatedAt:Date.now(),marketKind:"CEX",source:volumeSources.join(" + "),sources:volumeSources,sourceCount:volumeSources.length,volumeUsd,directionalSource,recentBuyUsd:whaleDirectional.buyUsd??0,recentSellUsd:whaleDirectional.sellUsd??0,recentTradeCount:freshWhaleTrades.length,recentDirectionalSource:whaleSource,recentLargeBuyUsd:whaleDirectional.largeBuyUsd??0,recentLargeSellUsd:whaleDirectional.largeSellUsd??0,recentLargeTradeCount:(whaleDirectional.whaleBuyCount??0)+(whaleDirectional.whaleSellCount??0),recentLastTradeAt:freshWhaleTrades.reduce((latest,t)=>Math.max(latest,t.time),0)||undefined,recentSourceCount:freshWhaleSources.length};
}

/**
 * Shared short-lived cache for identical flow windows requested by separate panels.
 * Pending requests are single-flight; failures are not cached.
 */
const flowResultCache=new Map<string,{at:number;value:FlowSnapshot}>();
const flowRequestInflight=new Map<string,Promise<FlowSnapshot>>();
async function cachedFlowResult(key:string,load:()=>Promise<FlowSnapshot>):Promise<FlowSnapshot>{
 const now=Date.now(),cached=flowResultCache.get(key);
 if(cached&&now-cached.at<30_000)return cached.value;
 const pending=flowRequestInflight.get(key);if(pending)return pending;
 const request=load();flowRequestInflight.set(key,request);
 try{
  const value=await request;flowResultCache.set(key,{at:Date.now(),value});
  if(flowResultCache.size>100){const oldest=[...flowResultCache.entries()].sort((a,b)=>a[1].at-b[1].at)[0];if(oldest)flowResultCache.delete(oldest[0]);}
  return value;
 }finally{if(flowRequestInflight.get(key)===request)flowRequestInflight.delete(key);}
}
export async function fetchTradeFlow(symbol:string,windowHours:number):Promise<FlowSnapshot>{
 const base=symbol.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(USDT|USDC|USD)$/,""),mode=await getNetworkMode();
 return cachedFlowResult(["cex",mode,base,String(windowHours)].join("|"),()=>fetchTradeFlowUncached(symbol,windowHours));
}
export async function fetchDexTradeFlow(chain:string,address:string,windowHours:number):Promise<FlowSnapshot>{
 const mode=await getNetworkMode(),network=String(chain||"").toLowerCase(),token=String(address||"").toLowerCase();
 return cachedFlowResult(["dex",mode,network,token,String(windowHours)].join("|"),()=>fetchDexTradeFlowUncached(chain,address,windowHours));
}
export type AbnormalVolumeSnapshot={volumeUsd:number;baselineUsd:number;multiple:number;change24h:number|null;sourceCount:number;sources:string[];abnormal:boolean;};
export async function fetchAbnormalCexVolume(symbol:string):Promise<AbnormalVolumeSnapshot>{
 const base=symbol.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(USDT|USDC|USD)$/,"");
 if(!base)throw new Error("invalid symbol");
 const pair=base+"USDT",mode=await getNetworkMode();
 const kcexJob=async()=>{
  const payload=await getKcexJson("/data/api/v1/getKLine?market="+encodeURIComponent(base.toLowerCase()+"_usdt")+"&type=1day&since=0",6500);
  const rows=Array.isArray(payload?.datas)?payload.datas:[];
  const quoteVolume=(row:any[])=>{const amount=Number(row?.[6]),close=Number(row?.[4]),baseVolume=Number(row?.[5]);return Number.isFinite(amount)&&amount>0?amount:close>0&&baseVolume>0?close*baseVolume:NaN;};
  const history=rows.slice(0,-1).slice(-30).map(quoteVolume).filter((x:number)=>Number.isFinite(x)&&x>0),latest=rows[rows.length-1],volume=latest?quoteVolume(latest):NaN;
  if(!Number.isFinite(volume)||volume<=0)throw new Error("KCEX daily quote volume unavailable");
  return {name:"KCEX",volume,change:Number.NaN,baseline:history.length?history.reduce((a:number,b:number)=>a+b,0)/history.length:null};
 };
 const bitpinJob=async()=>{
  const [tickerPayload,candles]=await Promise.all([getJson("https://api.bitpin.org/api/v1/mkt/tickers/",9000),fetchBitpinCandles(base+"_USDT","1d",31)]);
  const rows=Array.isArray(tickerPayload)?tickerPayload:Array.isArray(tickerPayload?.results)?tickerPayload.results:Array.isArray(tickerPayload?.data)?tickerPayload.data:[];
  const row=rows.find((item:any)=>String(item?.symbol||"").toUpperCase()===base+"_USDT");
  if(!row)throw new Error("Bitpin 24h ticker missing");
  const price=Number(row.price??row.last_price??row.last),baseVolume=Number(row.base_volume??row.volume),volume=Number(row.quote_volume??row.quoteVolume??(price>0&&baseVolume>0?price*baseVolume:NaN));
  const hist=candles.slice(0,-1).slice(-30).map((x:number[])=>Number(x[7]??Number(x[4])*Number(x[5]))).filter((x:number)=>Number.isFinite(x)&&x>0);
  const baseline=hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null;
  return {name:"Bitpin",volume,change:Number(row.daily_change_price??row.daily_change_percentage??0)*100,baseline};
 };
 const existingJobs=[

  (async()=>{const [t,k]=await Promise.all([getJson("https://api.binance.com/api/v3/ticker/24hr?symbol="+pair),getJson("https://api.binance.com/api/v3/klines?symbol="+pair+"&interval=1d&limit=31")]);const rows=Array.isArray(k)?k:[],hist=rows.slice(0,-1).slice(-30).map((x:any)=>Number(x[7])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"Binance",volume:Number(t.quoteVolume),change:Number(t.priceChangePercent),baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})(),
  (async()=>{const [t,k]=await Promise.all([getJson("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+pair),getJson("https://api.bybit.com/v5/market/kline?category=spot&symbol="+pair+"&interval=D&limit=31")]);const row=t.result?.list?.[0],rows=k.result?.list||[],hist=rows.slice(1).map((x:any)=>Number(x[6])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"Bybit",volume:Number(row?.turnover24h),change:Number(row?.price24hPcnt)*100,baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})(),
  (async()=>{const [t,k]=await Promise.all([getJson("https://api.kucoin.com/api/v1/market/stats?symbol="+base+"-USDT"),getJson("https://api.kucoin.com/api/v1/market/candles?symbol="+base+"-USDT&type=1day")]);const row=t.data||{},rows=k.data||[],hist=rows.slice(1,31).map((x:any)=>Number(x[6])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"KuCoin",volume:Number(row.volValue),change:Number(row.changeRate)*100,baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})(),
  (async()=>{const [t,k]=await Promise.all([getJson("https://api.gateio.ws/api/v4/spot/tickers?currency_pair="+base+"_USDT"),getJson("https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair="+base+"_USDT&interval=1d&limit=31")]);const row=Array.isArray(t)?t[0]:null,rows=Array.isArray(k)?k:[],hist=rows.slice(1,31).map((x:any)=>Number(x[1])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"Gate.io",volume:Number(row?.quote_volume),change:Number(row?.change_percentage),baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})()
 ];
 const settled=mode==="fallback"?await Promise.allSettled([kcexJob(),bitpinJob()]):await Promise.allSettled([...existingJobs,kcexJob(),bitpinJob()]);
 let valid=settled.flatMap(r=>r.status==="fulfilled"&&Number.isFinite(r.value.volume)&&r.value.volume>0&&r.value.baseline!==null&&Number.isFinite(r.value.baseline)&&r.value.baseline>0?[r.value]:[]);
 if(valid.length<(mode==="vpn"?2:1)){
  // All preferred direct feeds failed; retry independent public exchanges directly from the handset.
  const fallback=await Promise.allSettled([
   (async()=>{const [t,k]=await Promise.all([getJsonDirectRetry("https://api.binance.com/api/v3/ticker/24hr?symbol="+pair),getJsonDirectRetry("https://api.binance.com/api/v3/klines?symbol="+pair+"&interval=1d&limit=31")]);const rows=Array.isArray(k)?k:[],hist=rows.slice(0,-1).slice(-30).map((x:any)=>Number(x[7])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"Binance · direct retry",volume:Number(t.quoteVolume),change:Number(t.priceChangePercent),baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})(),
   (async()=>{const [t,k]=await Promise.all([getJsonDirectRetry("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+pair),getJsonDirectRetry("https://api.bybit.com/v5/market/kline?category=spot&symbol="+pair+"&interval=D&limit=31")]);const row=t.result?.list?.[0],rows=k.result?.list||[],hist=rows.slice(1).map((x:any)=>Number(x[6])).filter((x:number)=>Number.isFinite(x)&&x>0);return {name:"Bybit · direct retry",volume:Number(row?.turnover24h),change:Number(row?.price24hPcnt)*100,baseline:hist.length?hist.reduce((a:number,b:number)=>a+b,0)/hist.length:null};})()
  ]);
  valid=fallback.flatMap(r=>r.status==="fulfilled"&&Number.isFinite(r.value.volume)&&r.value.volume>0&&r.value.baseline!==null&&Number.isFinite(r.value.baseline)&&r.value.baseline>0?[r.value]:[]);
 }
 if(valid.length<(mode==="vpn"?2:1))throw new Error(mode==="vpn"?"at least two exchanges must provide both live and 30-day volume data":"no direct local exchange supplied valid 24h and 30-day volume data");
 const volumeUsd=valid.reduce((s,x)=>s+x.volume,0)/valid.length,baselineUsd=valid.reduce((s,x)=>s+Number(x.baseline),0)/valid.length,multiple=baselineUsd>0?volumeUsd/baselineUsd:0;
 const changes=valid.map(x=>x.change).filter(Number.isFinite);
 return {volumeUsd,baselineUsd,multiple,change24h:changes.length?changes.reduce((s,x)=>s+x,0)/changes.length:null,sourceCount:valid.length,sources:valid.map(x=>x.name),abnormal:multiple>=2.5};
}
export type AbnormalDexVolumeSnapshot={volumeUsd:number;baselineUsd:number;multiple:number;change24h:number|null;liquidityUsd:number|null;buyCount:number|null;sellCount:number|null;sourceCount:number;sources:string[];abnormal:boolean;};
export async function fetchAbnormalDexVolume(chain:string,address:string):Promise<AbnormalDexVolumeSnapshot>{
 const ds=String(chain||"").toLowerCase(),dexNetwork:Record<string,string>={ethereum:"ethereum",eth:"ethereum",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","42161":"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism","10":"optimism",polygon:"polygon",polygon_pos:"polygon", "137":"polygon",avalanche:"avalanche",avax:"avalanche","43114":"avalanche",sui:"sui",ton:"ton",aptos:"aptos",near:"near",sei:"sei",mantle:"mantle",cronos:"cronos"};
 const gtNetwork:Record<string,string>={ethereum:"eth",eth:"eth",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","42161":"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism","10":"optimism",polygon:"polygon_pos",polygon_pos:"polygon_pos","137":"polygon_pos",avalanche:"avax",avax:"avax","43114":"avax"};
 const network=dexNetwork[ds]||ds,gt=gtNetwork[ds]||network;
 const [dex,gecko]=await Promise.allSettled([
  (async()=>{const rows=await getJson("https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(network)+"/"+encodeURIComponent(address),9000);const list=Array.isArray(rows)?rows:[];const p=list.sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0))[0];if(!p)throw new Error("DexScreener pool missing");return {volume:Number(p.volume?.h24),change:Number(p.priceChange?.h24),liquidity:Number(p.liquidity?.usd),buys:Number(p.txns?.h24?.buys),sells:Number(p.txns?.h24?.sells)};})(),
  (async()=>{const j=await getJson("https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(gt)+"/tokens/"+encodeURIComponent(address)+"/pools?page=1",9000);const pools=j.data||[],p=pools.slice().sort((a:any,b:any)=>(Number(b?.attributes?.reserve_in_usd)||0)-(Number(a?.attributes?.reserve_in_usd)||0))[0];if(!p)throw new Error("GeckoTerminal pool missing");const attr=p.attributes||{},poolAddress=attr.address||p.id?.split("_").pop();if(!poolAddress)throw new Error("GeckoTerminal pool address missing");const hist=await getJson("https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(gt)+"/pools/"+encodeURIComponent(poolAddress)+"/ohlcv/day?aggregate=1&limit=31&currency=usd",9000);const rows=hist.data?.attributes?.ohlcv_list||[],volumes=rows.slice(1,31).map((x:any)=>Number(x[5])).filter((x:number)=>Number.isFinite(x)&&x>0);return {volume:Number(attr.volume_usd?.h24),liquidity:Number(attr.reserve_in_usd),baseline:volumes.length?volumes.reduce((a:number,b:number)=>a+b,0)/volumes.length:null};})()
 ]);
 let d=dex.status==="fulfilled"?dex.value:null,g=gecko.status==="fulfilled"?gecko.value:null;
 if(!d&&!g&&dex.status==="rejected"&&gecko.status==="rejected"){
  // Both direct DEX feeds failed; retry the same public providers directly from the handset.
  const fallback=await Promise.allSettled([
   (async()=>{const rows=await getJsonDirectRetry("https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(network)+"/"+encodeURIComponent(address),9000),list=Array.isArray(rows)?rows:[],p=list.slice().sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0))[0];if(!p)throw new Error("DexScreener pool missing");return {volume:Number(p.volume?.h24),change:Number(p.priceChange?.h24),liquidity:Number(p.liquidity?.usd),buys:Number(p.txns?.h24?.buys),sells:Number(p.txns?.h24?.sells)};})(),
   (async()=>{const j=await getJsonDirectRetry("https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(gt)+"/tokens/"+encodeURIComponent(address)+"/pools?page=1",9000),pools=j.data||[],p=pools.slice().sort((a:any,b:any)=>(Number(b?.attributes?.reserve_in_usd)||0)-(Number(a?.attributes?.reserve_in_usd)||0))[0];if(!p)throw new Error("GeckoTerminal pool missing");const attr=p.attributes||{},poolAddress=attr.address||p.id?.split("_").pop();if(!poolAddress)throw new Error("GeckoTerminal pool address missing");const hist=await getJsonDirectRetry("https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(gt)+"/pools/"+encodeURIComponent(poolAddress)+"/ohlcv/day?aggregate=1&limit=31&currency=usd",9000),rows=hist.data?.attributes?.ohlcv_list||[],volumes=rows.slice(1,31).map((x:any)=>Number(x[5])).filter((x:number)=>Number.isFinite(x)&&x>0);return {volume:Number(attr.volume_usd?.h24),liquidity:Number(attr.reserve_in_usd),baseline:volumes.length?volumes.reduce((a:number,b:number)=>a+b,0)/volumes.length:null};})()
  ]);
  const fallbackDex=fallback[0],fallbackGecko=fallback[1];d=fallbackDex.status==="fulfilled"?fallbackDex.value:null;g=fallbackGecko.status==="fulfilled"?fallbackGecko.value:null;
 }
 if(!d||!g||!Number.isFinite(d.volume)||d.volume<=0||!Number.isFinite(g.volume)||g.volume<=0||g.baseline===null||!Number.isFinite(g.baseline)||g.baseline<=0)throw new Error("دو منبع مستقل DEX و سابقه ۳۰روزه کافی نیست");
 const volumeUsd=(d.volume+g.volume)/2,baselineUsd=g.baseline,multiple=volumeUsd/baselineUsd,liquidities=[d.liquidity,g.liquidity].filter((x:any)=>Number.isFinite(x)&&x>0);
 return {volumeUsd,baselineUsd,multiple,change24h:Number.isFinite(d.change)?d.change:null,liquidityUsd:liquidities.length?liquidities.reduce((a:number,b:number)=>a+b,0)/liquidities.length:null,buyCount:Number.isFinite(d.buys)?d.buys:null,sellCount:Number.isFinite(d.sells)?d.sells:null,sourceCount:2,sources:["DexScreener","GeckoTerminal"],abnormal:multiple>=2.5};
}
export async function fetchFundamentalsForSymbol(symbol:string):Promise<FundamentalSnapshot|null>{
 const q=String(symbol||"").trim().toLowerCase();if(!q)return null;
 const search=await getJson(`${CG}/search?query=${encodeURIComponent(q)}`);
 const coins=(search.coins||[]) as Array<{id:string;symbol:string;name:string;market_cap_rank?:number}>;
 const matches=coins.filter(c=>c.symbol.toLowerCase()===q).sort((a,b)=>(a.market_cap_rank||999999)-(b.market_cap_rank||999999));
 if(!matches.length)return null;
 return fetchFundamentals(matches[0].id);
}

async function fetchCoinPaprikaSnapshot(name:string,symbol:string):Promise<FundamentalSnapshot|null>{
 try{
  const search=await getJson("https://api.coinpaprika.com/v1/search?q="+encodeURIComponent(symbol||name)+"&c=currencies&limit=20");
  const candidates=(search.currencies||[]) as Array<{id:string;name:string;symbol:string;rank?:number}>;
  const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");
  const same=candidates.filter(c=>c.symbol.toLowerCase()===symbol.toLowerCase());
  const match=same.find(c=>norm(c.name)===norm(name))||same.sort((a,b)=>(a.rank||999999)-(b.rank||999999))[0];
  if(!match)return null;
  const ticker=await getJson("https://api.coinpaprika.com/v1/tickers/"+encodeURIComponent(match.id)+"?quotes=USD"),usd=ticker?.quotes?.USD||{},num=(v:any)=>Number.isFinite(Number(v))?Number(v):null;
  return {id:match.id,name:match.name,symbol:match.symbol.toUpperCase(),marketCap:num(usd.market_cap),fdv:null,circulating:num(ticker?.circulating_supply),totalSupply:num(ticker?.total_supply),maxSupply:num(ticker?.max_supply),volume24h:num(usd.volume_24h),marketCapFdv:null,athChange:null,source:"CoinPaprika public API",sources:["CoinPaprika"],updatedAt:Date.now()};
 }catch{return null;}
}
export async function fetchFundamentalsForAsset(name:string,symbol:string):Promise<FundamentalSnapshot|null>{
 const q=String(name||symbol||"").trim().toLowerCase();if(!q)return null;
 let primary:FundamentalSnapshot|null=null;
 try{
  const search=await getJson(`${CG}/search?query=${encodeURIComponent(q)}`);
  const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");
  const matches=((search.coins||[]) as Array<{id:string;symbol:string;name:string;market_cap_rank?:number}>).filter(c=>c.symbol.toLowerCase()===symbol.toLowerCase());
  const exact=matches.find(c=>norm(c.name)===norm(name));
  const selected=exact||(matches.length?[...matches].sort((a,b)=>(a.market_cap_rank||Number.MAX_SAFE_INTEGER)-(b.market_cap_rank||Number.MAX_SAFE_INTEGER))[0]:null);
  if(selected)primary=await fetchFundamentals(selected.id);
 }catch{/* try the independent provider below */}
 const secondary=await fetchCoinPaprikaSnapshot(name,symbol);
 if(!primary)return secondary;
 if(!secondary)return primary;
 return {...primary,marketCap:primary.marketCap??secondary.marketCap,volume24h:primary.volume24h??secondary.volume24h,circulating:primary.circulating??secondary.circulating,totalSupply:primary.totalSupply??secondary.totalSupply,maxSupply:primary.maxSupply??secondary.maxSupply,source:"CoinGecko + CoinPaprika",sources:["CoinGecko","CoinPaprika"],updatedAt:Date.now()};
}


/** DEX flow uses pool transaction counts; it never invents USD buy/sell volume. */
/** DEX trade flow is time-filtered from actual GeckoTerminal swaps; it never substitutes a broader bucket. */
async function fetchDexTradeFlowUncached(chain:string,address:string,windowHours:number):Promise<FlowSnapshot>{
 const aliases:Record<string,string>={ethereum:"eth",eth:"eth",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","42161":"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism","10":"optimism",polygon:"polygon_pos",polygon_pos:"polygon_pos","137":"polygon_pos",avalanche:"avax",avax:"avax","43114":"avax",sui:"sui",ton:"ton",aptos:"aptos",near:"near",sei:"sei",mantle:"mantle",cronos:"cronos"};
 const network=aliases[String(chain||"").toLowerCase()]||String(chain||"").toLowerCase(),tokenAddress=String(address||"").trim();
 if(!network||!tokenAddress||!Number.isFinite(windowHours)||windowHours<=0)throw new Error("شناسه DEX یا بازه زمانی نامعتبر است.");
 const poolUrl="https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(network)+"/tokens/"+encodeURIComponent(tokenAddress)+"/pools?page=1&include=base_token,quote_token";let poolData:any;try{poolData=await getJson(poolUrl,12000);}catch{poolData=await getJsonDirectRetry(poolUrl,12000);}
 const pools=Array.isArray(poolData.data)?poolData.data:[],pool=pools.filter((p:any)=>String(p.attributes?.address||"").length>10).sort((a:any,b:any)=>(Number(b.attributes?.reserve_in_usd)||0)-(Number(a.attributes?.reserve_in_usd)||0))[0];
 if(!pool)throw new Error("استخر معتبر GeckoTerminal برای این توکن پیدا نشد.");
 const poolAddress=String(pool.attributes?.address||pool.id?.split("_").pop()||"");if(!poolAddress)throw new Error("آدرس استخر DEX نامعتبر است.");
 const tradeUrl="https://api.geckoterminal.com/api/v2/networks/"+encodeURIComponent(network)+"/pools/"+encodeURIComponent(poolAddress)+"/trades?token="+encodeURIComponent(tokenAddress)+"&limit=100";let tradeData:any;try{tradeData=await getJson(tradeUrl,12000);}catch{tradeData=await getJsonDirectRetry(tradeUrl,12000);}
 const now=Date.now(),start=now-windowHours*3600_000,rows=Array.isArray(tradeData.data)?tradeData.data:[];
 const trades=rows.map((x:any)=>x.attributes||{}).map((x:any)=>({kind:String(x.kind||"").toLowerCase(),usd:Number(x.volume_in_usd),time:Date.parse(x.block_timestamp||x.timestamp||"")})).filter((x:any)=>(x.kind==="buy"||x.kind==="sell")&&Number.isFinite(x.usd)&&x.usd>0&&Number.isFinite(x.time)&&x.time>=start&&x.time<=now);
 if(!trades.length)throw new Error("در این بازه معامله واقعی قابل‌تأییدی از استخر دریافت نشد.");
 const buyUsd=trades.filter((x:any)=>x.kind==="buy").reduce((s:number,x:any)=>s+x.usd,0),sellUsd=trades.filter((x:any)=>x.kind==="sell").reduce((s:number,x:any)=>s+x.usd,0),total=buyUsd+sellUsd;
 const amounts=trades.map((x:any)=>x.usd).sort((a:number,b:number)=>a-b),threshold=Math.max(500,amounts[Math.floor((amounts.length-1)*.9)]||0),large=trades.filter((x:any)=>x.usd>=threshold),largeBuyUsd=large.filter((x:any)=>x.kind==="buy").reduce((s:number,x:any)=>s+x.usd,0),largeSellUsd=large.filter((x:any)=>x.kind==="sell").reduce((s:number,x:any)=>s+x.usd,0);
 let onchainWhaleFlow:FlowSnapshot["onchainWhaleFlow"];
 const coinLobsterChain=network==="eth"?"ethereum":network;
 if(["ethereum","base","arbitrum"].includes(coinLobsterChain)&&windowHours>=4){
  const path=(await getNetworkMode())==="vpn"?"vpn":"direct",provider=rankProviders("onchain",path,["CoinLobster"] as const)[0],started=Date.now();
  try{
   const payload=await getJson("https://coinlobster.com/api/public/onchain-whales?limit=200&chain="+encodeURIComponent(coinLobsterChain),6500),rows=Array.isArray(payload?.whales)?payload.whales:null;
   if(payload?.success!==true||!rows)throw Error("CoinLobster on-chain whale schema invalid");
   const matching=rows.filter((row:any)=>String(row?.tokenAddress||"").toLowerCase()===tokenAddress.toLowerCase()&&Number(row?.amountUsd)>=250000&&Number(row?.timestamp)>=start&&Number(row?.timestamp)<=now+30000&&Number(row?.timestamp)>0);
   if(matching.length){
    const latestAt=Math.max(...matching.map((row:any)=>Number(row.timestamp))),ageMs=Math.max(0,now-latestAt),buyUsd=matching.filter((row:any)=>row.isBuy===true).reduce((sum:number,row:any)=>sum+Number(row.amountUsd),0),sellUsd=matching.filter((row:any)=>row.isBuy===false).reduce((sum:number,row:any)=>sum+Number(row.amountUsd),0),walletCount=new Set(matching.map((row:any)=>String(row.wallet||"").toLowerCase()).filter(Boolean)).size,freshness=Math.max(0,1-ageMs/(2*3600_000)),completeness=Math.min(1,matching.length/5);
    onchainWhaleFlow={buyUsd,sellUsd,netUsd:buyUsd-sellUsd,tradeCount:matching.length,walletCount,latestAt,ageMs,chain:coinLobsterChain,source:"CoinLobster public on-chain DEX swaps",coverageNote:"فقط سوآپ‌های DEX با ارزش حداقل ۲۵۰٬۰۰۰ دلار در Ethereum/Base/Arbitrum؛ فید عمومی حدود یک ساعت تأخیر دارد و نمونه کامل همه تراکنش‌ها یا همه زنجیره‌ها نیست."};
    recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.55*freshness+.45*completeness,freshness,completeness});
   }else recordProviderSuccess("onchain",path,provider,Date.now()-started,{quality:.25,freshness:.5,completeness:.1});
  }catch{recordProviderFailure("onchain",path,provider);}
 }
 return {symbol:String(pool.attributes?.name||tokenAddress.slice(0,8)),windowHours,buyUsd,sellUsd,netUsd:buyUsd-sellUsd,buyRatio:total>0?buyUsd/total:0,largeBuyUsd,largeSellUsd,largeTradeCount:large.length,whaleBuyCount:large.filter((x:any)=>x.kind==="buy").length,whaleSellCount:large.filter((x:any)=>x.kind==="sell").length,tradeCount:trades.length,coverage:"sampled",sampleNote:"معاملات واقعی GeckoTerminal در بازه دقیق "+windowHours+" ساعت؛ فقط معاملات بازگشتی API عمومی، نه کل معاملات بازار.",updatedAt:Date.now(),marketKind:"DEX",source:"GeckoTerminal",sources:["GeckoTerminal",...(onchainWhaleFlow?["CoinLobster on-chain"]:[])],sourceCount:onchainWhaleFlow?2:1,directionalSource:"GeckoTerminal",onchainWhaleFlow};
}

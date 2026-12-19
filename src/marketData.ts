export type QuoteSource = "Binance" | "KuCoin" | "Bybit" | "CoinGecko" | "CoinMarketCap" | "CoinGlass";
export type AggregatedQuote = {symbol:string;price:number;source:QuoteSource;sourceTime:number|null;receivedAt:number;ageMs:number|null;quality:"exchange-timestamp"|"receive-time";market:"CEX"|"aggregated";};
type Candidate = Omit<AggregatedQuote,"ageMs">;
const CG_IDS:Record<string,string>={BTC:"bitcoin",ETH:"ethereum",BNB:"binancecoin",SOL:"solana",XRP:"ripple",ADA:"cardano",DOGE:"dogecoin",TRX:"tron",TON:"the-open-network",SUI:"sui",AVAX:"avalanche-2",LINK:"chainlink",DOT:"polkadot",LTC:"litecoin",BCH:"bitcoin-cash",UNI:"uniswap",NEAR:"near",APT:"aptos",ARB:"arbitrum",OP:"optimism",PEPE:"pepe",SHIB:"shiba-inu",WAL:"walrus-2"};
const stableQuote=(s:string)=>s.endsWith("USDT")||s.endsWith("USDC")||s.endsWith("USD");
const safeNum=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
async function get(url:string,timeout=4500){const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:"no-store"});if(!r.ok)throw Error(String(r.status));return await r.json();}finally{clearTimeout(t);}}
export async function fetchAggregatedQuote(rawSymbol:string):Promise<AggregatedQuote|null>{
 const symbol=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,"");const base=symbol.endsWith("USDT")?symbol.slice(0,-4):symbol.endsWith("USDC")?symbol.slice(0,-4):symbol.endsWith("USD")?symbol.slice(0,-3):symbol;
 const jobs:Promise<Candidate|null>[]=[
  (async()=>{const started=Date.now();try{const j=await get("https://api.binance.com/api/v3/ticker/24hr?symbol="+symbol);const price=safeNum(j.lastPrice);return price?{symbol:base,price,source:"Binance",sourceTime:null,receivedAt:Date.now(),quality:"receive-time",market:"CEX"}:null;}catch{return null;}})(),
  (async()=>{try{const j=await get("https://api.kucoin.com/api/v1/market/allTickers");const row=(j.data?.ticker||[]).find((x:any)=>x.symbol===base+"-USDT"||x.symbol===base+"-USDC");const price=safeNum(row?.last);return price?{symbol:base,price,source:"KuCoin",sourceTime:Number(j.data?.time)||null,receivedAt:Date.now(),quality:j.data?.time?"exchange-timestamp":"receive-time",market:"CEX"}:null;}catch{return null;}})(),
  (async()=>{try{const j=await get("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+symbol);const row=j.result?.list?.[0];const price=safeNum(row?.lastPrice);return price?{symbol:base,price,source:"Bybit",sourceTime:Number(j.time)||null,receivedAt:Date.now(),quality:j.time?"exchange-timestamp":"receive-time",market:"CEX"}:null;}catch{return null;}})(),
  (async()=>{const id=CG_IDS[base];if(!id)return null;try{const j=await get("https://api.coingecko.com/api/v3/simple/price?ids="+id+"&vs_currencies=usd&include_last_updated_at=true");const price=safeNum(j[id]?.usd);return price?{symbol:base,price,source:"CoinGecko",sourceTime:Number(j[id]?.last_updated_at)*1000||null,receivedAt:Date.now(),quality:j[id]?.last_updated_at?"exchange-timestamp":"receive-time",market:"aggregated"}:null;}catch{return null;}})()
 ];
 jobs.push((async()=>{try{const r=await get("https://crypto-radar-alerts.love-elshan.workers.dev/api/market/quote?symbol="+base,6500);const x=r.selected;if(!x)return null;const price=safeNum(x.price);return price?{symbol:base,price,source:x.source as QuoteSource,sourceTime:Number(x.sourceTime)||null,receivedAt:Number(x.receivedAt)||Date.now(),quality:x.sourceTime?"exchange-timestamp":"receive-time",market:x.market==="CEX"?"CEX":"aggregated"}:null;}catch{return null;}})());
 const rows=(await Promise.all(jobs)).filter((x):x is Candidate=>!!x&&Date.now()-x.receivedAt<15000);
 if(!rows.length)return null;
 const priority:Record<QuoteSource,number>={Binance:0,KuCoin:1,Bybit:2,CoinGecko:3,CoinMarketCap:4,CoinGlass:5};
 rows.sort((a,b)=>{if(a.sourceTime&&b.sourceTime&&a.sourceTime!==b.sourceTime)return b.sourceTime-a.sourceTime;if(!!a.sourceTime!==!!b.sourceTime)return a.sourceTime?-1:1;return priority[a.source]-priority[b.source];});
 const best=rows[0];return {...best,ageMs:best.sourceTime?Math.max(0,Date.now()-best.sourceTime):null};
}
export type CexListing={exchange:"Binance"|"KuCoin"|"Bybit";symbol:string;pair:string;};
let listingCache:{at:number;rows:CexListing[]}={at:0,rows:[]};
export async function findCexListings(rawSymbol:string):Promise<CexListing[]>{
 const base=rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g,"");if(!base)return [];
 if(Date.now()-listingCache.at>10*60_000){
  const [b,k,y]=await Promise.allSettled([
   get("https://api.binance.com/api/v3/exchangeInfo",12000),
   get("https://api.kucoin.com/api/v2/symbols",12000),
   get("https://api.bybit.com/v5/market/instruments-info?category=spot&limit=1000",12000)
  ]);
  const rows:CexListing[]=[];
  if(b.status==="fulfilled")for(const x of b.value.symbols||[])if(x.status==="TRADING"&&x.isSpotTradingAllowed&&x.quoteAsset==="USDT")rows.push({exchange:"Binance",symbol:x.baseAsset,pair:x.symbol});
  if(k.status==="fulfilled")for(const x of k.value.data||[])if(x.enableTrading&&x.quoteCurrency==="USDT")rows.push({exchange:"KuCoin",symbol:x.baseCurrency,pair:x.symbol});
  if(y.status==="fulfilled")for(const x of y.value.result?.list||[])if(x.status==="Trading"&&x.quoteCoin==="USDT")rows.push({exchange:"Bybit",symbol:x.baseCoin,pair:x.symbol});
  listingCache={at:Date.now(),rows};
 }
 return listingCache.rows.filter(x=>x.symbol.toUpperCase()===base);
}
export function normalizeCexSymbol(symbol:string){return symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");}

export type CexAssetSearch={id:string;symbol:string;name:string;listings:CexListing[];};
export async function searchCexAssets(query:string):Promise<CexAssetSearch[]>{
 const q=query.trim();if(!q)return [];
 const response=await get("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(q),7000);
 const coins=(response.coins||[]).slice(0,12) as Array<{id:string;symbol:string;name:string}>;
 const unique=[...new Map(coins.map(c=>[c.symbol.toUpperCase(),c])).values()];
 const results=await Promise.all(unique.map(async c=>({id:c.id,symbol:c.symbol.toUpperCase(),name:c.name,listings:await findCexListings(c.symbol)})));
 return results.filter(x=>x.listings.length>0).slice(0,8);
}

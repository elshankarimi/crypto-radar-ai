import {fetchMarket,fetchMarketDirect,getNetworkMode} from "./network";
import {rankProviders,recordProviderSuccess,recordProviderFailure} from "./providerRouter";
export type ChainToken={id:string;chainId:string;address:string;symbol:string;name:string;price:number;change24h:number;liquidity:number;marketCap:number;source:"dexscreener"|"geckoterminal";pairAddress?:string;};
export type MarketCoin={id:string;symbol:string;name:string;rank:number;price:number;change24h:number;marketCap:number;volume24h:number;};
const CG="https://api.coingecko.com/api/v3",GT="https://api.geckoterminal.com/api/v2",DS="https://api.dexscreener.com";
export const CHAIN_LABELS:Record<string,string>={ethereum:"Ethereum",solana:"Solana",bsc:"BNB Chain",base:"Base",arbitrum:"Arbitrum",optimism:"Optimism",tron:"TRON",sui:"Sui",near:"NEAR",polygon:"Polygon",avalanche:"Avalanche",aptos:"Aptos",ton:"TON",fantom:"Fantom",linea:"Linea",zksync:"zkSync",osmosis:"Osmosis",injective:"Injective",sei:"Sei",mantle:"Mantle",cronos:"Cronos",gnosis:"Gnosis",eth:"Ethereum",polygon_pos:"Polygon",avax:"Avalanche",ftm:"Fantom"};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,""),isAddress=(q:string)=>/^(0x[0-9a-f]{12,}|[1-9a-hj-np-z]{28,})$/i.test(q.trim());
const alias=(s:string)=>({eth:"ethereum",polygon_pos:"polygon",avax:"avalanche",ftm:"fantom"} as Record<string,string>)[s]||s;
async function json(url:string,timeout=12000){const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);try{const r=await fetchMarketDirect(url,{signal:c.signal,cache:"no-store",headers:{Accept:"application/json"}});if(!r.ok)throw Error("HTTP "+r.status);return await r.json();}finally{clearTimeout(t);}}
function fromGecko(rows:any[],q:string):ChainToken[]{const nq=norm(q),addr=isAddress(q),best=new Map<string,{v:ChainToken;s:number}>();for(const row of rows){const a=row?.attributes||{},network=String(row?.relationships?.network?.data?.id||""),tokenAddr=String(a.base_token_address||""),sym=String(a.base_token_symbol||""),name=String(a.base_token_name||sym),ns=norm(sym),nn=norm(name);if(!network||!tokenAddr||!(addr?tokenAddr.toLowerCase()===q.toLowerCase():ns===nq||nn===nq||ns.startsWith(nq)||nn.startsWith(nq)))continue;const price=Number(a.base_token_price_usd);if(!Number.isFinite(price)||price<=0)continue;const s=addr||ns===nq?0:nn===nq?1:ns.startsWith(nq)?2:3,v:ChainToken={id:alias(network)+":"+tokenAddr,chainId:alias(network),address:tokenAddr,symbol:sym||"?",name,price,change24h:Number(a.price_change_percentage?.h24)||0,liquidity:Number(a.reserve_in_usd)||0,marketCap:Number(a.market_cap_usd||a.fdv_usd)||0,source:"geckoterminal",pairAddress:String(a.address||"")};const old=best.get(v.id);if(!old||s<old.s||s===old.s&&v.liquidity>old.v.liquidity)best.set(v.id,{v,s});}return [...best.values()].sort((a,b)=>a.s-b.s||b.v.liquidity-a.v.liquidity).map(x=>x.v);}
function fromDex(rows:any[],q:string):ChainToken[]{const nq=norm(q),addr=isAddress(q),best=new Map<string,ChainToken>();for(const p of rows){const bt=p?.baseToken||{},qt=p?.quoteToken||{},isBase=addr?String(bt.address||"").toLowerCase()===q.toLowerCase():norm(bt.symbol||"")===nq||norm(bt.name||"")===nq||norm(bt.symbol||"").startsWith(nq)||norm(bt.name||"").startsWith(nq);const token=isBase?bt:qt;if(!token?.address)continue;const chain=alias(String(p.chainId||"").toLowerCase()),price=Number(p.priceUsd),liq=Number(p.liquidity?.usd)||0;if(!chain||!Number.isFinite(price)||price<=0)continue;const v:ChainToken={id:chain+":"+token.address,chainId:chain,address:String(token.address),symbol:String(token.symbol||"?"),name:String(token.name||token.symbol||"?"),price,change24h:Number(p.priceChange?.h24)||0,liquidity:liq,marketCap:Number(p.marketCap||p.fdv)||0,source:"dexscreener",pairAddress:String(p.pairAddress||"")};const old=best.get(v.id);if(!old||v.liquidity>old.liquidity)best.set(v.id,v);}return [...best.values()];}
export async function searchDexTokens(q:string):Promise<ChainToken[]>{
 const query=q.trim();if(!query)return [];
 const path=(await getNetworkMode())==="vpn"?"vpn":"direct",priority=["DexScreener","GeckoTerminal"] as const,ordered=rankProviders("dex",path,priority);
 const results=await Promise.allSettled(ordered.map(async provider=>{
  const started=Date.now();
  try{
   const payload=provider==="DexScreener"?await json(DS+"/latest/dex/search?q="+encodeURIComponent(query),8500):await json(GT+"/search/pools?query="+encodeURIComponent(query),8500);
   const mapped=provider==="DexScreener"?fromDex(payload?.pairs||[],query):fromGecko(payload?.data||[],query);
   if(!mapped.length)throw Error(provider+" returned no valid matching DEX pools");
   const completeness=Math.min(1,mapped.length/12),liquidityCoverage=mapped.filter(row=>row.liquidity>0).length/mapped.length,freshness=.75,quality=.45*completeness+.35*liquidityCoverage+.20*freshness;
   recordProviderSuccess("dex",path,provider,Date.now()-started,{quality,freshness,completeness:liquidityCoverage});
   return mapped;
  }catch(error){recordProviderFailure("dex",path,provider);throw error;}
 }));
 const rows=results.flatMap(result=>result.status==="fulfilled"?result.value:[]);
 const best=new Map<string,ChainToken>();for(const token of rows){const old=best.get(token.id);if(!old||token.liquidity>old.liquidity)best.set(token.id,token);}
 return [...best.values()].sort((a,b)=>b.liquidity-a.liquidity).slice(0,40);
}
export async function searchExternalCoins(q:string):Promise<MarketCoin[]>{
 const query=q.trim();if(!query)return [];
 const normq=norm(query);
 const [cg,cmc]=await Promise.all([
  json(CG+"/search?query="+encodeURIComponent(query),12000).catch(()=>({coins:[]} as any)),
  json("https://api.coinmarketcap.com/data-api/v3/cryptocurrency/search?keyword="+encodeURIComponent(query)+"&limit=12&sort=cmc_rank_asc&convert=USD",12000).catch(()=>null)
 ]);
 const coins=(cg.coins||[]).filter((x:any)=>norm(x.symbol)===normq||norm(x.name)===normq||norm(x.symbol).startsWith(normq)||norm(x.name).startsWith(normq)).slice(0,8);
 const ids=coins.map((x:any)=>x.id).filter(Boolean);
 const cgRows:any[]=ids.length?await json(CG+"/coins/markets?vs_currency=usd&ids="+encodeURIComponent(ids.join(","))+"&order=market_cap_desc&per_page=12&page=1&sparkline=false&price_change_percentage=24h",12000).catch(()=>[]):[];
 const mapped:MarketCoin[]=cgRows.map((x:any)=>({id:String(x.id),symbol:String(x.symbol||"").toUpperCase(),name:String(x.name||""),rank:Number(x.market_cap_rank)||0,price:Number(x.current_price)||0,change24h:Number(x.price_change_percentage_24h)||0,marketCap:Number(x.market_cap)||0,volume24h:Number(x.total_volume)||0}));
 const cmcRows=cmc?.data?.cryptoCurrencyList||cmc?.data?.crypto||[];
 for(const x of cmcRows){const symbol=String(x.symbol||"").toUpperCase();if(!symbol)continue;mapped.push({id:"cmc:"+String(x.id||symbol),symbol,name:String(x.name||symbol),rank:Number(x.cmcRank||x.rank)||0,price:Number(x.quotes?.[0]?.price||x.quote?.USD?.price)||0,change24h:Number(x.quotes?.[0]?.percentChange24h||x.quote?.USD?.percent_change_24h)||0,marketCap:Number(x.quotes?.[0]?.marketCap||x.quote?.USD?.market_cap)||0,volume24h:Number(x.quotes?.[0]?.volume24h||x.quote?.USD?.volume_24h)||0});}
 return [...new Map(mapped.map(x=>[x.id,x])).values()].sort((a,b)=>(a.rank||999999)-(b.rank||999999)).slice(0,20);
}
export async function fetchTopCoins(page:number,apiKey:string):Promise<MarketCoin[]>{const headers:Record<string,string>={Accept:"application/json"};if(apiKey.trim())headers["x-cg-demo-api-key"]=apiKey.trim();const url=`${CG}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}&sparkline=false&price_change_percentage=24h`;let lastStatus=0,rows:any[]=[];for(let attempt=0;attempt<3;attempt++){const r=await fetchMarket(url,{headers,cache:"no-store"});lastStatus=r.status;if(r.ok){const data=await r.json();if(Array.isArray(data)&&data.length){rows=data;break;}throw new Error("CoinGecko فهرست خالی برگرداند.");}if(r.status!==429&&r.status<500)break;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,800*(attempt+1)));}if(!rows.length)throw new Error(lastStatus===401||lastStatus===403?"کلید API کوین‌گکو معتبر نیست یا دسترسی API محدود شده است.":lastStatus===429?"محدودیت درخواست CoinGecko؛ چند لحظه بعد دوباره تلاش کن.":`دریافت رتبه‌بندی بازار ناموفق بود (${lastStatus||"network"})`);return rows.map((c:any)=>({id:c.id,symbol:c.symbol,name:c.name,rank:c.market_cap_rank||0,price:Number(c.current_price)||0,change24h:Number(c.price_change_percentage_24h)||0,marketCap:Number(c.market_cap)||0,volume24h:Number(c.total_volume)||0}));}
export function normalizeBinanceSymbol(symbol:string){return symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");}

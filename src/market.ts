import {fetchMarket} from "./network";
export type ChainToken={id:string;chainId:string;address:string;symbol:string;name:string;price:number;change24h:number;liquidity:number;marketCap:number;source:"dexscreener"|"coingecko";pairAddress?:string;};
export type MarketCoin={id:string;symbol:string;name:string;rank:number;price:number;change24h:number;marketCap:number;volume24h:number;};
const CG="https://api.coingecko.com/api/v3";
const DS="https://api.dexscreener.com";
export const CHAIN_LABELS:Record<string,string>={ethereum:"Ethereum",solana:"Solana",bsc:"BNB Chain",base:"Base",arbitrum:"Arbitrum",optimism:"Optimism",tron:"TRON",sui:"Sui",near:"NEAR",polygon:"Polygon",avalanche:"Avalanche",aptos:"Aptos",ton:"TON",fantom:"Fantom",linea:"Linea",zksync:"zkSync",osmosis:"Osmosis",injective:"Injective",sei:"Sei",mantle:"Mantle",cronos:"Cronos",gnosis:"Gnosis"};
export async function searchDexTokens(q:string):Promise<ChainToken[]>{
 const r=await fetchMarket(`${DS}/latest/dex/search?q=${encodeURIComponent(q)}`,{headers:{Accept:"application/json"}});
 if(!r.ok)throw new Error(`جست‌وجوی چندشبکه‌ای ناموفق بود (${r.status})`);
 const j=await r.json();const pairs=Array.isArray(j.pairs)?j.pairs:[];
 const best=new Map<string,ChainToken>();
 for(const p of pairs){const a=p.baseToken?.address;if(!a||!p.chainId||!p.priceUsd)continue;const id=`${p.chainId}:${a}`;const item:ChainToken={id,chainId:p.chainId,address:a,symbol:p.baseToken.symbol||"?",name:p.baseToken.name||p.baseToken.symbol||"Unknown",price:Number(p.priceUsd)||0,change24h:Number(p.priceChange?.h24)||0,liquidity:Number(p.liquidity?.usd)||0,marketCap:Number(p.marketCap||p.fdv)||0,source:"dexscreener",pairAddress:p.pairAddress};const old=best.get(id);if(!old||item.liquidity>old.liquidity)best.set(id,item);}
 return [...best.values()].sort((a,b)=>b.liquidity-a.liquidity).slice(0,30);
}
export async function fetchTopCoins(page:number,apiKey:string):Promise<MarketCoin[]>{
 const headers:Record<string,string>={Accept:"application/json"};if(apiKey.trim())headers["x-cg-demo-api-key"]=apiKey.trim();
 const url=`${CG}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}&sparkline=false&price_change_percentage=24h`;
 let lastStatus=0,rows:any[]=[];
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetchMarket(url,{headers,cache:"no-store"});lastStatus=r.status;
  if(r.ok){const data=await r.json();if(Array.isArray(data)&&data.length){rows=data;break;}throw new Error("CoinGecko فهرست خالی برگرداند.");}
  if(r.status!==429&&r.status<500)break;
  if(attempt<2)await new Promise(resolve=>setTimeout(resolve,800*(attempt+1)));
 }
 if(!rows.length)throw new Error(lastStatus===401||lastStatus===403?"کلید API کوین‌گکو معتبر نیست یا دسترسی API محدود شده است.":lastStatus===429?"محدودیت درخواست CoinGecko؛ چند لحظه بعد دوباره تلاش کن.":`دریافت رتبه‌بندی بازار ناموفق بود (${lastStatus||"network"})`);
 return rows.map((c:any)=>({id:c.id,symbol:c.symbol,name:c.name,rank:c.market_cap_rank||0,price:Number(c.current_price)||0,change24h:Number(c.price_change_percentage_24h)||0,marketCap:Number(c.market_cap)||0,volume24h:Number(c.total_volume)||0}));
}
export function normalizeBinanceSymbol(symbol:string){return symbol.toUpperCase().replace(/[^A-Z0-9]/g,"");}

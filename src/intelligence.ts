export type FundamentalSnapshot={id:string;name:string;symbol:string;marketCap:number|null;fdv:number|null;circulating:number|null;totalSupply:number|null;maxSupply:number|null;volume24h:number|null;marketCapFdv:number|null;athChange:number|null;source:string;updatedAt:number;};
export type FlowSnapshot={symbol:string;windowHours:1|4|24;buyUsd:number;sellUsd:number;netUsd:number;buyRatio:number;largeBuyUsd:number;largeSellUsd:number;largeTradeCount:number;tradeCount:number;coverage:"sampled"|"unavailable";sampleNote:string;updatedAt:number;marketKind?:"CEX"|"DEX";buyCount?:number;sellCount?:number;volumeUsd?:number;};
const CG="https://api.coingecko.com/api/v3";
async function getJson(url:string,timeout=9000){const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);try{const r=await fetch(url,{signal:c.signal,cache:"no-store",headers:{accept:"application/json"}});if(!r.ok)throw new Error("HTTP "+r.status);return await r.json();}finally{clearTimeout(t);}}
export async function fetchFundamentals(id:string):Promise<FundamentalSnapshot|null>{
 if(!id)return null;const j=await getJson(`${CG}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`),m=j.market_data||{},num=(v:any)=>Number.isFinite(Number(v))?Number(v):null;
 const marketCap=num(m.market_cap?.usd),fdv=num(m.fully_diluted_valuation?.usd);
 return {id:j.id,name:j.name,symbol:String(j.symbol||"").toUpperCase(),marketCap,fdv,circulating:num(m.circulating_supply),totalSupply:num(m.total_supply),maxSupply:num(m.max_supply),volume24h:num(m.total_volume?.usd),marketCapFdv:marketCap&&fdv?marketCap/fdv:null,athChange:num(m.ath_change_percentage?.usd),source:"CoinGecko public API",updatedAt:Date.now()};
}
export async function fetchTradeFlow(symbol:string,windowHours:1|4|24):Promise<FlowSnapshot>{
 const pair=symbol.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/USDT$/,"")+"USDT",end=Date.now();
 const rows=await getJson(`https://api.binance.com/api/v3/aggTrades?symbol=${pair}&endTime=${end}&limit=1000`,10000);
 if(!Array.isArray(rows)||!rows.length)throw new Error("No recent aggregate trades");
 const trades=(rows as Array<{p:string;q:string;m:boolean;T:number}>).filter(t=>Number(t.T)>=end-windowHours*3600_000),notionals=trades.map(t=>Number(t.p)*Number(t.q)).filter(Number.isFinite),median=[...notionals].sort((a,b)=>a-b)[Math.floor(notionals.length/2)]||0,largeThreshold=Math.max(10000,median*10);
 let buyUsd=0,sellUsd=0,largeBuyUsd=0,largeSellUsd=0,largeTradeCount=0;
 for(const t of trades){const usd=Number(t.p)*Number(t.q);if(!Number.isFinite(usd))continue;if(t.m){sellUsd+=usd;if(usd>=largeThreshold){largeSellUsd+=usd;largeTradeCount++;}}else{buyUsd+=usd;if(usd>=largeThreshold){largeBuyUsd+=usd;largeTradeCount++;}}}
 const total=buyUsd+sellUsd;return {symbol:pair,windowHours,buyUsd,sellUsd,netUsd:buyUsd-sellUsd,buyRatio:total?buyUsd/total:.5,largeBuyUsd,largeSellUsd,largeTradeCount,tradeCount:trades.length,coverage:"sampled",sampleNote:`نمونه ۱۰۰۰ معامله اخیر Binance؛ پوشش کامل حجم بازه ${windowHours} ساعته تضمین نمی‌شود.`,updatedAt:Date.now(),marketKind:"CEX"};
}

export async function fetchFundamentalsForSymbol(symbol:string):Promise<FundamentalSnapshot|null>{
 const q=String(symbol||"").trim().toLowerCase();if(!q)return null;
 const search=await getJson(`${CG}/search?query=${encodeURIComponent(q)}`);
 const coins=(search.coins||[]) as Array<{id:string;symbol:string;name:string;market_cap_rank?:number}>;
 const matches=coins.filter(c=>c.symbol.toLowerCase()===q).sort((a,b)=>(a.market_cap_rank||999999)-(b.market_cap_rank||999999));
 if(!matches.length)return null;
 return fetchFundamentals(matches[0].id);
}

export async function fetchFundamentalsForAsset(name:string,symbol:string):Promise<FundamentalSnapshot|null>{
 const q=String(name||symbol||"").trim().toLowerCase();if(!q)return null;
 const search=await getJson(`${CG}/search?query=${encodeURIComponent(q)}`);
 const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");
 const matches=((search.coins||[]) as Array<{id:string;symbol:string;name:string;market_cap_rank?:number}>).filter(c=>c.symbol.toLowerCase()===symbol.toLowerCase());
 const exact=matches.find(c=>norm(c.name)===norm(name));
 if(exact)return fetchFundamentals(exact.id);
 if(matches.length===1)return fetchFundamentals(matches[0].id);
 // For symbol-only defaults (for example BTC/ETH), prefer the highest-ranked exact-symbol match.
 if(matches.length>1){const ranked=[...matches].sort((a,b)=>(a.market_cap_rank||Number.MAX_SAFE_INTEGER)-(b.market_cap_rank||Number.MAX_SAFE_INTEGER));if(ranked[0]?.market_cap_rank)return fetchFundamentals(ranked[0].id);}
 return null;
}


/** DEX flow uses pool transaction counts; it never invents USD buy/sell volume. */
export async function fetchDexTradeFlow(chain:string,address:string,windowHours:1|4|24):Promise<FlowSnapshot>{
 const aliases:Record<string,string>={ethereum:"ethereum",eth:"ethereum",solana:"solana",sol:"solana",bsc:"bsc","56":"bsc",base:"base",arbitrum:"arbitrum","arbitrum-one":"arbitrum",optimism:"optimism",polygon:"polygon",avalanche:"avalanche",avax:"avalanche",fantom:"fantom",linea:"linea",tron:"tron",sui:"sui",ton:"ton",aptos:"aptos",near:"near",sei:"sei",mantle:"mantle",cronos:"cronos"};
 const network=aliases[String(chain||"").toLowerCase()]||String(chain||"").toLowerCase();
 const response=await getJson("https://api.dexscreener.com/token-pairs/v1/"+encodeURIComponent(network)+"/"+encodeURIComponent(address),10000);
 if(!Array.isArray(response)||!response.length)throw new Error("DEX pool transactions unavailable");
 const key=windowHours===1?"h1":windowHours===4?"h6":"h24";
 const pairs=response.filter((p:any)=>p?.txns?.[key]).sort((a:any,b:any)=>(Number(b?.liquidity?.usd)||0)-(Number(a?.liquidity?.usd)||0));
 const pair=pairs[0];if(!pair)throw new Error("DEX transaction counts unavailable");
 const bucket=pair.txns[key],buyCount=Math.max(0,Number(bucket.buys)||0),sellCount=Math.max(0,Number(bucket.sells)||0),tradeCount=buyCount+sellCount;
 if(!tradeCount)throw new Error("No DEX transactions in selected window");
 const volumeUsd=Math.max(0,Number(pair.volume?.[key])||0);
 return {symbol:String(pair.baseToken?.symbol||address.slice(0,8)),windowHours,buyUsd:0,sellUsd:0,netUsd:0,buyRatio:buyCount/tradeCount,largeBuyUsd:0,largeSellUsd:0,largeTradeCount:0,tradeCount,coverage:"sampled",sampleNote:windowHours===4?"DexScreener برای این نما آمار ۶ ساعته دارد؛ این مقدار تقریب ۴ ساعت نیست و با برچسب ۶ ساعت نمایش داده می‌شود. تفکیک حجم خرید/فروش در دسترس نیست.":"DexScreener تعداد معاملات استخر را گزارش می‌کند؛ تفکیک حجم دلاری خرید و فروش در دسترس نیست.",updatedAt:Date.now(),marketKind:"DEX",buyCount,sellCount,volumeUsd};
}

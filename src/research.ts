import {fetchMarket,fetchMarketDirect,fetchPublicTextDirect,fetchWorkerFallback,getNetworkMode} from "./network";
import {analyze,riskLevels,type Candle,type IndicatorSnapshot} from "./analysis";
import {rankProviders,recordProviderSuccess,recordProviderFailure} from "./providerRouter";
import {normalizeAIAnalysis} from "./aiValidation";
export type ProjectResearch = {
  id:string; name:string; symbol:string; description:string; categories:string[];
  website:string|null; github:string|null; twitter:string|null; reddit:string|null;
  genesisDate:string|null; developerScore:number|null; communityScore:number|null;
  marketCapRank:number|null; identityConfidence:"exact-name"|"symbol-only";
  source:string; updatedAt:number;
};
export type SecurityFinding = {label:string;value:string;level:"risk"|"warning"|"good"|"info"};
export type SecurityReport = {provider:string;chain:string;address:string;score:number|null;verdict:string;findings:SecurityFinding[];updatedAt:number};
const directNewsTranslationCache=new Map<string,string>();
export async function translateNewsTitlesDirect(titles:string[],targetLanguage="fa"):Promise<string[]>{
 const normalized=titles.slice(0,5).map(title=>String(title||"").trim().slice(0,420));
 if(!normalized.length)return [];
 if(targetLanguage!=="fa")throw new Error("Only Persian news translation is supported.");
 const cacheKey=(title:string)=>targetLanguage+":"+title;
 const saved:Record<string,string>={};
 try{const parsed=JSON.parse(localStorage.getItem("cra-news-translation-v1")||"{}");if(parsed&&typeof parsed==="object")Object.assign(saved,parsed);}catch{}
 const output=new Array<string>(normalized.length),missing:string[]=[],indices=new Map<string,number[]>();
 normalized.forEach((title,index)=>{
  if(/[\u0600-\u06FF]/.test(title)){output[index]=title;return;}
  const cached=directNewsTranslationCache.get(cacheKey(title))||saved[cacheKey(title)];
  if(cached){output[index]=cached;directNewsTranslationCache.set(cacheKey(title),cached);return;}
  const slots=indices.get(title)||[];slots.push(index);indices.set(title,slots);
  if(slots.length===1)missing.push(title);
 });
 if(missing.length){
  const response=await fetchWorkerFallback("/api/news/translate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({titles:missing})},20000);
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||!Array.isArray(payload?.translations)||payload.translations.length!==missing.length)throw new Error(String(payload?.error||"First-party translation service unavailable"));
  missing.forEach((title,index)=>{
   const translated=String(payload.translations[index]||"").trim();
   if(!translated||translated.toLowerCase()===title.toLowerCase()||translated.length>4000)throw new Error("Translation provider returned an invalid result");
   directNewsTranslationCache.set(cacheKey(title),translated);saved[cacheKey(title)]=translated;
   for(const slot of indices.get(title)||[])output[slot]=translated;
  });
  try{const keys=Object.keys(saved);for(const old of keys.slice(0,Math.max(0,keys.length-120)))delete saved[old];localStorage.setItem("cra-news-translation-v1",JSON.stringify(saved));}catch{}
 }
 return output;
}
export type NewsItem = {title:string;url:string;source:string;publishedAt:string;sentiment:"positive"|"negative"|"neutral";score:number};
export type NewsDigest = {symbol:string;items:NewsItem[];score:number;label:string;updatedAt:number;source:string};

const timeoutFetch=async(url:string,timeout=14000)=>{
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeout);
 try{const response=await fetchMarket(url,{signal:controller.signal,cache:"no-store",headers:{accept:"application/json"}});
 if(!response.ok)throw new Error("HTTP "+response.status);return await response.json();
 }finally{clearTimeout(timer);}
};
const timeoutWorkerFetch=async(url:string,timeout=14000,init:RequestInit={})=>{
 const parsed=new URL(url);if(parsed.origin!=="https://crypto-radar-alerts.love-elshan.workers.dev")throw new Error("Unexpected Worker service origin");
 const response=await fetchWorkerFallback(parsed.pathname+parsed.search,init,timeout);return response.json();
};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
export async function fetchProjectResearch(symbol:string,name:string):Promise<ProjectResearch|null>{
 const q=(name||symbol).trim();if(!q)return null;
 const search=await timeoutFetch("https://api.coingecko.com/api/v3/search?query="+encodeURIComponent(q));
 const coins=(search.coins||[]) as Array<{id:string;symbol:string;name:string;market_cap_rank?:number}>;
 const candidates=coins.filter(c=>c.symbol.toLowerCase()===symbol.toLowerCase());
 if(!candidates.length)return null;
 const exact=candidates.find(c=>norm(c.name)===norm(name));
 const selected=exact||[...candidates].sort((a,b)=>(a.market_cap_rank||999999)-(b.market_cap_rank||999999))[0];
 const d=await timeoutFetch("https://api.coingecko.com/api/v3/coins/"+encodeURIComponent(selected.id)+"?localization=false&tickers=false&market_data=false&community_data=true&developer_data=true&sparkline=false");
 const clean=(v:any)=>typeof v==="string"&&v.trim()?v.trim():null;
 const description=String(d.description?.en||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,1100);
 return {id:d.id,name:d.name,symbol:String(d.symbol||symbol).toUpperCase(),description,categories:Array.isArray(d.categories)?d.categories.slice(0,8):[],
 website:clean(d.links?.homepage?.find(Boolean)),github:clean(d.links?.repos_url?.github?.[0]),
 twitter:clean(d.links?.twitter_screen_name)?"https://x.com/"+d.links.twitter_screen_name:null,
 reddit:clean(d.links?.subreddit_url),genesisDate:clean(d.genesis_date),
 developerScore:d.developer_score!=null&&Number.isFinite(Number(d.developer_score))?Number(d.developer_score):null,
 communityScore:d.community_score!=null&&Number.isFinite(Number(d.community_score))?Number(d.community_score):null,
 marketCapRank:d.market_cap_rank!=null&&Number.isFinite(Number(d.market_cap_rank))?Number(d.market_cap_rank):null,
 identityConfidence:exact?"exact-name":"symbol-only",source:"CoinGecko public API",updatedAt:Date.now()};
}
const CHAIN_IDS:Record<string,string>={ethereum:"1",eth:"1",bsc:"56","56":"56",base:"8453",arbitrum:"42161","arbitrum-one":"42161",optimism:"10",polygon:"137","polygon-pos":"137",avalanche:"43114",avax:"43114",fantom:"250",linea:"59144",mantle:"5000",cronos:"25"};
export async function fetchTokenSecurity(chain:string,address:string):Promise<SecurityReport|null>{
 if(!address)return null;
 if(["solana","sol"].includes(chain.toLowerCase())){
  const j=await timeoutFetch("https://api.rugcheck.xyz/v1/tokens/"+encodeURIComponent(address)+"/report");
  const risks=Array.isArray(j.risks)?j.risks:[];
  const findings:SecurityFinding[]=[];
  for(const r of risks.slice(0,12)){const level=String(r.level||"").toLowerCase();findings.push({label:String(r.name||r.description||"Risk flag"),value:String(r.value||r.description||"Flagged"),level:level==="danger"||level==="critical"?"risk":level==="warn"||level==="warning"?"warning":"info"});}
  if(j.mintAuthority)findings.push({label:"اختیار ایجاد توکن",value:String(j.mintAuthority),level:"warning"});
  if(j.freezeAuthority)findings.push({label:"اختیار مسدودسازی توکن",value:String(j.freezeAuthority),level:"warning"});
  if(j.rugged)findings.unshift({label:"وضعیت کلاهبرداری",value:"پرچم کلاهبرداری گزارش شده",level:"risk"});
  const holders=Array.isArray(j.topHolders)?j.topHolders:[];
  if(holders.length){const top10=holders.slice(0,10).reduce((sum:number,h:{pct?:number|string})=>sum+Number(h.pct||0),0);if(Number.isFinite(top10))findings.push({label:"تمرکز مالکیت ۱۰ دارنده برتر",value:top10.toFixed(1)+"%",level:top10>=50?"risk":top10>=30?"warning":"info"});}
  if(Number.isFinite(Number(j.totalMarketLiquidity)))findings.push({label:"نقدینگی گزارش‌شده بازار",value:"$"+Number(j.totalMarketLiquidity).toLocaleString("en-US",{maximumFractionDigits:0}),level:"info"});

  return {provider:"RugCheck",chain,address,score:Number.isFinite(Number(j.score))?Number(j.score):null,verdict:j.rugged?"پرریسک":findings.some(x=>x.level==="risk")?"ریسک‌های شناسایی‌شده":findings.length?"نیازمند بررسی":"پرچم مهمی گزارش نشد",findings,updatedAt:Date.now()};
 }
 const id=CHAIN_IDS[chain.toLowerCase()];if(!id)return null;
 const j=await timeoutFetch("https://api.gopluslabs.io/api/v1/token_security/"+id+"?contract_addresses="+encodeURIComponent(address.toLowerCase()));
 if(String(j.code)!=="1")throw new Error(j.message||"سرویس بررسی امنیت قرارداد در دسترس نیست");
 const token=j.result?.[address.toLowerCase()]||Object.values(j.result||{})[0] as any;if(!token)return null;
 const flags:[string,string][]=[["is_honeypot","احتمال تله فروش"],["is_mintable","امکان ایجاد توکن جدید"],["is_blacklisted","قابلیت قرار دادن در فهرست سیاه"],["transfer_pausable","امکان توقف انتقال"],["slippage_modifiable","قابلیت تغییر کارمزد یا لغزش قیمت"],["can_take_back_ownership","امکان بازپس‌گیری مالکیت"],["selfdestruct","قابلیت تخریب قرارداد"]];
 const findings:SecurityFinding[]=flags.filter(([k])=>token[k]==="1").map(([k,label])=>({label,value:"مورد پرریسک شناسایی شد",level:"risk"}));
 if(token.is_open_source==="1")findings.push({label:"کد منبع تأییدشده",value:"بله",level:"good"});
 if(token.is_proxy==="1")findings.push({label:"قرارداد واسط",value:"بله؛ قابلیت ارتقا نیازمند بررسی است",level:"warning"});
 if(token.owner_address&&token.owner_address!=="0x0000000000000000000000000000000000000000")findings.push({label:"نشانی مالک",value:String(token.owner_address).slice(0,18)+"…",level:"info"});
 for(const [k,label] of [["buy_tax","کارمزد خرید"],["sell_tax","کارمزد فروش"]])if(token[k]!==undefined)findings.push({label,value:String((Number(token[k])*100).toFixed(2))+"%",level:Number(token[k])>.05?"risk":"info"});
 return {provider:"GoPlus",chain,address,score:null,verdict:findings.some(x=>x.level==="risk")?"ریسک‌های قراردادی شناسایی شد":"بررسی خودکار تکمیل شد",findings,updatedAt:Date.now()};
}
function buildNewsDigest(symbol:string,j:any):NewsDigest{
 const items=(j?.items||[]) as NewsItem[];
 const relevant=items.slice().sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,12);
 const score=relevant.length?relevant.reduce((a,x)=>a+x.score,0)/relevant.length:0;
 return {symbol,items:relevant,score,label:score>=.2?"غلبه خبر مثبت":score<=-.2?"غلبه خبر منفی":"احساس خبری خنثی/ترکیبی",updatedAt:Number(j?.updatedAt)||Date.now(),source:String(j?.source||"CoinDesk + Cointelegraph + Decrypt + The Block + Blockworks + CryptoSlate + Bitcoin Magazine + CoinJournal")};
}
const NEWS_FEEDS=[
 {source:"CoinDesk",url:"https://www.coindesk.com/arc/outboundfeeds/rss/"},
 {source:"Cointelegraph",url:"https://cointelegraph.com/rss"},
 {source:"Decrypt",url:"https://decrypt.co/feed"},
 {source:"The Block",url:"https://www.theblock.co/rss.xml"},
 {source:"Blockworks",url:"https://blockworks.co/feed"},
 {source:"CryptoSlate",url:"https://cryptoslate.com/feed/"},
 {source:"Bitcoin Magazine",url:"https://bitcoinmagazine.com/feed"},
 {source:"CoinJournal",url:"https://coinjournal.net/news/feed"}
];
let directNewsCache:{at:number;items:Array<{title:string;description:string;url:string;publishedAt:string;source:string}>}|null=null;
let directNewsFailureUntil=0;
let directNewsPending:Promise<Array<{title:string;description:string;url:string;publishedAt:string;source:string}>>|null=null;
function decodeNewsXml(value:string){
 const cdata:string[]=[];
 const protectedValue=value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,(_,content)=>{const index=cdata.push(content)-1;return "\u0000CDATA"+index+"\u0000";});
 const decoded=protectedValue.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp|ndash|mdash|rsquo|lsquo|rdquo|ldquo|hellip|copy|reg);/gi,(_,entity)=>{
  const key=String(entity).toLowerCase();
  if(key==="amp")return "&";if(key==="lt")return "<";if(key==="gt")return ">";if(key==="quot")return '"';if(key==="apos")return "'";
  if(key==="nbsp")return " ";if(key==="ndash")return "–";if(key==="mdash")return "—";if(key==="rsquo")return "’";if(key==="lsquo")return "‘";if(key==="rdquo")return "”";if(key==="ldquo")return "“";if(key==="hellip")return "…";if(key==="copy")return "©";if(key==="reg")return "®";
  const code=key.slice(1),number=key[1]==="x"?parseInt(code.slice(1),16):parseInt(code,10);try{return String.fromCodePoint(number);}catch{return "";}
 });
 return decoded.replace(/\u0000CDATA(\d+)\u0000/g,(_,index)=>cdata[Number(index)]||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
}
function newsXmlField(block:string,key:string){const match=block.match(new RegExp("<"+key+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+key+">","i"));return match?decodeNewsXml(match[1]):"";}
async function loadDirectNewsFeeds(){
 if(directNewsCache&&Date.now()-directNewsCache.at<60_000)return directNewsCache.items;
 if(Date.now()<directNewsFailureUntil)throw new Error("Direct RSS providers are in a short retry backoff");
 if(directNewsPending)return directNewsPending;
 directNewsPending=Promise.allSettled(NEWS_FEEDS.map(async feed=>{
  const xml=await fetchPublicTextDirect(feed.url,{cache:"no-store",headers:{accept:"application/rss+xml, application/xml, text/xml"},signal:AbortSignal.timeout(7000)});
  const blocks=xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)||[];
  return blocks.flatMap(block=>{const title=newsXmlField(block,"title"),description=newsXmlField(block,"description"),url=newsXmlField(block,"link"),publishedAt=newsXmlField(block,"pubDate");try{const parsed=new URL(url);if(parsed.protocol!=="https:"||!title)return [];return [{title,description,url:parsed.toString(),publishedAt,source:feed.source}];}catch{return [];}});
 })).then(results=>{
  const successfulFeeds=results.filter(result=>result.status==="fulfilled").length,items=results.flatMap(result=>result.status==="fulfilled"?result.value:[]);
  if(!successfulFeeds){directNewsFailureUntil=Date.now()+15_000;throw new Error("All handset RSS feeds failed");}
  directNewsFailureUntil=0;
  directNewsCache={at:Date.now(),items:[...new Map(items.map(item=>[item.url,item])).values()].sort((a,b)=>Date.parse(b.publishedAt||"")-Date.parse(a.publishedAt||"")).slice(0,800)};
  return directNewsCache.items;
 }).finally(()=>{directNewsPending=null;});
 return directNewsPending;
}
const NEWS_ALIASES:Record<string,string[]>={BTC:["bitcoin"],ETH:["ethereum"],SOL:["solana"],BNB:["binance coin"],XRP:["ripple"],ADA:["cardano"],DOGE:["dogecoin"],SUI:["sui"],ONDO:["ondo"],LINK:["chainlink"],AVAX:["avalanche"],DOT:["polkadot"],LTC:["litecoin"],TRX:["tron"],TON:["toncoin"],HYPE:["hyperliquid"],ARB:["arbitrum"],OP:["optimism"],APT:["aptos"],SEI:["sei"],SHIB:["shiba inu"],PEPE:["pepe"]};
const NEWS_POSITIVE=["surge","rally","gains","gain","approval","inflow","adoption","bullish","rise","rises","record high","partnership","launches","breakthrough","growth","upgrade","recovery"];
const NEWS_NEGATIVE=["crash","hack","exploit","lawsuit","ban","outflow","selloff","bearish","falls","fall","drops","drop","liquidation","bankruptcy","fraud","rug","breach","investigation"];
const IMPORTANT_NEWS=["hack","hacked","exploit","exploited","breach","drained","stolen","vulnerability","compromised","rug pull","attack","sec sues","sec charges","sec investigation","lawsuit","charged","indicted","subpoena","ban crypto","regulator","spot etf","etf approved","etf approval","etf rejected","exchange listing","listed on","delisted","bankruptcy","insolvency","mainnet launch","network outage","halt trading","token unlock","large unlock","unlock","unlocks","vesting","vesting cliff","supply unlock","token burn","token buyback","emission schedule","treasury sale","major partnership","strategic partnership","protocol integration","mainnet upgrade","funding round","acquisition","airdrop announced","launch date"];
function digestFromDirectFeeds(symbol:string,name:string,feedItems:Array<{title:string;description:string;url:string;publishedAt:string;source:string}>):NewsDigest{
 const normalized=String(symbol||"").toUpperCase(),terms=[...new Set([normalized,String(name||"").toLowerCase(),...(NEWS_ALIASES[normalized]||[])].map(value=>value.toLowerCase()))].filter(value=>value.length>2),items:NewsItem[]=[];
 for(const item of feedItems){const haystack=(item.title+" "+item.description).toLowerCase();const matches=terms.some(term=>term===normalized.toLowerCase()?haystack.split(/[^a-z0-9]+/).includes(term):haystack.includes(term));if(!matches||!IMPORTANT_NEWS.some(word=>haystack.includes(word)))continue;const p=NEWS_POSITIVE.filter(word=>haystack.includes(word)).length,n=NEWS_NEGATIVE.filter(word=>haystack.includes(word)).length,score=Math.max(-1,Math.min(1,(p-n)/Math.max(2,p+n)));items.push({title:item.title,url:item.url,source:item.source,publishedAt:item.publishedAt,sentiment:score>.15?"positive":score<-.15?"negative":"neutral",score});}
 const now=Date.now(),relevant=[...new Map(items.map(item=>[item.url,item])).values()].filter(item=>{const date=Date.parse(item.publishedAt||"");return Number.isFinite(date)&&date>=now-86400000&&date<=now+14*86400000;}).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,12),score=relevant.length?relevant.reduce((sum,item)=>sum+item.score,0)/relevant.length:0;
 return {symbol,items:relevant,score,label:score>=.2?"غلبه خبر مثبت":score<=-.2?"غلبه خبر منفی":"احساس خبری خنثی/ترکیبی",updatedAt:now,source:"Handset direct RSS · CoinDesk, Cointelegraph, Decrypt, The Block, Blockworks, CryptoSlate, Bitcoin Magazine, CoinJournal"};
}
export async function fetchNewsDigest(symbol:string,name:string):Promise<NewsDigest>{
 try{return digestFromDirectFeeds(symbol,name,await loadDirectNewsFeeds());}
 catch{return buildNewsDigest(symbol,[]);}
}
export async function fetchNewsDigestBatch(assets:Array<{symbol:string;name:string}>):Promise<NewsDigest[]>{
 const normalized=assets.slice(0,70).map(asset=>({symbol:String(asset.symbol||""),name:String(asset.name||"")}));if(!normalized.length)return [];
 try{const feeds=await loadDirectNewsFeeds();return normalized.map(asset=>digestFromDirectFeeds(asset.symbol,asset.name,feeds));}
 catch{return normalized.map(asset=>buildNewsDigest(asset.symbol,[]));}
}

export type UnlockEvent = {date:string;tokenAmount:number;usdValue:number;pctCirc?:number;allocations:string[];precision:string|null};
export type UnlockDigest = {available:boolean;tokenFound?:boolean;sources?:string[];configuredSources?:string[];token?:{id:string;name:string;symbol:string;websiteUrl?:string;listedMethod?:string;lastUpdatedDate?:string};events:UnlockEvent[];reason?:string;source?:string;updatedAt?:number;sourceUpdatedAt?:string|null;refreshCadence?:"hourly"|"2-3h"|"12h"|"daily"};
export async function fetchTokenUnlocks(symbol:string,name:string):Promise<UnlockDigest>{
 const normalized=String(symbol||"").toUpperCase().replace(/[^A-Z0-9]/g,"");if(!/^[A-Z0-9]{1,30}$/.test(normalized))throw new Error("نماد توکن برای بررسی آزادسازی معتبر نیست.");
 const wantedName=norm(name||""),providers:Array<{provider:string;events:UnlockEvent[];token?:UnlockDigest["token"]}>=[];
 const now=Date.now(),limit=now+180*86400000,path=(await getNetworkMode())==="vpn"?"vpn":"direct",priority=["TokenUnlocks.org","PatternPlus"] as const,ordered=rankProviders("unlocks",path,priority),configuredSources:string[]=[];
 let publicRows:any[]=[],tokenRows:any[]=[];
 for(const provider of ordered){
  const started=Date.now();
  try{
   if(provider==="TokenUnlocks.org"){
    const [eventPayload,tokenPayload]=await Promise.all([
     fetchMarketDirect("https://tokenunlocks.org/api/unlocks.json",{cache:"no-store",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("TokenUnlocks events HTTP "+r.status);return r.json();}),
     fetchMarketDirect("https://tokenunlocks.org/api/tokens.json",{cache:"no-store",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("TokenUnlocks tokens HTTP "+r.status);return r.json();})
    ]);
    if(!Array.isArray(eventPayload?.events))throw Error("TokenUnlocks event schema invalid");
    publicRows=eventPayload.events;
    tokenRows=Array.isArray(tokenPayload?.tokens)?tokenPayload.tokens:Array.isArray(tokenPayload?.data)?tokenPayload.data:Array.isArray(tokenPayload)?tokenPayload:[];
    configuredSources.push(provider);
    const completeness=Math.min(1,(publicRows.length?0.65:0)+(tokenRows.length?0.35:0)),freshness=.7;
    recordProviderSuccess("unlocks",path,provider,Date.now()-started,{quality:.65*completeness+.35*freshness,freshness,completeness});
    const matches=tokenRows.filter((item:any)=>String(item.symbol||"").toUpperCase()===normalized),token=matches.find((item:any)=>wantedName&&norm(String(item.name||""))===wantedName)||(matches.length===1?matches[0]:null),symbolRows=publicRows.filter((item:any)=>String(item.symbol||"").toUpperCase()===normalized),idRows=token?.id?symbolRows.filter((item:any)=>!item.id||String(item.id)===String(token.id)):[],nameRows=token?.name?symbolRows.filter((item:any)=>norm(String(item.name||""))===norm(String(token.name||""))):[],selected=idRows.length?idRows:nameRows.length?nameRows:matches.length===1?symbolRows:[];
    const events=selected.map((item:any)=>({date:String(item.date||""),tokenAmount:Number(item.amount||0),usdValue:Number(item.usd||0),pctCirc:Number(item.pctCirc||0),allocations:item.streams?[String(item.streams)+" vesting streams"]:[],precision:"TokenUnlocks.org"})).filter((item:UnlockEvent)=>item.date&&Number.isFinite(Date.parse(item.date))&&Date.parse(item.date)>=now&&Date.parse(item.date)<=limit);
    if(token||selected.length)providers.push({provider,events,token:token?{id:String(token.id||token.slug||""),name:String(token.name||name),symbol:String(token.symbol||normalized),lastUpdatedDate:token.lastUpdatedDate?String(token.lastUpdatedDate):undefined}:selected[0]?{id:String(selected[0].id||""),name:String(selected[0].name||name),symbol:normalized}:undefined});
   }else{
    const payload=await fetchMarketDirect("https://pattern.plus/api/v1/unlocks.json",{cache:"no-store",signal:AbortSignal.timeout(7000)}).then(async r=>{if(!r.ok)throw Error("PatternPlus HTTP "+r.status);return r.json();});
    const rows=Array.isArray(payload?.data)?payload.data:[];if(!Array.isArray(payload?.data))throw Error("PatternPlus unlock schema invalid");
    configuredSources.push(provider);
    const symbolMatches=rows.filter((item:any)=>String(item.symbol||"").toUpperCase()===normalized),exact=symbolMatches.filter((item:any)=>!name||norm(String(item.name||""))===wantedName),selected=exact.length?exact:symbolMatches.length===1?symbolMatches:[];
    const events=selected.map((item:any)=>({date:String(item.date||""),tokenAmount:Number(item.amount||0),usdValue:Number(item.value_usd||0),pctCirc:Number(item.pct_circulating||0)/100,allocations:[...(Array.isArray(item.categories)?item.categories:[]),...(Array.isArray(item.basis)?item.basis:[])].map(String).slice(0,8),precision:"PatternPlus"})).filter((item:UnlockEvent)=>item.date&&Number.isFinite(Date.parse(item.date))&&Date.parse(item.date)>=now&&Date.parse(item.date)<=limit);
    const completeness=Math.min(1,rows.length/100),freshness=.7;
    recordProviderSuccess("unlocks",path,provider,Date.now()-started,{quality:.65*completeness+.35*freshness,freshness,completeness});
    if(selected.length)providers.push({provider,events,token:{id:String(selected[0].token||""),name:String(selected[0].name||name),symbol:normalized}});
   }
  }catch{recordProviderFailure("unlocks",path,provider);}
 }
 if(!configuredSources.length)return {available:false,tokenFound:false,events:[],reason:"منابع عمومی مستقیم آزادسازی توکن در دسترس نیستند.",source:"",sources:[],configuredSources:[],updatedAt:Date.now()};
 const merged=new Map<string,UnlockEvent>();
 for(const provider of providers)for(const event of provider.events){const timestamp=Date.parse(event.date);if(!Number.isFinite(timestamp)||timestamp<now||timestamp>limit)continue;const key=new Date(timestamp).toISOString().slice(0,16),old=merged.get(key);if(!old||Number(event.usdValue||0)>Number(old.usdValue||0))merged.set(key,{...event,date:new Date(timestamp).toISOString(),allocations:[...new Set([...(old?.allocations||[]),...(event.allocations||[])])].slice(0,8)});}
 const events=[...merged.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)),sources=providers.map(item=>item.provider);
 return {available:true,tokenFound:providers.length>0,token:providers[0]?.token,events,source:sources.join(" + ")||configuredSources.join(" + "),sources,configuredSources,updatedAt:Date.now(),sourceUpdatedAt:providers[0]?.token?.lastUpdatedDate??null,refreshCadence:sources.includes("TokenUnlocks.org")?"daily":undefined,reason:providers.length?(events.length?undefined:"No confirmed event in the next 180 days from direct public providers"):"Direct public unlock feeds responded but no unambiguous token match was found"};
}


const boundedMeta=(value:unknown,fallback:string,max:number)=>typeof value==="string"?value.trim().slice(0,max):fallback;
export type AIAnalysis = {
 bias:"bullish"|"bearish"|"neutral"; confidence:number; summary:string;
 bullishFactors:string[]; bearishFactors:string[]; entryZone:string;
 invalidation:string; targets:string[]; scenarios:string[]; risks:string[];
 timeHorizon:string; disclaimer:string;
 timeframeOutlook?:Array<{timeframe:"15m"|"1h"|"4h"|"1d"|"1w";bias:"bullish"|"bearish"|"neutral";confidence:number;reason:string;historicalWinRate:number|null;historicalSampleCount:number}>;
};
export function buildLocalQuantAnalysis(candles:Candle[],price:number,indicators:unknown,levels:unknown,flow:unknown,change24h:number,timeframe:string):AIAnalysis|null{
 const snapshot=(indicators as IndicatorSnapshot|null)||analyze(candles);if(!snapshot||candles.length<60)return null;
 const last=candles[candles.length-1],px=Number.isFinite(price)&&price>0?price:last.close,side=snapshot.bias==="bearish"?-1:1,calculated=riskLevels(px,snapshot.atr,snapshot.bias),risk=(levels&&typeof levels==="object"?levels:calculated) as {stop?:number;target1?:number;target2?:number};
 const fmt=(v:number)=>Number.isFinite(v)?new Intl.NumberFormat("en-US",{maximumSignificantDigits:7}).format(v):"نامشخص";
 const leading=snapshot.leadingBias==="bullish"?"هشدار پیش‌نگر صعودی":snapshot.leadingBias==="bearish"?"هشدار پیش‌نگر نزولی":"سیگنال پیش‌نگر خنثی";
 const bullish=snapshot.strategies.filter(x=>x.score>.05).sort((a,b)=>b.weight*Math.abs(b.score)-a.weight*Math.abs(a.score)).slice(0,4).map(x=>x.name+" · "+x.rationale);
 const bearish=snapshot.strategies.filter(x=>x.score<-.05).sort((a,b)=>b.weight*Math.abs(b.score)-a.weight*Math.abs(a.score)).slice(0,4).map(x=>x.name+" · "+x.rationale);
 const f=flow&&typeof flow==="object"?flow as Record<string,unknown>:{},net=Number(f.netUsd),buyRatio=Number(f.buyRatio);
 if(Number.isFinite(net)&&net!==0)(net>0?bullish:bearish).push("جریان خالص معاملات "+(net>0?"ورودی":"خروجی")+" · "+fmt(Math.abs(net))+" دلار");
 if(Number.isFinite(buyRatio)&&buyRatio>0)(buyRatio>=.55?bullish:buyRatio<=.45?bearish:[]).push("نسبت خرید به فروش "+(buyRatio*100).toFixed(1)+"٪");
 const entry=snapshot.bias==="bullish"?"ورود فقط در پولبک و تثبیت بالای EMA20 حدود "+fmt(snapshot.ema20):snapshot.bias==="bearish"?"ورود فروش فقط پس از پولبک ناموفق و تثبیت زیر EMA20 حدود "+fmt(snapshot.ema20):"ورود معتبر ندارد؛ تا شکست ساختار و هم‌جهتی مومنتوم صبر کن.";
 const invalidation=snapshot.bias==="bullish"?"ابطال در بسته‌شدن زیر "+fmt(Number(risk.stop)||px-1.5*snapshot.atr):snapshot.bias==="bearish"?"ابطال در بسته‌شدن بالای "+fmt(Number(risk.stop)||px+1.5*snapshot.atr):"تا مشخص‌شدن جهت غالب، سطح ابطال معاملاتی تعریف نمی‌شود.";
 const targets=snapshot.bias==="neutral"?["هدف معاملاتی معتبر هنوز شکل نگرفته است."]:["هدف اول: "+fmt(Number(risk.target1)||px+side*2*snapshot.atr),"هدف دوم: "+fmt(Number(risk.target2)||px+side*3*snapshot.atr)];
 const leadConflict=snapshot.leadingBias!=="neutral"&&snapshot.bias!=="neutral"&&snapshot.leadingBias!==snapshot.bias;
 const summary="حکم روند فعلی: "+(snapshot.bias==="bullish"?"صعودی":snapshot.bias==="bearish"?"نزولی":"خنثی")+"؛ "+leading+" با امتیاز "+snapshot.leadingScore.toFixed(2)+" و قدرت شواهد "+snapshot.leadingConfidence+"٪. "+(leadConflict?"تعارض سیگنال پیش‌نگر و روند غالب وجود دارد؛ از ورود عجولانه پرهیز کن.":snapshot.leadingBias!=="neutral"?"شتاب کوتاه‌مدت می‌تواند پیش از تأیید روند هشدار بدهد؛ منتظر تأیید قیمت بمان.":"شتاب پیش‌نگر هنوز جهت قابل اتکایی ندارد.")+" تغییر ۲۴ساعته: "+(change24h>=0?"+":"")+change24h.toFixed(2)+"٪.";
 return {bias:snapshot.bias,confidence:snapshot.confidence,summary,bullishFactors:bullish,bearishFactors:bearish,entryZone:entry,invalidation,targets,scenarios:[leadConflict?"سناریوی اول: واگرایی سیگنال پیش‌نگر و روند؛ سناریوی پایه انتظار تا رفع تعارض.":snapshot.leadingBias==="bullish"?"سناریوی صعودی: عبور از سقف کوتاه‌مدت با حجم تأییدکننده می‌تواند حرکت را ادامه دهد.":snapshot.leadingBias==="bearish"?"سناریوی نزولی: شکست حمایت نزدیک با افزایش فشار فروش می‌تواند افت را تشدید کند.":"سناریوی پایه: نوسان خنثی تا شکل‌گیری شکست معتبر.","سناریوی جایگزین: برگشت قیمت از EMA20 یا سطح ساختاری نزدیک، حکم روند را تضعیف می‌کند."],risks:["این خروجی موتور کمی محلی است و مدل زبانی ابری در تولید آن دخالت ندارد.","داده دفتر سفارش، فاندینگ، Open Interest و اخبار لحظه‌ای ممکن است برای این دارایی موجود نباشد.","کارمزد، لغزش قیمت و ریسک نقدشوندگی می‌تواند نسبت ریسک به بازده را تغییر دهد."],timeHorizon:"افق کوتاه‌مدت · "+timeframe+" · ۱ تا ۳ کندل بعدی",disclaimer:"قدرت شواهد احتمال برد نیست؛ سیگنال پیش‌نگر قطعی نیست و سود تضمین نمی‌شود."};
}
export type AIStatus={configured:boolean;providers:string[]};
let aiStatusCache:{at:number;value:AIStatus}|null=null;
export async function fetchAIStatus():Promise<AIStatus>{
 if(aiStatusCache&&Date.now()-aiStatusCache.at<6*60*60*1000)return aiStatusCache.value;
 const data=await timeoutWorkerFetch("https://crypto-radar-alerts.love-elshan.workers.dev/health",8000),labels:Record<string,string>={gemini:"Google Gemini",groq:"Groq",openrouter:"OpenRouter · Free",workersAI:"Cloudflare Workers AI",grok:"xAI Grok",openAI:"OpenAI"};
 const providers=Object.entries(labels).filter(([key])=>Boolean(data?.aiProviders?.[key])).map(([,label])=>label),value={configured:Boolean(data?.aiConfigured),providers};
 aiStatusCache={at:Date.now(),value};return value;
}
export async function fetchAIAnalysis(payload:Record<string,unknown>,externalSignal?:AbortSignal,deviceAuth?:{deviceId:string;deviceSecret:string}):Promise<{analysis:AIAnalysis;model:string;provider?:string;generatedAt:number;marketData?:{fetchedAt:number;candleTime:number;quoteSource:string;candleSource:string}}>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000),signal=externalSignal?AbortSignal.any([externalSignal,controller.signal]):controller.signal;
 try{
  if(!deviceAuth||!/^[A-Za-z0-9_-]{20,80}$/.test(deviceAuth.deviceId)||!/^[A-Za-z0-9_-]{43}$/.test(deviceAuth.deviceSecret))throw new Error("شناسه امن دستگاه برای تحلیل هوش مصنوعی آماده نیست.");
  const authHeaders={"content-type":"application/json","x-device-id":deviceAuth.deviceId,"x-device-secret":deviceAuth.deviceSecret};
  const enrollment=await fetchWorkerFallback("/api/ai/enroll",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({deviceId:deviceAuth.deviceId,deviceSecret:deviceAuth.deviceSecret}),signal},12000);
  if(!enrollment.ok){const detail=await enrollment.json().catch(()=>({}));throw new Error(String(detail?.error||"ثبت هویت امن دستگاه برای تحلیل ناموفق بود."));}
  const response=await fetchWorkerFallback("/api/ai/analyze",{method:"POST",headers:authHeaders,body:JSON.stringify(payload),signal},120000);
  const data=await response.json().catch(()=>({}));
  const a=data?.analysis;
  const analysis=normalizeAIAnalysis(a),model=boundedMeta(data.model,"AI",100),provider=boundedMeta(data.provider,"",80)||undefined,generated=Number(data.generatedAt),generatedAt=Number.isFinite(generated)&&generated>0?generated:Date.now();
  if(generatedAt>Date.now()+60_000)throw new Error("زمان تولید پاسخ مدل معتبر نیست.");
  const rawMarket=data.marketData&&typeof data.marketData==="object"?data.marketData as Record<string,unknown>:null;
  const marketData=rawMarket?{fetchedAt:Number(rawMarket.fetchedAt)||0,candleTime:Number(rawMarket.candleTime)||0,quoteSource:boundedMeta(rawMarket.quoteSource,"",64),candleSource:boundedMeta(rawMarket.candleSource,"",64)}:undefined;
  return {analysis,model,provider,generatedAt,marketData};
 }finally{clearTimeout(timer);}
}

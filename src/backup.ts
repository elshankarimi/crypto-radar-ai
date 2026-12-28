const SENSITIVE_KEYS=new Set(["cra-fcm-token","cra-cg-key","cra-device-id-v1"]);
const validObject=(value:unknown):value is Record<string,any>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const cleanSymbol=(value:unknown)=>String(value??"").toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/(USDT|USDC|USD)$/,"").slice(0,32);

/** Migrates the original v1 backup schema and later full-settings snapshots without discarding unknown safe cra-* settings. */
export function normalizeBackupPayload(parsed:unknown,defaults:Record<string,unknown>,panelIds:string[],appPages:string[]){
 if(!validObject(parsed)||parsed.format!=="crypto-radar-ai-backup"||![1,2,3].includes(Number(parsed.version))||!validObject(parsed.data))throw Error("ساختار فایل پشتیبان معتبر نیست؛ فایل باید نسخه پشتیبان Crypto Radar AI باشد.");
 const raw=parsed.data as Record<string,unknown>,data:Record<string,unknown>={...defaults};
 for(const [key,value] of Object.entries(raw))if(/^cra-[A-Za-z0-9._-]{1,96}$/.test(key)&&!SENSITIVE_KEYS.has(key))data[key]=value;
 const watchRaw=raw["cra-watch-v2"]??defaults["cra-watch-v2"];
 if(!Array.isArray(watchRaw)||watchRaw.length>100)throw Error("فهرست واچ‌لیست در فایل پشتیبان معتبر نیست.");
 const watch=watchRaw.map((item:any)=>{
  if(typeof item==="string"){const symbol=cleanSymbol(item);return symbol?{id:item.slice(0,160),symbol,name:symbol,kind:"cex"}:null;}
  if(!validObject(item))return null;
  const symbol=cleanSymbol(item.symbol??item.pair??item.id),kind=item.kind==="dex"?"dex":"cex";
  if(!symbol)return null;
  const id=String(item.id||((kind==="dex"?"dex:":"cex:")+symbol)).slice(0,160);
  const name=String(item.name||symbol).slice(0,120);
  return {...item,id,symbol,name,kind};
 }).filter(Boolean);
 if(watchRaw.length&&!watch.length)throw Error("هیچ دارایی معتبر در واچ‌لیست فایل پشتیبان پیدا نشد.");
 data["cra-watch-v2"]=watch;
 const rulesRaw=raw["cra-alert-rules"]??defaults["cra-alert-rules"];
 if(!Array.isArray(rulesRaw)||rulesRaw.length>500)throw Error("فهرست هشدارهای فایل پشتیبان معتبر نیست.");
 data["cra-alert-rules"]=rulesRaw.filter(validObject).map((rule:any)=>({...rule,enabled:typeof rule.enabled==="boolean"?rule.enabled:true})).filter((rule:any)=>typeof rule.id==="string"&&typeof rule.symbol==="string"&&["price","change"].includes(rule.kind)&&["above","below"].includes(rule.direction)&&typeof rule.value==="number"&&Number.isFinite(rule.value)).map((rule:any)=>({...rule,assetId:String(rule.assetId||rule.id)}));
 const orderRaw=raw["cra-panel-order"]??defaults["cra-panel-order"];
 if(!Array.isArray(orderRaw))throw Error("ترتیب پنل‌ها در فایل پشتیبان معتبر نیست.");
 const order=orderRaw.filter((id:any)=>typeof id==="string"&&panelIds.includes(id));
 data["cra-panel-order"]=[...new Set(order),...panelIds.filter(id=>!order.includes(id))];
 const pagesRaw=raw["cra-panel-pages"];
 if(validObject(pagesRaw)){const pages:Record<string,string>={};for(const [id,page] of Object.entries(pagesRaw))if(panelIds.includes(id)&&typeof page==="string"&&appPages.includes(page))pages[id]=page;data["cra-panel-pages"]=pages;}
 const journal=raw["cra-signal-journal-v1"]??defaults["cra-signal-journal-v1"];
 data["cra-signal-journal-v1"]=Array.isArray(journal)?journal.filter(validObject).slice(0,5000):[];
 for(const key of ["cra-watch-sort","cra-overview-sort"])if(!["manual","gainers","losers"].includes(String(data[key])))data[key]="manual";
 data["cra-news-alerts"]=String(data["cra-news-alerts"]!==false&&data["cra-news-alerts"]!=="false");
 if(!Array.isArray(data["cra-summary-assets"]))data["cra-summary-assets"]=[];
 if(!Array.isArray(data["cra-summary-timeframes"]))data["cra-summary-timeframes"]=["1h","4h"];
 if(!["candles","line"].includes(String(data["cra-chart-type"])))data["cra-chart-type"]="candles";
 if(typeof data["cra-interval"]!=="string")data["cra-interval"]="1h";
 if(typeof data["cra-selected-token"]!=="string")data["cra-selected-token"]=(watch[0] as any)?.id||"";
 return data;
}

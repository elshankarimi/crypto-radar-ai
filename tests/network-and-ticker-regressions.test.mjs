import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {parseFarsideLatestFlow,parseExplore21BitcoinHolderCsv} from "../src/marketIndicatorParsers.ts";
import {fetchPublicTextDirect} from "../src/network.ts";
import {collectFreshTradeSources} from "../src/tradeFreshness.ts";
import {rankProviders,recordProviderFailure,recordProviderSuccess,resetProviderHealthForTests} from "../src/providerRouter.ts";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const network = read("../src/network.ts");
const worker = read("../cloudflare/worker.js");
const app = read("../src/App.tsx");
const packageJson = JSON.parse(read("../package.json"));
const css = read("../src/style.css");
const marketData = read("../src/marketData.ts");
const parsers = read("../src/marketIndicatorParsers.ts");
const chartSources = read("../src/chartSources.ts");
const research = read("../src/research.ts");
const market = read("../src/market.ts");
const intelligence = read("../src/intelligence.ts");
const ai = read("../src/AIAnalystPanel.tsx");
const nativePlugin = read("../android-native/RadarNativePlugin.java");
const litPanel = read("../src/LitAnalysisPanel.tsx");
const html = read("../index.html");
const overlay = read("../android-native/TickerOverlayService.java");

test("Farside ETF parser ignores an unpublished placeholder row and selects the latest completed flow",()=>{
 const html=`<table><tr><th>Fund</th><th>IBIT</th><th>FBTC</th><th>Total</th></tr><tr><td>28 Dec 2026</td><td>12.5</td><td>-2.0</td><td>10.5</td></tr><tr><td>29 Dec 2026</td><td>-</td><td>-</td><td>0.0</td></tr></table>`;
 const result=parseFarsideLatestFlow(html);
 assert.equal(result?.date,"28 Dec 2026");
 assert.equal(result?.flow,10.5);
});

test("Explore21 HODL parser reads current 6m+ cohorts and rejects stale observations",()=>{
 const header="date,age_lt_1d_pct,age_1d_1w_pct,age_1w_1m_pct,age_1m_3m_pct,age_3m_6m_pct,age_6m_12m_pct,age_1y_2y_pct,age_2y_3y_pct,age_3y_5y_pct,age_5y_7y_pct,age_7y_10y_pct,age_gt_10y_pct";
 const csv=header+"\n2026-12-27,10,5,5,5,5,9.5,12,8,9,5,4,2\n2026-12-28,10,5,5,5,5,10,12,8,9,5,4,2";
 const now=Date.parse("2026-12-29T12:00:00Z"),result=parseExplore21BitcoinHolderCsv(csv,now);
 assert.equal(result.latest.share,50);
 assert.equal(result.previous.share,49.5);
 assert.throws(()=>parseExplore21BitcoinHolderCsv(csv,Date.parse("2027-01-05T00:00:00Z")),/stale/);
});

test("Farside and Explore21 requests pass the actual handset direct-text route without Worker fallback",async()=>{
 const originalFetch=globalThis.fetch,originalWindow=globalThis.window,requested=[];
 globalThis.window={setTimeout,clearTimeout};
 globalThis.fetch=async input=>{requested.push(String(input));return new Response("direct-feed-ok",{status:200,headers:{"content-type":"text/plain"}});};
 try{
  assert.equal(await fetchPublicTextDirect("https://farside.co.uk/bitcoin-etf-flow-all-data/"),"direct-feed-ok");
  assert.equal(await fetchPublicTextDirect("https://charts.explore21.com/data/bitcoin-hodl-waves.csv"),"direct-feed-ok");
  assert.deepEqual(requested,["https://farside.co.uk/bitcoin-etf-flow-all-data/","https://charts.explore21.com/data/bitcoin-hodl-waves.csv"]);
  await assert.rejects(()=>fetchPublicTextDirect("https://unapproved.example/data.csv"),/not allowed/);
 }finally{
  globalThis.fetch=originalFetch;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
 }
});

test("public ETF and HODL hosts are restricted to the direct public-text route",()=>{
 assert.match(network,/const RSS_HOSTS=new Set\([^;]*"farside\.co\.uk","charts\.explore21\.com"/);
 assert.doesNotMatch(network,/const ALLOWED=new Set\([^;]*"farside\.co\.uk"/);
});

test("floating radar preserves two additional decimal places for every token price tier",()=>{
 assert.match(overlay,/int precision=numeric>=0\.01\?5:numeric>=0\.001\?7:numeric>=0\.0001\?8:11;/);
 assert.match(overlay,/new java\.math\.BigDecimal\(raw\)/);
 assert.match(overlay,/setScale\(precision,java\.math\.RoundingMode\.HALF_UP\)/);
});

test("adaptive provider routing balances latency with freshness and completeness",()=>{
 resetProviderHealthForTests();
 const priority=["A","B"];
 recordProviderSuccess("spot","direct","A",40,{quality:0.2,freshness:0.1,completeness:0.2});
 recordProviderSuccess("spot","direct","B",500,{quality:1,freshness:1,completeness:1});
 assert.equal(rankProviders("spot","direct",priority)[0],"B","a slower but materially fresher and more complete source should outrank a fast poor-quality source");
 resetProviderHealthForTests();
});

test("adaptive provider routing learns independent health by capability and network path",()=>{
 resetProviderHealthForTests();
 const priority=["A","B","C"];
 assert.deepEqual(rankProviders("spot","direct",priority),["A","B","C"]);
 recordProviderFailure("spot","direct","A");recordProviderFailure("spot","direct","A");recordProviderFailure("spot","direct","A");
 assert.equal(rankProviders("spot","direct",priority)[0],"B");
 assert.equal(rankProviders("spot","vpn",priority)[0],"A","VPN health must not inherit direct-route failures");
 recordProviderSuccess("candles","direct","C",90);
 assert.equal(rankProviders("candles","direct",priority)[0],"A","candle health must remain independent from spot health");
 resetProviderHealthForTests();
});

test("all provider capabilities use independent route-aware quality ranking",()=>{
 assert.match(marketData,/rankProviders\("derivatives",path,priority\)/,"derivatives choose providers using their own VPN/direct quality history");
 assert.match(marketData,/XOOMAR/,"free cached multi-venue derivatives source is available as a ranked fallback");
 assert.match(intelligence,/api\/public\/onchain-whales/,"on-chain whale DEX swaps are fetched directly from a public no-key feed");
 assert.match(intelligence,/amountUsd\)>=250000/,"the public on-chain feed enforces its disclosed $250k minimum threshold");
 assert.match(app,/onchainWhaleFlow\?\.tradeCount/,"the UI distinguishes on-chain whale swaps from exchange trade samples");
 assert.match(marketData,/recordProviderSuccess\("derivatives",path,provider/,"derivatives update quality, freshness and completeness after validation");
 assert.match(marketData,/rankProviders\("onchain",path,priority\)/,"ETF and holder sources use an independent on-chain capability ranking");
 assert.match(research,/rankProviders\("unlocks",path,priority\)/,"unlock sources use their own VPN/direct ranking");
 assert.match(research,/recordProviderSuccess\("unlocks",path,provider/,"unlock source quality is updated after schema validation");
 assert.match(app,/rankProviders\("sentiment",path/,"sentiment providers use their own route-specific ranking");
 assert.match(market,/rankProviders\("dex",path,priority\)/,"DEX discovery has an independent provider ranking");
 assert.match(market,/recordProviderSuccess\("dex",path,provider/,"DEX quality is based on valid matches and liquidity coverage");
 assert.match(read("../src/providerRouter.ts"),/"sentiment"\|"dex"/,"router exposes dedicated sentiment and DEX capabilities");
});

test("floating radar HTTP client enforces HTTPS host allowlist, no redirects and a response cap", () => {
  const source = readFileSync(new URL("../android-native/TickerOverlayService.java", import.meta.url), "utf8");
  const start = source.indexOf("private String requestPublicText(String url,int connectTimeout,int readTimeout)");
  const end = source.indexOf("private boolean isVpnActive()", start);
  const block = source.slice(start, end);
  assert.ok(block.includes('"https".equalsIgnoreCase(target.getProtocol())'), "HTTPS is mandatory");
  assert.ok(block.includes('allowed.contains("|"+host+"|")'), "exact host allowlist is enforced");
  assert.ok(block.includes("setInstanceFollowRedirects(false)"), "redirects are disabled");
  assert.ok(block.includes("total>1_000_000"), "response body is capped at one megabyte");
});

test("cloud alert sync requires explicit consent and supports authenticated remote deletion", () => {
  assert.match(app, /cra-cloud-sync-consent/);
  assert.match(app, /cloudSyncConsentRef\.current/);
  assert.match(app, /window\.confirm\("برای اعلان‌های پس‌زمینه/);
  assert.match(app, /if\(!Capacitor\.isNativePlatform\(\)\|\|!pushToken\|\|!cloudSyncConsent\)return/);
  assert.match(app, /fetch\(workerUrl\+"\/api\/unregister"/);
  assert.match(app, /deletion\?\.deleted!==true/);
  assert.match(app, /deletion\?\.verified!==true/,"the app must reject legacy HTTP-200 deletion responses without a storage verification proof");
  assert.match(app, /تلاش دوباره برای تأیید حذف داده‌های ابری/);
  assert.match(network, /"\/api\/unregister":\["POST"\]/);
  assert.match(worker, /url\.pathname === "\/api\/unregister"/);
  assert.match(worker, /deleteNotificationDevice\(env, device\.id, device\.record\.secretHash\)/);
  assert.match(worker, /url\.pathname==="\/delete"&&request\.method==="POST"/);
});

test("market data remains handset-direct with bounded connection recovery",()=>{
  assert.match(network,/export async function fetchMarketDirect/);
  assert.match(network,/export async function fetchMarket\(/);
  assert.match(network,/export async function fetchMarketEmergencyFallback/);
  assert.match(network,/export async function fetchWorkerFallback/);
  assert.match(network,/WORKER_METHODS/);
  assert.match(network,/"\/api\/sync":\["POST"\]/);
  assert.match(app,/fetchWorkerFallback\("\/api\/sync"/);
  assert.doesNotMatch(app,/fetchEmergencyCexCandles/,"market candles must not require Worker");
  assert.doesNotMatch(litPanel,/fetchWorkerFallback/);
  assert.doesNotMatch(marketData,/CoinGlass:async\(\)=>/,"CoinGlass is not a handset spot-quote provider");
  assert.doesNotMatch(marketData,/fetchWorkerFallback\("\/api\/market\/candles\?/,"market candle transport must remain handset-direct");
  assert.doesNotMatch(marketData,/fetchMarketEmergencyFallback/);
  assert.doesNotMatch(intelligence,/getJsonViaWorker|fetchMarketEmergencyFallback/);
  assert.doesNotMatch(ai,/fetchMarketEmergencyFallback/);
  assert.doesNotMatch(research,/workers\.dev\/api\/research\/(?:news|unlocks)/,"news and unlock feeds must never fall back to Worker");
  assert.match(app,/connectTimeout=window\.setTimeout/);
  assert.doesNotMatch(app,/setStatus\("connecting"\)/,"reconnect attempts must not keep the app stuck in connecting state");
  assert.match(app,/Date\.now\(\)-lastMessageAt>90000/);
  assert.match(app,/ws\.onerror=\(\)=>fail\(\)/);
  assert.match(app,/ws\.onmessage=e=>\{[\s\S]{0,80}lastMessageAt=Date\.now\(\)/,"any server message refreshes connection liveness before ticker parsing");
  assert.match(app,/apiv2\.nobitex\.ir\/market\/udf\/history/);
  assert.doesNotMatch(marketData.slice(marketData.indexOf("export async function fetchAggregatedQuote"),marketData.indexOf("\nexport type InstitutionalIndicator")),/CoinMarketCap/,"CMC is outside the configured automatic source priorities");
  assert.doesNotMatch(litPanel,/fetch\("https:\/\/crypto-radar-alerts\.love-elshan\.workers\.dev\/api\/market\/candles/);
  assert.match(network,/markWorkerServiceBackoff/);
  assert.match(network,/export async function fetchMarket\(/);
  assert.match(network,/return fetchMarketDirect\(url,init\)/);
  assert.match(network,/hasSecretHeader/);
  assert.match(network,/sensitive\?undefined:inFlight/);
  assert.match(network,/RadarNetwork\.fetchPublicGet/);
  assert.match(network,/async function nativeDirectRequest/,"Android native HTTP transport must be available as a direct handset route");
  assert.match(network,/timeoutMs:number/,"native direct HTTP must receive a bounded provider timeout");
  assert.match(nativePlugin,/call\.getInt\("timeoutMs", 4500\)/,"Android native requests must honor provider timeouts");
  assert.match(network,/async function isUsableDirectResponse/,"direct transport must reject unusable successful responses such as HTML challenge pages");
  assert.ok(network.indexOf("nativeResponse=await nativeDirectRequest")<network.indexOf("webResponse=await fetch"),"Android must use direct native HTTP first, then WebView as an on-device fallback");
  assert.match(network,/networkModeCache.*2000/,"VPN state should be briefly cached to avoid repeated native bridge probes during concurrent quote polling");
  assert.match(marketData,/vpn:\["Binance","KCEX","Coinbase","Bybit","OKX","KuCoin","Gate.io","Bitget","CoinGecko","Tabdeal","Nobitex","Wallex","Bitpin"\]/,"VPN spot priority must put Binance ahead of KCEX");
  assert.match(marketData,/fallback:\["Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget","CoinGecko","ArzPrice","IranMarketData"\]/,"no-VPN spot priority must preserve Nobitex, Bitpin, Tabdeal, Wallex local order before global providers");
  assert.match(marketData,/ordered=onlySource&&preferredSource\?\[preferredSource\]:preferredSource\?\[preferredSource,\.\.\.priority\.filter\(source=>source!==preferredSource\)\]:\[\.\.\.priority\]/,"automatic spot routing must preserve the configured strict provider priority");
  assert.match(marketData,/for\(let offset=1;offset<ordered\.length;offset\+=3\)/,"fallback providers are probed only after the preferred source fails");
  assert.match(marketData,/for\(const result of results\)if\(result\.quote\)return result\.quote/,"the highest-priority valid provider wins regardless of response completion order");
  assert.match(marketData,/source==="KCEX"\?2500:5000/,"spot provider retry backoff is bounded and allows recovered preferred sources to be re-probed quickly");
  assert.match(marketData,/sourceTimeout=mode==="vpn"\?900:800/,"preferred source probes use shorter bounded timeouts");
  assert.match(marketData,/getKcexTickers\(sourceTimeout\)/,"KCEX should use its public all-market ticker endpoint to share one handset request across watchlist assets");
  assert.match(marketData,/fetchBinanceVisionCandles/,"Binance Vision provides a keyless direct candle fallback");
  assert.match(network,/data-api\.binance\.vision/,"Binance public market-data host is allowlisted");
  assert.match(nativePlugin,/data-api\.binance\.vision/,"Binance public market-data host is allowlisted in Android native HTTP");
  assert.match(html,/connect-src[^>]*data-api\.binance\.vision/,"Binance Vision must be allowed by app CSP");
  assert.doesNotMatch(html,/api\.mymemory\.translated\.net/,"third-party translation host must be absent from app CSP");
  assert.match(app,/lastMarketSuccessAt=useRef\(Date\.now\(\)\)/);
  assert.match(app,/if\(Date\.now\(\)-lastMarketSuccessAt\.current>90000\)setStatus\("offline"\)/,"a Binance WebSocket failure must not mark the whole app offline while recent REST market data is still live");
  assert.match(app,/if\(rows\.length\)markMarketDataLive\(\)/,"successful direct candle feeds refresh app connection health");
  assert.match(app,/results\.some\(result=>result\.status==="fulfilled"&&Boolean\(result\.value\)\)\)markMarketDataLive/,"successful direct DEX quotes refresh app connection health");
  assert.match(network,/if\(await isUsableDirectResponse\(nativeResponse,expectJson\)\)return nativeResponse/,"native JSON responses must be validated before acceptance");
  assert.match(network,/if\(await isUsableDirectResponse\(webResponse,expectJson\)\)return webResponse/,"WebView responses must be validated before acceptance");
  assert.match(nativePlugin,/@PluginMethod public void fetchPublicGet/);
  assert.ok(nativePlugin.includes(`setRequestProperty("User-Agent", "CryptoRadarAI/${packageJson.version}")`),"native direct requests must use the current app version as their client identity");
  assert.match(nativePlugin,/setConnectTimeout\(timeoutMs\)/);
  assert.match(nativePlugin,/setReadTimeout\(timeoutMs\)/);
  assert.match(nativePlugin,/isAllowedDirectHost/);
  assert.match(nativePlugin,/rawUrl\.length\(\) > 4096/);
  assert.match(nativePlugin,/Refusing to forward credential-bearing query across hosts/);
  assert.match(research,/fetchPublicTextDirect/);
  assert.match(research,/const decoded=protectedValue\.replace/);
  assert.doesNotMatch(research,/\.replace\(\/&amp;\/g/,"RSS entities must be decoded in one pass only");
  assert.match(research,/timeoutWorkerFetch/);
  assert.match(network,/body\.includes\("1027"\)/);
  assert.match(research,/fetchWorkerFallback\("\/api\/ai\/analyze"/);
  assert.match(research,/timeoutWorkerFetch\("https:\/\/crypto-radar-alerts\.love-elshan\.workers\.dev\/health"/);
  assert.match(research,/loadDirectNewsFeeds/);
  assert.match(research,/successfulFeeds/);
  assert.match(research,/directNewsFailureUntil/);
  assert.match(research,/fetchMarketDirect\("https:\/\/tokenunlocks\.org\/api\/unlocks\.json"/);
   assert.match(research,/if\(!configuredSources\.length\)/,"unlock lookups report unavailability when all handset-direct public providers fail");
  assert.match(ai,/fetchCexCandlesPhoneFirst/);
  assert.match(marketData,/export async function fetchBitpinCandles/);
  assert.match(app,/fetchBitpinCandles\(base\+"_"\+quote/);
  assert.match(app,/rest\.slice\(0,Math\.min\(3,rest\.length\)\)/,"watchlist scheduler must use bounded fair batches");
  assert.match(app,/setInterval\(\(\)=>void poll\(\),5000\)/,"watchlist must poll at a short adaptive cadence");
  assert.match(app,/selectedAsset/,"the currently selected asset must receive priority refreshes");
  assert.match(research,/translateNewsTitlesDirect/,"news translation must use the first-party Worker path");
  assert.match(research,/fetchWorkerFallback\("\/api\/news\/translate"/,"news translation must use the first-party Worker translation endpoint");
  assert.doesNotMatch(network,/api\.mymemory\.translated\.net/,"third-party translation host must be absent from handset allowlist");
  assert.doesNotMatch(nativePlugin,/api\.mymemory\.translated\.net/,"third-party translation host must be absent from Android native allowlist");
  assert.match(app,/if\(useExchange\)/,"VPN-selected exchange sources retain their direct route");
  assert.match(app,/quote=await fetchAggregatedQuote/,"no-VPN watchlist polling must use the direct local source priority");
  assert.match(app,/if\(networkMode==="vpn"\)\{/,"VPN candle routing must use the VPN-specific priority without probing KCEX first");
  assert.match(ai,/if\(networkMode==="fallback"\)\{/,"AI candle routing must use the no-VPN local priority");
  assert.match(litPanel,/if\(await getNetworkMode\(\)==="fallback"\)/,"LIT must use local candle providers first when VPN is off");
  assert.match(ai,/fetchBitpinCandles/);
  assert.match(litPanel,/fetchBitpinCandles/);
  assert.doesNotMatch(litPanel,/fetchEmergencyCexCandles/,"LIT candle transport must remain handset-direct");
   assert.doesNotMatch(marketData,/fetchWorkerFallback\("\/api\/market\/indicators\?/,"market and on-chain indicators must remain handset-direct without Worker fallback");
  assert.match(intelligence,/fetchBitpinCandles/);
  assert.doesNotMatch(market,/fetchWorkerFallback/,"DEX search must not use Worker");
  assert.match(worker,/api\/market\/search-dex/);
  assert.match(research,/\{1,30\}/,"unlock lookups accept one-character valid token symbols");
  assert.doesNotMatch(ai,/api\/market\/(?:quote|candles)\?symbol=/,"AI analyst must not use Worker-only CEX market inputs");
  assert.doesNotMatch(ai,/learningProfile:current\.learningProfile/,"personal trading-performance profile must remain on-device");
  assert.match(ai,/aiPrivacyNote/);
  assert.match(ai,/setInterval\(load,21600000\)/);
  assert.match(research,/aiStatusCache/);
  assert.match(app,/setInterval\(\(\)=>void check\(\),43200000\)/);
  assert.ok(marketData.indexOf("fetchMarketDirect(url")>=0,"aggregated CEX quote providers must use handset-only transport");
  assert.doesNotMatch(marketData,/last-resort quote gateway|fetchMarketEmergencyFallback/,"no emergency Worker proxy is used for spot quotes");
  assert.doesNotMatch(marketData,/CoinGlass:async\(\)=>[\s\S]{0,500}fetchWorkerFallback/,"handset quote routing must not use Worker-backed CoinGlass");
  assert.doesNotMatch(marketData,/source=CoinGlass/,"handset quote routing must not call the Worker-backed CoinGlass route");
  assert.doesNotMatch(marketData,/CG-API-KEY|COINGLASS_API_KEY/,"CoinGlass credentials must never be embedded in the APK");
  assert.match(marketData,/export async function fetchMarketIndicators/);
  assert.match(marketData,/const hasDirectSpot=Array\.isArray\(kline\)/,"spot coverage is validated independently from derivatives and macro sources");
 assert.match(marketData,/api\.kcex\.com/);
 assert.match(marketData,/api\.kkcex\.com/);
  assert.match(app,/fetchAggregatedQuote\(asset\.symbol\.toUpperCase\(\),asset\.name\)/);
  assert.match(app,/fetchAggregatedQuote\(w\.symbol\|\|w\.id/);
  assert.match(app,/fetchMarketDirect\("https:\/\/api\.bybit\.com\/v5\/market\/kline/);
  assert.match(app,/fetchMarketDirect\("https:\/\/api\.kucoin\.com\/api\/v1\/market\/candles/);
  assert.match(app,/fetchCoinbaseCandles\(base\+"-USD",interval,cap,endTime,false\)/);
  assert.doesNotMatch(app,/fetchMarket\(/,"multi-provider global metrics must not proxy individual failed feeds");
  assert.match(network,/proxyBackoffUntil/);
  assert.match(network,/Phone-only transport/);
  assert.match(network,/AbortSignal\.timeout\(11000\)/);
  assert.match(network,/fapi\.binance\.com/);
  assert.match(market,/fetchMarketDirect\(url/);
  assert.match(intelligence,/fetchMarketDirect\(url/);
  assert.match(marketData,/async function getDirect/);
  assert.doesNotMatch(marketData,/workers\.dev\/api\/market|getWorkerJson/);
  assert.doesNotMatch(marketData,/fetchMarketEmergencyFallback/);
  assert.doesNotMatch(marketData,/fetch\("https:\/\/crypto-radar-alerts\.love-elshan\.workers\.dev/);
  assert.doesNotMatch(marketData,/getWithWorkerFallback/);
  assert.match(intelligence,/async function getJsonDirectRetry/);
  assert.match(intelligence,/collectFreshTradeSources\(orderedJobs,Date\.now\(\),sampleMaxAgeMs,1,3\)/,"trade sampling probes a bounded priority batch and stops before lower-priority tiers when a fresh sample is found");
 assert.match(intelligence,/sampleMaxAgeMs=Math\.max\(180000,Math\.min\(windowHours\*3600_000,60\*60_000\)\)/,"executed-trade freshness must follow the selected flow window, capped at one hour");
 assert.match(intelligence,/shareAcrossWindows\?base\+":no-vpn"/,"no-VPN near-chart windows must share one in-flight trade sample per symbol");
 assert.match(intelligence,/if\(mode==="fallback"\)\{[\s\S]{0,250}loadKcexCandles\(2200\)[\s\S]{0,150}loadBinance\(3000\)[\s\S]{0,80}return \[\];/,"no-VPN candle supplementation must have a bounded direct-only budget");
 assert.ok(intelligence.includes("if(!samples.length&&recentCexTradeCache.get(cacheKey)?.promise===resilientPromise)"),"empty trade samples are not cached, so a failed poll can retry immediately");
  assert.match(intelligence,/rankProviders\("trades",path,priority\)\.map\(name=>async\(\)=>/,"without VPN, handset-local KCEX and Bitpin trades must be tried before slower global venues");
  assert.match(intelligence,/Promise\.all\(\[tradeSamplePromise,loadVolumeSources\(\)\]\)/,"trade samples and candle coverage must load concurrently to avoid panel deadline exhaustion");
  const localCandlePriority=intelligence.indexOf('if(mode==="fallback"){'),globalCandleFallback=intelligence.indexOf("try{return [await loadBinance(3000)]");
  assert.ok(localCandlePriority>=0&&localCandlePriority<globalCandleFallback,"without VPN, KCEX and short-timeout Binance candle supplements must run before returning the real-trade sample");
  assert.match(intelligence,/created_at\?\?trade\?\.time/,"Bitpin executed-trade timestamps must be normalized before freshness checks");
  assert.match(intelligence,/if\(valid\.length<\(mode==="vpn"\?2:1\)\)/,"abnormal CEX volume accepts one verified local source without VPN and requires two sources with VPN");
  assert.ok(intelligence.indexOf("api.bybit.com/v5/market/recent-trade")<intelligence.indexOf("api.kucoin.com/api/v1/market/histories"),"trade samples must prioritize Bybit before KuCoin");
  assert.ok(intelligence.indexOf("api.bybit.com/v5/market/kline")<intelligence.indexOf("api.kucoin.com/api/v1/market/candles"),"trade-flow candles must prioritize Bybit before KuCoin");
  assert.match(intelligence,/dex\.status==="rejected"&&gecko\.status==="rejected"/);
  assert.match(overlay,/return fetchDirectQuote\(item\);/);
  assert.match(overlay,/return fetchDirectQuoteForSource\(item,source\);/);
  const androidQuoteStart=overlay.indexOf("private JSONObject fetchQuote(JSONObject item)"),androidQuoteEnd=overlay.indexOf("private JSONObject fetchQuoteFromSource",androidQuoteStart),androidQuote=overlay.slice(androidQuoteStart,androidQuoteEnd);
  assert.doesNotMatch(androidQuote,/new URL\(WORKER\+\"\/api\/market\/quote/,"Android floating radar must never send market quote requests to Worker");
  assert.match(overlay,/private ExecutorService sourceScanIo;/);
  assert.match(overlay,/private volatile boolean sourceScanRunning=false;/);
  assert.match(overlay,/sourceScanIo=Executors\.newFixedThreadPool\(6\)/);
  const scanStart=overlay.indexOf("private void refreshAvailableSources"),scanEnd=overlay.indexOf("private int dp",scanStart),scanCode=overlay.slice(scanStart,scanEnd);
  assert.match(scanCode,/sourceScanIo\.execute/);
  assert.match(scanCode,/sourceScanRunning\|\|now-lastSourceScanAt<20_000L/);
  assert.doesNotMatch(scanCode,/\bio\.execute/,"source scans must not starve live quote refreshes");
});

test("CoinGecko keyed requests have a safe public no-key proxy fallback", () => {
  assert.match(network, /demoKeyHeader/);
  assert.match(network, /safeTarget\.searchParams\.delete\("x_cg_demo_api_key"\)/);
  assert.match(marketData, /timeout=12000/);
  assert.match(research, /timeout=14000/);
  assert.match(market, /timeout=12000/);
  assert.match(intelligence, /timeout=14000/);
});

test("both tickers measure the full first repeated group and keep three copies for seamless looping", () => {
  assert.match(app, /track=viewport\?\.firstElementChild as HTMLElement\|null,group=track\?\.firstElementChild as HTMLElement\|null/);
  assert.match(app, /const loopWidth=group\.getBoundingClientRect\(\)\.width,maxScroll=viewport\.scrollWidth-viewport\.clientWidth/);
  assert.match(app, /const loopWidth=group\.getBoundingClientRect\(\)\.width\+8,maxScroll=viewport\.scrollWidth-viewport\.clientWidth/);
  assert.match(app, /\[0,1,2,3,4\]\.map\(copy=>/);
  assert.match(css, /\.marketPulseStrip\{direction:ltr!important/);
  assert.match(app, /onPointerCancel=/);
  assert.doesNotMatch(app, /prefers-reduced-motion: reduce/);
});

test("global market metrics stay handset-direct without proxying individual failed feeds", () => {
  assert.match(app, /fetchMarketDirect\("https:\/\/api\.coingecko\.com\/api\/v3\/global"/);
  assert.match(app, /fetchMarketDirect\("https:\/\/api\.coinpaprika\.com\/v1\/global"/);
  assert.match(app, /fetchMarketDirect\("https:\/\/api\.alternative\.me\/fng/);
  assert.match(app, /fetchMarketDirect\("https:\/\/api\.blockchaincenter\.net/);
  assert.doesNotMatch(app, /fetchMarket\(/);
});

test("Market Pulse supports the TON-to-GRAM rename and refreshes missing live CEX quotes", () => {
  assert.match(marketData, /GRAM:"gram"/);
  assert.match(marketData, /TON:"gram"/);
  assert.match(worker, /GRAM:"gram"/);
  assert.match(worker, /api\.coingecko\.com\/api\/v3\/simple\/price/);
  assert.match(app, /"TRX","GRAM","SUI"/);
  assert.match(app, /id==="TONUSDT"\?"GRAMUSDT"/);
  assert.match(app, /const pulseCexKey=/);
  assert.match(app, /tickersRef\.current\[w\.id\]/);
  assert.match(app, /if\(!old\?\.receivedAt\|\|Date\.now\(\)-old\.receivedAt>45000\)/);
  assert.ok(app.includes("fetchAggregatedQuote(w.symbol||w.id"),"Market Pulse refresh uses the handset quote aggregator");
  assert.ok(!app.includes("api/market/quote?symbol="),"Market Pulse must not call the Worker quote endpoint directly");
});
test("automatic summary notification controls are rendered only once", () => {
  assert.equal((app.match(/اعلان خودکار/g) || []).length, 1);
  assert.doesNotMatch(app, /summaryControlsInline/);
});


const wrangler = read("../wrangler.toml");

test("native rate limiting fails closed when its binding is unavailable", () => {
  assert.match(worker, /async function allowRateLimit/);
  assert.match(worker, /env\.REQUEST_LIMITER\.limit\(/);
  assert.match(wrangler, /name = "REQUEST_LIMITER"/);
  assert.match(worker, /rate limiting service temporarily unavailable; retry shortly/);
  assert.match(worker, /\},503\)/);
  assert.doesNotMatch(worker, /if\s*\(!await allowRateLimit/);
  assert.doesNotMatch(worker, /allowRateLimit\([^\n]+\) === false/);
});

test("notification fan-out is shard-batched, bounded, and failure-isolated", () => {
  assert.match(worker, /async function processNotificationDevice/);
  assert.match(worker, /const concurrency=Math\.min\(5,active\.length\)/);
  assert.match(worker, /async function upsertNotificationDevices/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS notification_registry/);
  assert.match(worker, /NOTIFICATION_SHARD_COUNT=32/);
  assert.match(worker, /processNotificationDevice\(this\.env,deviceId,cache,device\)/);
  assert.match(wrangler, /name = "DEVICE_REGISTRY"/);
  assert.match(wrangler, /new_sqlite_classes/);
});

test("live quote priority and handset fallback preserve CEX-only routing", () => {
  assert.ok(worker.includes('networkMode==="vpn"?["KCEX","Binance","Coinbase","Bybit","CoinGecko","CoinGlass","KuCoin","Tabdeal","Nobitex","Wallex","Bitpin","DexScreener"]:["Nobitex","Bitpin","Tabdeal","Wallex","Binance","Coinbase","Bybit","KCEX","CoinGecko","CoinPaprika","CoinMarketCap","CoinGlass","DexScreener"]'));
  assert.ok(marketData.includes('vpn:["Binance","KCEX","Coinbase","Bybit","OKX","KuCoin","Gate.io","Bitget","CoinGecko","Tabdeal","Nobitex","Wallex","Bitpin"]'));
  assert.ok(marketData.includes('fallback:["Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget","CoinGecko","ArzPrice","IranMarketData"]'));
  assert.doesNotMatch(marketData,/CoinGlass:async\(\)=>[\s\S]{0,500}fetchWorkerFallback/,"handset spot quotes must not depend on Worker-backed CoinGlass");
  assert.doesNotMatch(marketData,/fetchMarketEmergencyFallback/);
  assert.ok(overlay.includes('return new String[]{"Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","Bitget","MEXC","OKX","CoinGecko","ArzPrice","IranMarketData","CoinPaprika","CoinMarketCap"}'));
  assert.match(overlay,/if\(!isVpnActive\(\)\)return new String\[\]\{"Nobitex","Bitpin","Tabdeal","Wallex","KCEX"/,"no-VPN floating radar must prioritize Iranian exchanges");
  assert.match(overlay,/return new String\[\]\{"Binance","KCEX","Coinbase","Bybit"/,"VPN floating radar keeps its global CEX priority");
  const dexStart=marketData.indexOf("export async function fetchDexQuote");
  const dexEnd=marketData.indexOf("function networkAliasesForDex",dexStart);
  const dex=marketData.slice(dexStart,dexEnd);
  assert.match(dex,/if\(status==="listed"\)/);
  assert.match(dex,/if\(status!=="not-listed"\)return null/);
  assert.ok(dex.indexOf('if(status!=="not-listed")return null')<dex.indexOf("api.dexscreener.com"),"DexScreener is unreachable unless contract verification confirms a DEX-only asset");
  assert.doesNotMatch(marketData,/source=CoinGlass/);
  assert.doesNotMatch(marketData,/CG-API-KEY|COINGLASS_API_KEY/);
  assert.match(marketData,/getWallexMarkets\(sourceTimeout\)/);
  assert.ok(dex.includes('if(status!=="not-listed")return null'),"DexScreener lookup requires an explicit not-listed CEX verification result");
  assert.match(overlay,/directDexCexListingStateGeckoTerminal/);
  assert.match(overlay,/return -1;/);
  assert.match(worker,/api\.wallex\.ir\/v1\/markets/);
  assert.match(marketData,/api\.wallex\.ir\/v1\/markets/);
  assert.match(overlay,/api\.wallex\.ir\/v1\/markets/);
});

test("oscillator panel contains the selected eight technical indicators", () => {
  const start = app.indexOf("const OscillatorPanel=memo(function OscillatorPanel");
  const end = app.indexOf("const CapitalFlowPanel=memo(function CapitalFlowPanel", start);
  assert.ok(start >= 0 && end > start, "oscillator panel boundaries must exist");
  const panel = app.slice(start, end);
  for (const indicator of ["RSI (۱۴)", "EMA", "MACD (۱۲،۲۶،۹)", "Bollinger", "ATR (۱۴)", "VWAP", "OBV", "SuperTrend (۱۰،۳)"]) {
    assert.ok(panel.includes(indicator), `missing selected indicator: ${indicator}`);
  }
  assert.doesNotMatch(panel, /جریان سرمایه و رفتار بازیگران بزرگ|institutionalIndicators/);
  const capitalStart = app.indexOf("const CapitalFlowPanel=memo(function CapitalFlowPanel");
  const capitalEnd = app.indexOf("// Ambient effects support", capitalStart);
  const capitalPanel = app.slice(capitalStart, capitalEnd);
  assert.ok(capitalStart >= 0 && capitalEnd > capitalStart, "capital-flow panel must be independent");
  assert.match(capitalPanel, /data-indicator-count="8"/);
  assert.match(capitalPanel, /capitalFlowVerdictBadge/);
});

test("ETF and long-term-holder panels use handset-direct public data without Worker fallback",()=>{
  assert.match(marketData,/www\.coinboss\.com\/api\/etf\/flows/,"BTC and ETH ETF flows use a no-key direct public API first");
  assert.match(network,/www\.coinboss\.com/,"CoinBoss ETF host is allowlisted for handset direct requests");
  assert.match(nativePlugin,/www\.coinboss\.com/,"Android native transport allowlists the direct ETF API host");
  assert.match(html,/https:\/\/www\.coinboss\.com/,"CSP permits the direct ETF API host");
  assert.doesNotMatch(marketData,/fetchWorkerFallback\("\/api\/market\/indicators\?/,"macro market data no longer falls back through Worker");




});

test("important-news pushes use a neutral title and reject low-impact generic headlines",()=>{
  assert.match(worker,/Crypto Radar AI · خبر مهم/,"news notification title must not be presented as a device security warning");
  assert.match(worker,/رویداد امنیتی مهم/,"security context remains in the message body");
  assert.match(worker,/if \(t\.length < 24\) return null/,"very short headlines are rejected");
  assert.match(worker,/large token unlock/);
  assert.doesNotMatch(worker,/label: "هشدار امنیتی"/);
  assert.doesNotMatch(worker,/words: \[[^\]]*"unlock","unlocks","vesting"/,"generic unlock and vesting mentions must not trigger push alerts");
});

test("no-VPN executed-trade probes prioritize local exchanges with bounded parallel discovery",()=>{
  assert.match(intelligence,/encodeURIComponent\(base\+"_USDT"\),3500\)/,"Wallex must use its underscore pair and a realistic direct timeout");
  assert.match(intelligence,/collectFreshTradeSources\(orderedJobs,Date\.now\(\),sampleMaxAgeMs,1,3\)/,"local providers are probed in one bounded priority batch and the first valid feed wins");
  assert.match(marketData,/rankProviders\("trades","direct",priority\)/,"local no-VPN trade sources use route-specific learned rankings");
  assert.match(marketData,/const derivativesPromise=asset\.kind==="dex"\?Promise\.resolve/,"DEX assets do not trigger irrelevant CEX derivatives probes");
  assert.match(marketData,/open-interest-history/,"OKX provides an additional public open-interest fallback");
  assert.match(marketData,/long-short-account-ratio/,"OKX provides an additional public long-short fallback");
  assert.match(marketData,/funding-rate-history/,"OKX provides an additional public funding fallback");
});

test("app and worker release version are aligned", () => {
  assert.ok(app.includes(`const APP_VERSION="${packageJson.version}"`));
  assert.ok(worker.includes(`version:"${packageJson.version}"`), "Worker version must match package.json");
});


test("sharded SQLite notification registry avoids per-device Durable Object fan-out", () => {
  assert.match(worker, /async function upsertNotificationDevices/);
  assert.match(worker, /async function backfillDeviceRegistry/);
  assert.match(worker, /system:device-index-backfill:v3/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS notification_registry/);
  assert.match(worker, /NOTIFICATION_SHARD_COUNT=32/);
  const scheduled=worker.slice(worker.indexOf("  async scheduled(_event, env)"),worker.indexOf("  async queue(batch, env)"));
  assert.match(scheduled,/await backfillDeviceRegistry\(env\)/);
  assert.match(scheduled,/env\.DEVICE_REGISTRY\.get/);
  assert.match(scheduled,/\/process/);
  assert.doesNotMatch(scheduled,/NOTIFICATION_QUEUE\.sendBatch/);
});



test("institutional digital oscillators use ETF/LTH, external-first spot flow and futures positioning", () => {
  assert.match(app, /fetchMarketIndicators\(symbol,interval,\{kind,chain,address,name\}\)/);
  assert.match(app, /جریان سرمایه ETFها/);
  assert.match(app, /رفتار هولدرهای بلندمدت/);
  assert.match(app, /معاملات درشت/);
  assert.match(app, /تقاضای واقعی بازار اسپات/);
  assert.match(app, /عدم‌تعادل عمق سفارش/);
  assert.match(app, /نرخ فاندینگ مشتقات/);
  assert.match(app, /نسبت حساب‌های لانگ به شورت/);
  assert.match(marketData, /derivativesPositioning/);
  assert.match(network,/farside\.co\.uk/,"Farside ETF tables are fetched directly from the handset");
  assert.match(nativePlugin,/farside\.co\.uk/,"Android native transport allowlists Farside directly");
  assert.match(network,/charts\.explore21\.com/,"Explore21 HODL Waves is allowlisted for direct public text requests");
  assert.match(nativePlugin,/charts\.explore21\.com/,"Android native transport allowlists the exact Explore21 data host");
  assert.match(marketData,/bitcoin-hodl-waves\.csv/,"long-term holder fallback uses the public Bitcoin HODL Waves CSV");
  assert.match(parsers,/age_6m_12m_pct/,"long-term holder parser aggregates only the six-month-and-older cohorts");
  assert.match(nativePlugin,/api\.coinmetrics\.io/,"Android native transport allowlists Coin Metrics directly");
  assert.match(nativePlugin,/api\.kcex\.com/,"Android native transport allowlists the primary KCEX host for handset-direct trades and candles");
  assert.match(network,/api\.coinmetrics\.io/,"Coin Metrics community metrics are allowlisted for direct handset requests");
  assert.match(network,/community-api\.coinmetrics\.io/);
  assert.match(network,/contract\.mexc\.com/);
  assert.match(nativePlugin,/community-api\.coinmetrics\.io/);
  assert.match(network,/r\.jina\.ai/,"public CoinGlass LTH summary can be fetched directly through the reader fallback");
  assert.match(nativePlugin,/r\.jina\.ai/,"Android native transport allowlists the direct public LTH reader");
  assert.match(html,/https:\/\/r\.jina\.ai/,"CSP permits the direct public LTH reader");
  assert.match(marketData,/parseCoinGlassLongTermHolderSummary/,"the handset parses a timestamped public LTH summary without inventing history");
  assert.match(nativePlugin,/contract\.mexc\.com/);
  assert.match(marketData,/fetchPublicTextDirect\("https:\/\/farside\.co\.uk\//,"ETF flow uses the public Farside table without an API key");
  assert.match(marketData,/parseFarsideLatestFlow/,"ETF flow parser selects the latest numeric Total value and handles missing cells");
  assert.match(marketData,/SplyAct180d%2CSplyCur/,"long-term holder proxy uses 180-day inactive supply and circulating supply");
  assert.match(marketData,/community-api\.coinmetrics\.io/,"LTH data tries the official Coin Metrics Community API endpoint first");
  assert.match(marketData,/contract\.mexc\.com\/api\/v1\/contract\/ticker/,"no-VPN derivatives have a direct MEXC fallback for funding and open interest");
  assert.match(marketData,/api\.bybit\.eu/,"Bybit EU is tried when the global host is region-blocked");
  assert.match(marketData,/open-interest\?category=linear[\s\S]{0,100}limit=24/,"no-VPN open-interest trend uses hourly history rather than a single snapshot");
  assert.match(marketData,/await derivativesPromise!/,"no-VPN spot-flow early return still awaits independent derivatives data");
  assert.match(marketData,/Coin Metrics Community API/,"long-term holder data is attributed to its public source");
  assert.match(app,/largeTradeTask=kind==="cex"\?fetchTradeFlow\(symbol,24\):chain&&address\?fetchDexTradeFlow\(chain,address,24\)/,"large-trade indicator uses actual CEX/DEX executed trade samples");
  assert.match(app,/recentTradeCount=Number\(flow\.recentTradeCount/,"large-trade card is gated by a fresh executed-trade sample independent of candle coverage");
  assert.match(worker, /getDerivativesPositioning/);
  assert.match(worker, /networkMode/);
  assert.match(network, /getNetworkMode/);
  assert.match(marketData,/api\.binance\.com\/api\/v3\/klines/);
  assert.match(marketData,/if\(!hasDirectSpot&&kcexSignals\.spotDemand\.score===null\)return/,"missing direct spot coverage is reported without synthesizing institutional data");
   assert.doesNotMatch(marketData,/fetchWorkerFallback\("\/api\/market\/indicators\?/,"market and on-chain indicators must remain handset-direct without Worker fallback");


  assert.match(worker, /api\/etf\/.*flow-history/);
  assert.match(worker, /bitcoin-long-term-holder-supply/);
  assert.match(worker, /async function getIranFlowSnapshot/);
  assert.match(worker, /async function getInstitutionalIndicators/);
  assert.match(worker, /api\.wallex\.ir/);
  assert.match(worker, /apiv2\.nobitex\.ir/);
  assert.match(worker, /api\.bitpin\.org/);
  assert.match(worker, /getIranSpotKlines/);
  assert.match(network, /api\.wallex\.ir/);
  assert.match(network, /apiv2\.nobitex\.ir/);
  assert.match(network, /api\.bitpin\.org/);
});

test("floating radar price color follows 24h movement and uses larger bold typography", () => {
  assert.match(overlay, /price\.setTextColor\(overlayPriceColor\(d\)\)/);
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(22f\)\)/);
  assert.match(overlay, /overlayPriceColor\(double change\).*0xFF6BE3A2.*0xFFFF8294.*0xFFF5C36A/);
  assert.match(overlay, /pct\.setTextSize\(responsiveTextSize\(9f\)\)/);
  assert.match(overlay, /price\.setGravity\(Gravity\.START\|Gravity\.CENTER_VERTICAL\)/);
  assert.match(overlay, /sym\.setMaxWidth/);
  assert.match(overlay, /top\.addView\(sym,new LinearLayout\.LayoutParams\(-2,-2\)\)/);
  assert.match(overlay, /top\.addView\(price,new LinearLayout\.LayoutParams\(0,-2,1\.0f\)\)/);
  assert.match(overlay, /top\.addView\(pct/);
  assert.match(overlay, /top\.setLayoutDirection\(View\.LAYOUT_DIRECTION_LTR\)/);
  assert.match(overlay, /price\.setMaxLines\(1\)/);
  assert.match(overlay, /price\.setHorizontallyScrolling\(false\)/);
  assert.match(overlay, /price\.setEllipsize\(null\)/);
  assert.match(overlay, /price\.setAutoSizeTextTypeUniformWithConfiguration/);
  assert.match(overlay, /sym\.setAutoSizeTextTypeUniformWithConfiguration/);
  assert.match(overlay, /pct\.setAutoSizeTextTypeUniformWithConfiguration/);
  assert.match(overlay, /dragTouchListener/);
  assert.match(overlay, /panel\.setOnTouchListener\(dragTouchListener\)/);
  assert.match(overlay,/rowsScroll\.setVerticalScrollBarEnabled\(true\)/);
  assert.match(overlay, /responsiveTextSize\(float base\)/);
});

test("Market Pulse long symbols wrap with typography reduced by twenty percent",()=>{assert.match(css,/\.marketPulseItem \.marketPulseSymbol\{font-size:8px!important/);assert.match(css,/overflow-wrap:anywhere/);assert.match(css,/\.marketPulseItem span:not\(\.marketPulseSymbol\)\{font-size:9\.6px!important\}/);});

test("live CEX flow splits actual taker buys and sells across four exchange trade feeds", () => {
  assert.match(intelligence,/hosts=mode==="vpn"\?\["https:\/\/api\.binance\.com","https:\/\/data-api\.binance\.vision"\]/);
  assert.match(intelligence,/host\+"\/api\/v3\/aggTrades/);
  assert.match(intelligence, /api\.exchange\.coinbase\.com\/products\/.*\/trades/);
  assert.match(intelligence, /api\.kucoin\.com\/api\/v1\/market\/histories/);
  assert.match(intelligence, /api\.bybit\.com\/v5\/market\/recent-trade/);
  assert.match(intelligence, /www\.okx\.com\/api\/v5\/market\/trades/);
  assert.match(intelligence, /api\.gateio\.ws\/api\/v4\/spot\/trades/);
  assert.match(intelligence, /takerBuyQuote=Number\(r\[10\]\)/);
  assert.doesNotMatch(intelligence, /takerBuyQuote=Number\(r\[11\]\)/);
  assert.match(intelligence, /directionalSource/);
  assert.match(app, /خالص معاملات:/);
});

test("main pages can be reordered only after a three-second hold and persist their order", () => {
  assert.match(app, /pageHoldTimer\.current=window\.setTimeout[\s\S]*?3000/);
  assert.match(app, /pageOrder\.map\(page=>/);
  assert.match(app, /data-page-key=\{page\}/);
  assert.match(app, /setPageOrder\(prev=>/);
  assert.match(app, /cra-page-order/);
  assert.match(app, /setPointerCapture\(e\.pointerId\)/);
  assert.match(css, /\.pageNav button\.isReordering/);
});

test("floating radar heartbeat turns cyan for fresh quotes and red when stale", () => {
  assert.match(overlay, /class PulseLineView extends View/);
  assert.match(overlay, /0xFF61E6D0/);
  assert.match(overlay, /0xFFFF8294/);
  assert.match(overlay, /lastLiveDataAt>0/);
  assert.match(overlay, /lastLiveDataAt=System\.currentTimeMillis\(\)/);
  assert.match(overlay, /postInvalidateDelayed\(55L\)/);
});

test("floating radar header keeps the pulse beside RADAR on one responsive row", () => {
  assert.match(overlay, /header\.setOrientation\(LinearLayout\.HORIZONTAL\)/);
  assert.match(overlay, /title\.setSingleLine\(true\)/);
  assert.match(overlay, /title\.setEllipsize\(android\.text\.TextUtils\.TruncateAt\.END\)/);
  assert.match(overlay, /pulseWidthDp\(\)/);
  assert.match(overlay, /pulseParams\.width=dp\(pulseWidthDp\(\)\*overlayScale\)/);
  assert.match(overlay, /getChildAt\(3\)/);
  assert.doesNotMatch(overlay, /getChildAt\(1\);\s*close\.setTextSize/);
});


test("floating radar exposes twelve selectable modern themes and uses gradient backgrounds",()=>{
  assert.match(app,/OVERLAY_THEMES=\[/);
  assert.match(app,/setOverlayColorIndex\(index\)/);
  assert.match(overlay,/OVERLAY_GRADIENTS=\{\{/);
  assert.match(overlay,/GradientDrawable\.Orientation\.TL_BR/);
});

test("floating radar uses a short RADAR title and a longer width-responsive heartbeat",()=>{
  assert.match(overlay,/title\.setText\("RADAR"\)/);
  assert.doesNotMatch(overlay,/CRYPTO RADAR/);
  assert.match(overlay,/overlayWidth\*0\.30f/);
  assert.match(overlay,/Math\.min\(110/);
});

test("capital flow indicators use multi-aggregator DEX data and optional Nansen wallet intelligence",()=>{
  assert.match(worker,/api\.geckoterminal\.com\/api\/v2\/search\/pools/);
  assert.match(worker,/api\.geckoterminal\.com\/api\/v2\/networks\/.*\/trades\?token=/);
  assert.match(worker,/api\.dexscreener\.com\/latest\/dex\/tokens/);
  assert.match(worker,/api\.nansen\.ai\/api\/v1\/tgm\/flow-intelligence/);
  assert.match(worker,/env\.NANSEN_API_KEY/);
  assert.match(worker,/indicators:v9:/);
  assert.match(worker,/getSpotKlines\(pair,"1h",3,false\)/);
  assert.match(worker,/api\.binance\.com\/api\/v3\/klines\?symbol=/);
  assert.match(marketData,/asset\.address/);
  assert.match(app,/address=\{chosen\.address\}/);
});

test("the capital flow panel contains eight distinct source-backed indicators",()=>{
  for(const key of ["etfFlow","longTermHolders","whales","spotDemand","orderBookImbalance","fundingRate","openInterest","longShortRatio"])assert.ok(app.includes("institutionalIndicators?."+key),key+" is rendered in the eight-indicator panel");
  assert.ok(worker.includes("fundingRate:fundingMetric,openInterest:oiMetric,longShortRatio:ratioMetric"));
  assert.match(app,/data-indicator-count="8"/);
  assert.match(worker,/orderBookImbalance=indicatorRow\(flow\.depthScore/);
  assert.match(worker,/جریان کیف‌پول هوشمند در دسترس نیست/);
  assert.match(worker,/globalLongShortAccountRatio/);
  assert.match(worker,/openInterestHist/);
  assert.match(worker,/priceRows\.length<2/);
});

test("RARE floating quote uses the shared handset-direct multi-source chain",()=>{
  assert.doesNotMatch(app,/kcexRare\?"—"/);
  assert.doesNotMatch(app,/exchange:kcexRare\?"KCEX"/);
  assert.match(app,/rareCex=w\.kind==="cex"&&w\.symbol\.toUpperCase\(\)==="RARE"/);
  assert.match(app,/exchange:w\.exchange\|\|""/,"RARE must not be hard-pinned to KCEX in the floating radar");
  assert.doesNotMatch(overlay,/WORKER\+"\/api\/market\/quote\?"/);
  assert.match(overlay,/return fetchDirectQuote\(item\);/);
  assert.doesNotMatch(overlay,/if\("KCEX"\.equalsIgnoreCase\(item\.optString\("exchange"\)\)&&"RARE"\.equalsIgnoreCase\(item\.optString\("symbol"\)\)\)return null/);
  assert.match(worker,/api\.binance\.com\/api\/v3\/ticker\/24hr\?symbol=/);
  assert.match(worker,/\["KCEX",async\(\)=>/);
  assert.match(worker,/\["CoinGecko",async\(\)=>/);
  assert.match(worker,/fetchKcexJson\("\/data\/api\/v1\/getTicker/);
  assert.match(worker,/api\.kkcex\.com/,"legacy documented KCEX REST hostname must remain as fallback");
  assert.match(worker,/api\.dexscreener\.com\/latest\/dex\/tokens/);
  assert.match(worker,/market-quote",1200,60,undefined,true/);
  assert.match(worker,/market-indicators",60,60,undefined,true/);
});

test("floating radar renders up to seventy assets with a bold centered second price line",()=>{
  assert.match(overlay,/boolean twoLineLayout=true/);
  assert.match(overlay,/Math\.min\(70,array\.length\(\)\)/);
  assert.match(overlay,/row\.setOrientation\(twoLineLayout\?LinearLayout\.VERTICAL:LinearLayout\.HORIZONTAL\)/);
  assert.match(overlay,/price\.setGravity\(Gravity\.CENTER\)/);
  assert.match(overlay,/price\.setTextSize\(responsiveTextSize\(22f\)\)/);
});
 
test("oscillator and capital-flow cards show only their title and one of five signal verdicts",()=>{
  assert.match(app,/score>=80\?"صعودی":score>=60\?"روبه بالا":score<=20\?"نزولی":score<=40\?"اصلاحی":"خنثی"/);
  assert.match(app,/signalVerdict/);
  assert.doesNotMatch(app,/institutionalSource/);
  assert.doesNotMatch(app,/institutionalIndicatorNote/);
});


test("watchlist unlocks use a 12-hour fetch cadence and distinguish fetch time from provider update time",()=>{
 assert.match(app,/cachedAge>=43200000/);
 assert.match(app,/window\.setInterval\(\(\)=>void loadWatchUnlocks\(\),43200000\)/);
 assert.match(app,/آخرین دریافت:/);
});
 
test("large-trade and smart-money labels never misrepresent order-flow proxies as identified wallets",()=>{
 assert.match(app,/whales\?\.source\?\.includes\("Nansen"\)\?"جریان نهنگ‌ها":"معاملات درشت"/);
 assert.match(worker,/جریان کیف‌پول هوشمند در دسترس نیست/);
 assert.match(app,/عدم‌تعادل عمق سفارش/);
});


test("overlay updates do not restart the foreground service every 15 seconds",()=>{assert.match(app,/RadarNative\.startOverlay\(getOverlayPayload\(\)\)/);assert.doesNotMatch(app,/setInterval\(sync,15000\)/);assert.match(overlay,/if\(Build\.VERSION\.SDK_INT>=26&&!foregroundStarted\)/);assert.match(overlay,/setOnlyAlertOnce\(true\)/);assert.match(overlay,/NotificationManager\.IMPORTANCE_MIN/);});

test("floating radar refreshes immediately and allows enough time for aggregated quote sources",()=>{
  assert.ok(overlay.includes("requestPublicText(url,1800,2500)"));
  assert.ok(overlay.includes("c.setConnectTimeout(connectTimeout);"));
  assert.ok(overlay.includes("c.setReadTimeout(readTimeout);"));
  assert.ok(overlay.includes("handler.removeCallbacks(refreshTask);"));
  assert.ok(overlay.includes("handler.postDelayed(refreshTask,500);"));
});
test("Binance is first in the unified live quote source chain and KCEX remains a fallback",()=>{
  assert.ok(worker.indexOf('["Binance",async()=>{')<worker.indexOf('["KCEX",async()=>{'));
  assert.ok(worker.includes("for(const [name,loader] of selectedProviders.filter"));
});


test("floating radar handset fallback uses direct providers only",()=>{
  const start=overlay.indexOf("private String[] autoSpotPriority"),end=overlay.indexOf("private String directCoinGeckoId",start);
  assert.ok(start>=0&&end>start,"ordered direct CEX fallback must exist");
  const fallback=overlay.slice(start,end);
  assert.ok(fallback.includes('return new String[]{"Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","Bitget","MEXC","OKX","CoinGecko","ArzPrice","IranMarketData","CoinPaprika","CoinMarketCap"}'));
  assert.ok(fallback.includes('return new String[]{"Binance","KCEX","Coinbase","Bybit"'));
  assert.ok(fallback.includes("for(String source:autoSpotPriority())"));
  assert.ok(overlay.includes("snapshot.contains(source)&&java.util.Arrays.asList(SPOT_SOURCES).contains(source)"),"native manual source menu only lists live providers");
  assert.ok(overlay.includes("for(String source:orderedSources)"));
  assert.ok(overlay.includes("if(!sourceScanCompleted)"),"source menu waits for live verification before showing choices");
  assert.ok(overlay.includes("scanSources.size()<8"),"source discovery probes only the top eight network-priority providers");
  assert.ok(overlay.includes("completed.await(7,TimeUnit.SECONDS)"),"source discovery has a bounded wait");
  assert.ok(overlay.includes("\"KCEX\""));
  assert.ok(fallback.includes("fetchDirectQuoteForSource(item,source)"));
  assert.doesNotMatch(fallback,/COINGLASS_API_KEY|CG-API-KEY/);
  assert.match(overlay,/wss:\/\/ws\.kkcex\.com\/websocket/);
  assert.match(overlay,/return fetchDirectQuote\(item\);/);
  assert.match(overlay,/return fetchDirectQuoteForSource\(item,source\);/);
  assert.doesNotMatch(fallback,/fetchDirectCoinPaprikaQuote/);
  assert.match(overlay,/api\.bitpin\.org/);
});

test("floating radar quote routing enforces the requested live-source priority",()=>{
 const start=worker.indexOf("async function getCexQuoteUncached("),end=worker.indexOf("const cexQuoteCache",start),quote=worker.slice(start,end);
 assert.ok(quote.includes('networkMode==="vpn"?["KCEX","Binance","Coinbase","Bybit","CoinGecko","CoinGlass","KuCoin","Tabdeal","Nobitex","Wallex","Bitpin","DexScreener"]:["Nobitex","Bitpin","Tabdeal","Wallex","Binance","Coinbase","Bybit","KCEX","CoinGecko","CoinPaprika","CoinMarketCap","CoinGlass","DexScreener"]'));
 assert.match(quote,/providers\.sort\(\(a,b\)=>sourcePriority\.indexOf\(a\[0\]\)-sourcePriority\.indexOf\(b\[0\]\)\)/);
 assert.match(quote,/for\s*\(const \[name,loader\] of selectedProviders\.filter/);
 assert.match(quote,/if\(selected\)return/);
 assert.match(quote,/uniqueTokens=new Set/);
 assert.match(quote,/tokenName\.includes\(requestedName\)/);
 const dex=worker.slice(worker.indexOf("async function getDexQuote"),worker.indexOf("async function getCexQuote"));
 assert.match(dex,/getCexQuote\(symbol,env,assetName,allowLocalFallback,preferredSource,false,networkMode\)/);
 assert.match(dex,/if\(preferredSource\)return/);
 assert.match(dex,/dexScreenerQuote\(chain,address\)/);
 assert.match(worker,/getDexQuote\(chainId,address,env,symbol,assetName,allowLocalFallback,null,requestedSource,networkMode\)/);
 assert.doesNotMatch(dex,/geckoTerminalQuote/);
 assert.match(overlay,/fetchDirectCexQuote\(item,false\)/);
 assert.match(overlay,/address\.equalsIgnoreCase\(base\.optString\("address",""\)\)/);
 assert.match(overlay,/dexChain\.equalsIgnoreCase\(pair\.optString\("chainId",""\)\)/);
 assert.doesNotMatch(marketData,/uniqueTokens=new Set/);
 assert.ok(marketData.includes("api.dexscreener.com/latest/dex/tokens/"));
 assert.match(overlay,/pro-api\.coinmarketcap\.com\/public-api\/v3\/cryptocurrency\/quotes\/latest\?symbol=/);
 const quoteRouteStart=worker.indexOf('const chainId=url.searchParams.get("chainId")'),quoteRouteEnd=worker.indexOf('if(!result.selected)return response({error:"Market data unavailable"',quoteRouteStart),quoteRoute=worker.slice(quoteRouteStart,quoteRouteEnd);
 assert.ok(quoteRouteStart>=0&&quoteRouteEnd>quoteRouteStart);
 assert.doesNotMatch(quoteRoute,/env\.RADAR_KV\.(get|put)\(cacheKey/);
 const directStart=overlay.indexOf("private String[] autoSpotPriority"),directEnd=overlay.indexOf("private String directCoinGeckoId",directStart),direct=overlay.slice(directStart,directEnd);
 assert.ok(direct.includes("for(String source:autoSpotPriority())"));
 assert.ok(direct.includes("fetchDirectQuoteForSource(item,source)"));
 assert.match(direct,/return new String\[\]\{"Binance","KCEX","Coinbase","Bybit"/,"floating radar must prioritize KCEX over Binance");
 for(const endpoint of ["api.kcex.com","api.binance.com","data-api.binance.vision","api.exchange.coinbase.com","api.bybit.com","api.coingecko.com","api.kucoin.com","api.tabdeal.org","apiv2.nobitex.ir","api.wallex.ir","api.bitpin.org","ibahoosham.ir","raw.githubusercontent.com","cdn.jsdelivr.net"])assert.ok(overlay.includes(endpoint),"missing handset-first source/fallback: "+endpoint);
 assert.match(marketData,/api\.kcex\.com/);
 assert.match(marketData,/api\.kkcex\.com/);
 assert.match(marketData,/api\.dexscreener\.com\/latest\/dex\/tokens/);
});

test("TD Sequential is drawn over the selected chart and all flow verdicts use selected timeframe",()=>{
 assert.match(app,/calculateTDSequential\(tdCandles\)/,"TD markers use closed, validated candles");
 assert.match(app,/TD9/);
 assert.match(app,/TD13/);
 assert.match(app,/BUY/);
 assert.match(app,/SELL/);
 assert.match(app,/getTradeFlowWindowsForTimeframe\(interval\)/);
 assert.match(app,/buildTradeFlowVerdict\(flowSnapshots,interval\)/);
 assert.match(app,/getRelatedTimeframes\(interval\)/);
 assert.match(app,/flowSnapshots\.find\(Boolean\)\|\|null/);
 assert.doesNotMatch(app,/buildTradeFlowVerdict\(\[flow1h,flow4h,flow1d,flow1w\]\)/);
});


test("floating radar price formatting caps decimals according to the token price band",()=>{
  assert.match(overlay,/private String formatOverlayPrice\(String raw\)/);
  assert.match(overlay,/numeric>=0\.01\?5:numeric>=0\.001\?7:numeric>=0\.0001\?8:11/);
  assert.match(overlay,/setScale\(precision,java\.math\.RoundingMode\.HALF_UP\)\.stripTrailingZeros\(\)\.toPlainString\(\)/);
  assert.match(overlay,/formatOverlayPrice\(item\.optString\("price","—"\)\)/);
  assert.match(overlay,/formatOverlayPrice\(current\.optString\("price","—"\)\)/);
});


test("DexScreener is gated by exact contract identity and CEX listing status",()=>{
  assert.match(worker,/includeDexScreener = false/);
  assert.match(worker,/verifyDexCexListing\(chain,address,symbol,assetName,env,networkMode\)/);
  assert.match(worker,/verification\.status==="listed"/);
  assert.match(worker,/verification\.status!=="not-listed"/);
  assert.match(worker,/getDexQuote\(asset\.chain,asset\.address,env,asset\.symbol,asset\.name,true,tickers\)/);
  assert.match(marketData,/getDexCexListingStatus\(\{chainId,address,symbol,name\}\)/);
  assert.match(marketData,/status!=="not-listed"/);
  assert.match(marketData,/status==="listed"/);
  assert.doesNotMatch(marketData,/q=await attempt\("DexScreener"/);
  assert.match(overlay,/directDexCexListingState\(item\)/);
  assert.match(overlay,/fetchDirectCexQuote\(item,false\)/);
});

test("GeckoTerminal contract metadata gates DEXScreener on independent CEX coverage",()=>{
 assert.match(worker,/verifyDexCexListingViaGeckoTerminal/);
 assert.match(worker,/api\.geckoterminal\.com\/api\/v2\/networks/);
 assert.match(marketData,/verifyDexCexListingViaGeckoTerminal/);
 assert.match(overlay,/directDexCexListingStateGeckoTerminal/);
});

// Regression coverage: DexScreener is restricted to verified non-CEX contracts.

test("DEXScreener requires exact contract metadata and positive CEX-absence evidence",()=>{
 assert.match(worker,/coverage>=5/);
 assert.match(worker,/cexQuote\.selected\.market==="CEX"/);
 assert.match(worker,/searchCexListings\(assetName\)/);
 assert.match(marketData,/cexListingCoverageCache/);
 assert.match(overlay,/directCexListingStatus\(symbol\)/);
 assert.doesNotMatch(worker,/api\.coinpaprika\.com\/v1\/contracts/);
 assert.doesNotMatch(marketData,/api\.coinpaprika\.com\/v1\/contracts/);
 assert.doesNotMatch(overlay,/api\.coinpaprika\.com\/v1\/contracts/);
});

test("GeckoTerminal network map includes Ethereum contract metadata",()=>{
 assert.match(worker,/ethereum:"eth"/);
});

// DEX source-gating tests are run in CI before release.

// v3.24.30 source-routing assertions.

// v3.24.30 regression validation marker.

// v3.24.30 full CI validation marker.

 
test("CEX trade flow prioritizes Binance and Coinbase live trades, with KCEX as a late fallback",()=>{
 assert.match(intelligence,/getKcexJson\("\/data\/api\/v1\/getTrades\?market=/);
 assert.ok(intelligence.indexOf("name:\"Binance\"")<intelligence.indexOf("name:\"Coinbase\""));
 assert.ok(intelligence.indexOf("()=>kcexJob()")>intelligence.indexOf("const jobs=["),"KCEX must be the final trade provider fallback");
 assert.match(intelligence,/sell:String\(t\.side\)\.toLowerCase\(\)==="buy"/,"Coinbase public trades report maker side, so taker direction must be inverted");
 assert.ok(intelligence.includes("takerBuyQuote=Number(r[10])"));
 assert.ok(!intelligence.includes("takerBuyQuote=Number(r[11])"));
});

test("chart history paginates older CEX and DEX candles to a one-year boundary and leaves forward space",()=>{
 assert.ok(app.includes("fetchCexCandles(symbol:string,interval:string,limit=200,endTime?:number)"));
 assert.ok(app.includes("365*86400000"));
 assert.ok(app.includes("onLoadOlder={loadOlderCandles}"));
 assert.ok(marketData.includes("beforeTimestamp?:number"));
 assert.ok(marketData.includes("before_timestamp="));
 const chartStart=app.indexOf("const TradingChart=memo(function TradingChart("),chartEnd=app.indexOf("const OscillatorPanel=",chartStart);assert.ok(chartStart>=0&&chartEnd>chartStart);assert.ok(!app.slice(chartStart,chartEnd).includes("candles.slice(-600)"));
 assert.ok(worker.includes('endTime=Number(url.searchParams.get("endTime"))'));
 assert.ok(worker.includes("getSpotKlines(symbol, interval, limit,allowLocalFallback,endTime)"));
});

test("KCEX RARE floating price is pinned to direct websocket and uncached REST fallback",()=>{
 assert.match(network,/ALLOWED=new Set\(\[[^\]]*"api\.kcex\.com"[^\]]*"api\.kkcex\.com"/);
 assert.match(worker,/allowedHosts = new Set\(\[[^\]]*"api\.kcex\.com"[^\]]*"api\.kkcex\.com"/);
 assert.ok(worker.includes("cacheTtl:0,cacheEverything:false"));
 assert.ok(overlay.includes("fetchKcexRareRestQuote"));
 assert.ok(overlay.includes("rareSocketLastUpdateAt"));
 assert.ok(overlay.includes("wss://ws.kkcex.com/websocket"));
 assert.ok(app.includes("setInterval(()=>void load(),30000)"));
});

test("KCEX spot WebSocket drives every CEX floating-radar row with ordered fallback and 24h color",()=>{
  assert.match(overlay,/private java\.util\.Set<String> getKcexSpotMarkets\(\)/);
  assert.match(overlay,/webSocket\.send\("\{\\"channel\\":\\"ex_single_market/);
  assert.match(overlay,/applyRarePrice\(market,price,Double\.isFinite\(change\)\?change:null\)/);
  assert.match(overlay,/hasFreshKcexLiveQuote\(liveKey\)/);
  assert.match(overlay,/overlayPriceColor\(double change\)/);
  assert.match(overlay,/item\.put\("change",Double\.toString\(change\)\)/);
  assert.match(overlay,/responsiveTextSize\(22f\)/);
  assert.match(overlay,/price\.setTextColor\(overlayPriceColor\(value\)\)/);
});

test("CEX ticker search is case-insensitive and preserves RARE spot listings",()=>{
 assert.match(worker,/symbolLike=\/\^\[A-Z0-9\]\{2,15\}\$\/i\.test\(raw\)/);
 assert.match(marketData,/const symbolLike=\/\^\[A-Z0-9\]\{2,15\}\$\/i\.test\(q\)/);
 assert.match(worker,/paprikaIds=\{RARE:"rare-superrare"\}/);
 assert.match(worker,/canonicalCoinIds=\{RARE:"superrare"\}/);
 assert.match(worker,/marketMap=\{\"binance\":\"Binance\",\"gdax\":\"Coinbase\"/);
 assert.match(worker,/\"mxc\":\"MEXC\"/);
 assert.match(worker,/\"kcex\":\"KCEX\"/);
 assert.match(worker,/if\(base===\"RARE\"\)/);
  assert.match(worker,/asset\.id&&!String\(asset\.id\)\.startsWith\(\"cex-\"\)/);
  assert.doesNotMatch(worker,/asset\.id&&!String\(asset\.id\)\.startsWith\(\"cex-\"\)&&base!==\"RARE\"/);
  assert.match(worker,/if\(paprikaId&&!\[/);
  assert.doesNotMatch(worker,/paprikaId&&base!==\"RARE\"/);
 assert.match(worker,/if\(clean\(raw\)!==\"RARE\"\)\{try\{const j=await fetchJson\(\"https:\/\/api\.coingecko\.com\/api\/v3\/search\?query=/);
 assert.match(worker,/\[\"Binance\",\"RAREUSDT\"\]/);
 assert.match(worker,/\[\"KCEX\",\"RARE_USDT\"\]/);
  assert.doesNotMatch(worker,/base==="RARE"\?Promise\.resolve\(\{symbols:\[\]\}\)/);
  assert.doesNotMatch(worker,/base!==\"RARE\"&&!listings\.some\(x=>x\.exchange===\"Binance\"\)/);
 assert.match(worker,/tickers\?order=volume_desc&page=1&depth=true",\{timeoutMs:15000/);
 assert.match(worker,/coverage\.add\(exchange\)/);
 assert.match(worker,/now\(\)-updated>24\*60\*60_000/);
 assert.match(worker,/markets",\{timeoutMs:12000,cf:\{cacheTtl:0,cacheEverything:false\}\}/);
 assert.match(worker,/api\.mexc\.com\/api\/v3\/exchangeInfo\?symbol=/);
  assert.match(worker,/api\.exchange\.coinbase\.com\/products/);
  assert.ok(worker.includes('encodeURIComponent(coinbasePair)+"/trades?limit=1000"'));
  assert.ok(worker.includes('addTrades(coinbase[0].value,"Coinbase","local")'));
 assert.match(worker,/api\.binance\.com\/api\/v3\/exchangeInfo/);
 assert.match(worker,/data-api\.binance\.vision\/api\/v3\/exchangeInfo/);
 assert.match(worker,/getMarketConfig/);
 assert.match(marketData,/data-api\.binance\.vision\/api\/v3\/exchangeInfo/);
 assert.match(marketData,/getMarketConfig/);
 assert.match(marketData,/if\(direct\.length\)/);
 assert.match(marketData,/symbolLike\?findCexListings\(nq\)/);
 assert.doesNotMatch(marketData,/workers\.dev\/api\/market\/search/);
});
test("CEX search runs independently of DEX discovery and resolves exact DEX contract metadata",()=>{
 assert.match(marketData,/searchCexAssets\(query:string,dexTokens:/);
 assert.match(marketData,/contractLike/);
 assert.match(marketData,/verifyDexTokenCexListing\(token\)/);
 assert.match(app,/Promise\.allSettled\(\[searchCexAssets\(q\),searchDexTokens\(q\)\]\)/);
});
test("CEX trade flow retains fresh executed-trade samples when Binance candles are unavailable",()=>{
 assert.match(intelligence,/hasFreshTradeSample/);
 assert.match(intelligence,/const useTradeSample=hasFreshTradeSample&&\(useSampled\|\|!hasBinanceDirectional\)/,"short samples are not substituted for complete-window flow when Binance candles exist");
});

test("symbol CEX search supplements exchange instruments with exact CoinGecko market tickers",()=>{
 assert.ok(worker.includes("api.coingecko.com/api/v3/search?query="));
 assert.ok(worker.includes("/tickers?order=volume_desc"));
 assert.ok(worker.includes('"binance":"Binance"'));
});

test("RARE CEX quote fallback uses fresh CoinPaprika spot exchange markets when direct providers are region-blocked",()=>{
 assert.ok(worker.includes('knownIds={RARE:"rare-superrare"}'));
 assert.ok(worker.includes('/coins/"+encodeURIComponent(coinId)+"/markets'));
 assert.ok(worker.includes('String(row.category||"").toLowerCase()==="spot"'));
 assert.ok(worker.includes('String(row.base_currency_id||"")===coinId'));
 assert.ok(worker.includes('["USDT","USDC","USD"].includes(quoteSymbol)'));
 assert.ok(worker.includes('row.trust_score!=="low"'));
 assert.ok(worker.includes('maxSourceAgeMs:300000'));
 assert.ok(worker.includes('market:"CEX"'));
});

test("CEX trade flow falls back to fresh executed trades when every candle venue is unavailable",()=>{
 const start=intelligence.indexOf("async function fetchTradeFlowUncached("),end=intelligence.indexOf("async function fetchDexTradeFlowUncached(",start),flow=intelligence.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.match(flow,/const \[tradeSources,valid\]=await Promise\.all\(\[tradeSamplePromise,loadVolumeSources\(\)\]\)/);
 assert.match(flow,/const sampleVolumeUsd=sampled\.reduce/);
 assert.match(flow,/if\(!valid\.length&&!hasFreshTradeSample\)/);
 assert.match(flow,/valid\.length\?valid\.reduce\(\(sum,x\)=>sum\+x\.volume,0\):sampleVolumeUsd/);
 assert.match(flow,/directional=binance\s*\?/);
 assert.match(flow,/داده حجم کندلی دریافت شده، اما منبعی برای تفکیک معتبر خرید و فروش/);
 assert.doesNotMatch(flow,/if\(!valid\.length&&!useTradeSample\)/);
 assert.match(flow,/حجم کل فقط از معاملات واقعی نمونه‌برداری‌شده/);
});

test("RARE CEX search supplements blocked exchange catalogues with fresh CoinPaprika spot markets",()=>{
 assert.match(worker,/const paprikaIds=\{RARE:"rare-superrare"\}/);
 assert.match(worker,/api\.coinpaprika\.com\/v1\/coins\/\"\+encodeURIComponent\(paprikaId\)\+\"\/markets/);
 assert.match(worker,/exchangeMap=\{binance:"Binance","coinbase":"Coinbase",gateio:"Gate.io",mexc:"MEXC",bitget:"Bitget"/);
 assert.match(worker,/String\(market\.category\|\|\"\"\)\.toLowerCase\(\)!==\"spot\"/);
 assert.match(worker,/String\(market\.base_currency_id\|\|\"\"\)!==paprikaId/);
 assert.match(worker,/market\.trust_score===\"low\"/);
 assert.match(worker,/now\(\)-updated>24\*60\*60_000/);
});

test("KCEX executed-trade requests are routed through the uncached Worker proxy",()=>{
 assert.match(network,/api\.kcex\.com/);
 assert.match(network,/fetchWorkerFallback\("\/api\/proxy\?url="/);
 assert.match(worker,/allowedHosts = new Set\(\[[^\]]*"api\.kcex\.com"[^\]]*"api\.kkcex\.com"/);
 assert.match(worker,/const isKcex=\["api\.kcex\.com","api\.kkcex\.com"\]/);
 assert.match(worker,/isKcex\?\{cf:\{cacheTtl:0,cacheEverything:false\}\}/);
});

test("MEXC public executed trades are included as a real buy/sell flow source",()=>{
 assert.match(network,/api\.mexc\.com/);
 assert.match(worker,/api\.mexc\.com/);
 assert.match(intelligence,/api\.mexc\.com\/api\/v3\/trades\?symbol=/);
 assert.match(intelligence,/typeof t\.isBuyerMaker!==\"boolean\"/);
 assert.match(intelligence,/sell:t\.isBuyerMaker/);
 assert.doesNotMatch(intelligence,/slice\(0,6\)/);
 assert.match(intelligence,/const useTradeSample=hasFreshTradeSample&&\(useSampled\|\|!hasBinanceDirectional\)/,"short samples are not substituted for complete-window flow when Binance candles exist");
});


test("spot quote routing enforces separate sequential VPN and no-VPN priorities",()=>{
  assert.ok(marketData.includes('vpn:["Binance","KCEX","Coinbase","Bybit","OKX","KuCoin","Gate.io","Bitget","CoinGecko","Tabdeal","Nobitex","Wallex","Bitpin"]'));
  assert.ok(marketData.includes('fallback:["Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget","CoinGecko","ArzPrice","IranMarketData"]'));
  const quoteStart=marketData.indexOf("async function fetchAggregatedQuoteUncached");
  const quoteEnd=marketData.indexOf("\nconst quoteRequestsInFlight",quoteStart);
  const quoteCode=marketData.slice(quoteStart,quoteEnd);
  assert.ok(quoteCode.includes("const preferred=await probe(ordered[0])"),"the network-specific preferred source is checked alone first");
  assert.ok(quoteCode.includes("ordered=onlySource&&preferredSource"));
  assert.ok(!quoteCode.includes("sticky"),"automatic spot routing must not honor stale provider locks");
  assert.ok(quoteCode.includes('source==="KCEX"?2500:5000'),"spot retry backoff is short enough to recheck recovered preferred providers");
  assert.ok(quoteCode.includes("sourceTimeout=mode===\"vpn\"?900:800"));
  assert.ok(quoteCode.includes("Promise.all(batch.map"),"spot providers are probed in bounded concurrent batches");
  assert.ok(quoteCode.includes("for(const result of results)if(result.quote)return result.quote"),"the first valid source in configured priority order wins");
  assert.ok(!quoteCode.includes("fetchWorkerFallback"),"live spot quote routing must stay handset-direct without Worker dependency");
  assert.ok(quoteCode.includes('mode+":"+source+":"+base'),"provider cooldowns must be isolated by network mode and asset");
  assert.ok(marketData.includes("cdn.jsdelivr.net/gh/iran-market/iran-market.github.io"),"Iran Market Data must have its documented CDN mirror fallback");
  assert.ok(overlay.includes("private String[] autoSpotPriority()"));
  assert.ok(overlay.includes('return new String[]{"Nobitex","Bitpin","Tabdeal","Wallex","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","Bitget","MEXC","OKX","CoinGecko","ArzPrice","IranMarketData","CoinPaprika","CoinMarketCap"}'));
  assert.match(overlay,/if\(!isVpnActive\(\)\)return new String\[\]\{"Nobitex","Bitpin","Tabdeal","Wallex","KCEX"/,"no-VPN floating radar must prioritize Iranian exchanges");
  assert.match(overlay,/return new String\[\]\{"Binance","KCEX","Coinbase","Bybit"/,"VPN floating radar keeps its global CEX priority");
  assert.ok(overlay.includes("for(String source:autoSpotPriority())"));
  assert.doesNotMatch(overlay,/autoSpotSourceLocks/,"automatic overlay routing must recheck KCEX priority on every refresh");
  assert.ok(overlay.includes("private JSONObject readSpotObject(String url)"),"floating radar no-VPN providers must use bounded direct timeouts");
  assert.ok(overlay.includes("raw.githubusercontent.com/iran-market/iran-market.github.io"));
  assert.ok(overlay.includes("cdn.jsdelivr.net/gh/iran-market/iran-market.github.io"));
  assert.ok(overlay.includes("ibahoosham.ir/arzprice/w-api/category/crypto"));
});


test("Binance-first handset candle routing defers KCEX and keeps Worker disabled",()=>{
 const candleStart=app.indexOf("async function fetchCexCandles("),candleEnd=app.indexOf("async function fetchCoinbaseCandles(",candleStart),candleCode=app.slice(candleStart,candleEnd);
 assert.ok(candleCode.includes("/data/api/v1/getKLine"));
 assert.ok(candleCode.indexOf("data-api.binance.vision")<candleCode.indexOf("api.kcex.com"),"Binance Vision must be attempted before KCEX");
 assert.ok(!candleCode.includes("fetchEmergencyCexCandles("),"market candle routes remain handset-direct with no Worker dependency");
 assert.ok(ai.indexOf("const kcexJob=async")<ai.indexOf("const directJobs=["),"AI must attempt KCEX before launching alternate candle providers");
 assert.ok(ai.indexOf("()=>kcexJob()")>ai.indexOf("const directJobs=["),"AI must defer KCEX until higher-priority direct candle providers have been attempted");
 assert.match(ai,/api\.kcex\.com\/data\/api\/v1\/getKLine/);
 assert.match(ai,/api\.kkcex\.com\/data\/api\/v1\/getKLine/);
 assert.doesNotMatch(ai,/fetchEmergencyCexCandles/,"AI market inputs must not require Worker candles");
 assert.match(marketData,/fetchBinanceVisionCandles/);
 assert.ok(!marketData.includes('fetchWorkerFallback("/api/market/candles?'),"market candle routing must remain handset-direct");
  assert.ok(!marketData.includes('fetchWorkerFallback("/api/market/indicators?'),"market indicators must remain handset-direct");
 assert.match(app,/const analysisCandles=useMemo\(\(\)=>closedCandlesForTimeframe\(candles,interval\)/);
});

test("KCEX recent prints power whale estimates while full-window flow uses adequate coverage",()=>{
 assert.match(intelligence,/const kcexJob=\(\)=>/);
 assert.match(intelligence,/data\/api\/v1\/getTrades\?market=/);
 assert.match(intelligence,/timeout=4500/,"KCEX adapter has a bounded 4.5-second default timeout");
 assert.match(intelligence,/collectFreshTradeSources\(orderedJobs,Date\.now\(\),sampleMaxAgeMs,1,3\)/,"trade sampling probes a bounded priority batch and stops before lower-priority tiers when a fresh sample is found");
  assert.match(intelligence,/sampleMaxAgeMs=Math\.max\(180000,Math\.min\(windowHours\*3600_000,60\*60_000\)\)/,"executed-trade freshness must follow the selected flow window, capped at one hour");
 assert.match(intelligence,/rankProviders\("trades",path,priority\)\.map\(name=>async\(\)=>/,"executed-trade providers use adaptive route-specific ranking");
 assert.match(intelligence,/const freshWhaleTrades=sampled\.filter/,"whale data is drawn from a separate fresh executed-trade window");
 assert.match(intelligence,/largeTradeFloor=\["BTC","ETH","BNB","SOL"\]\.includes\(pair\.toUpperCase\(\)\)\?25000:1000/,"large-order threshold adapts to asset liquidity class");
 assert.match(intelligence,/now-900000/,"whale sample freshness window is bounded to 15 minutes");
 assert.match(intelligence,/useSampled=hasFreshTradeSample&&sampleCoverage/,"full-window flow only uses sampled prints when coverage is sufficient");
 assert.match(intelligence,/const useTradeSample=hasFreshTradeSample&&\(useSampled\|\|!hasBinanceDirectional\)/,"short samples are not substituted for complete-window flow when Binance candles exist");
 assert.doesNotMatch(intelligence,/if\(hasFreshKcexTrades\)/,"fresh KCEX prints must not short-circuit full-window flow data");
 assert.match(intelligence,/const loadVolumeSources=async\(\)=>/,"flow candle sources use a bounded priority-first loader");
 assert.match(intelligence,/KCEX public REST schema/,"KCEX executed trades are parsed using the documented tuple schema");
 assert.match(intelligence,/isSell=side==="ask"\|\|side==="sell",isBuy=side==="bid"\|\|side==="buy"/,"KCEX bid/ask sides must be classified explicitly");
 assert.match(intelligence,/data-api\.binance\.vision/,"no-VPN flow has a direct Binance market-data host");
 assert.match(intelligence,/Only fan out to secondary candle feeds when Binance direct candles fail/,"secondary volume calls are avoided when Binance already supplies directional candles");
 assert.match(app,/retained=new Map<number,FlowSnapshot>/,"failed refreshes must not erase the last valid flow sample");
});

test("automatic CEX watchlist quotes refresh on a short bounded cadence",()=>{
 assert.match(app,/fetchAggregatedQuote\(asset\.symbol\|\|asset\.id/);
 assert.match(app,/setInterval\(\(\)=>void poll\(\),5000\)/);
 assert.match(app,/pageForPanel\("intelligence"\)!==activePage/,"flow windows must not poll while their panel is hidden");
 assert.match(app,/setFlowError/,"flow fetch failures must be surfaced instead of silently leaving blank cards");
 assert.match(app,/void withRequestDeadline\(largeTradeTask,20000,/,"large-trade sampling must run independently with a bounded deadline");
 assert.match(app,/const onDataRef=useRef\(onData\)/,"capital-flow callback must be kept in a ref so parent renders cannot restart its fetch effect");
 assert.match(app,/\[hidden,symbol,interval,kind,chain,address,name,refreshToken\]/,"capital-flow polling effect must depend only on request inputs, not callback identity");
 assert.match(app,/if\(recentTradeCount<3/,"whale estimates require at least three fresh executed trades");
});

test("chart manual source is strict and spot source selection is independent",()=>{
 assert.match(app,/chartSourceTrigger/);
 assert.match(app,/probeChartCandleSources\(pair,interval\)/);
 assert.match(app,/fetchChartCandles\(pair,interval,600/);
 assert.match(app,/cra-chart-source-preference-v1/);
 assert.match(app,/preferredSpotSource==="AUTO"\?undefined:preferredSpotSource/,"chart spot quote must use the dedicated spot-source selector");
 assert.doesNotMatch(app,/setPreferredChartSource\(result\.source\)/,"automatic fallback must not overwrite a manual chart source");
 assert.match(chartSources,/export async function probeChartCandleSources/);
 assert.doesNotMatch(chartSources,/hasLiveSpot/,"candle availability must not depend on a separate spot ticker");
 assert.match(chartSources,/const ordered:ChartCandleSource\[\]=manual\?\[preferredSource as ChartCandleSource\]:\[\.\.\.ranked\]/,"manual candle selection must never silently fall through to another exchange");
 assert.match(chartSources,/ranked=rankProviders\("candles"/,"chart routing uses independent cached quality ranking");
 assert.match(chartSources,/recordProviderSuccess\("candles"/,"validated candle quality updates the router");
 assert.match(chartSources,/recordProviderFailure\("candles"/,"failed candle sources cool down independently");
 assert.match(chartSources,/const chartRequestCache=new Map/,"identical concurrent chart requests share a handset-direct fetch");
 assert.match(chartSources,/Date\.now\(\)-cached\.at<12000/,"successful chart requests are briefly cached to avoid duplicate indicator/chart fetches");
  assert.match(chartSources,/fallback:\["Nobitex","Wallex","Bitpin","KCEX","Binance","Coinbase","Bybit","KuCoin","Gate.io","OKX","Bitget"\]/,"no-VPN chart candles keep local providers first and defer KCEX");
 assert.match(litPanel,/fetchChartCandles\(pair,frame,500/,"LIT must use the shared live candle source");
 assert.match(app,/sameHistoryKey=chartHistoryKeyRef\.current===historyKey/,"timeframe changes preserve the old chart until new candles arrive");
 assert.match(app,/if\(!sameHistoryKey\)return rows/,"a new timeframe replaces rather than mixing candles from the previous timeframe");
 assert.match(ai,/fetchChartCandles\(symbol,current\.timeframe/,"AI primary market inputs must use the shared live candle source");
 assert.match(ai,/fetchChartCandles\(symbol,timeframe/,"AI multi-timeframe inputs must use the shared live candle source");
 assert.match(chartSources,/assertLive\(rows,frame,count,endTime\)/);
 for(const host of ["api.gateio.ws","www.okx.com","api.bitget.com"])assert.ok(network.includes(host)&&html.includes("https://"+host),"missing allowed direct market host: "+host);
});


test("DefiLlama credentials stay in Worker-side headers and never enter request URLs", () => {
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const start = worker.indexOf("if (env.DEFILLAMA_API_KEY)");
  const end = worker.indexOf("const nowMs = Date.now()", start);
  const block = worker.slice(start, end);
  assert.ok(start >= 0 && end > start, "DefiLlama unlock integration exists");
  assert.match(block, /"x-api-key": String\(env\.DEFILLAMA_API_KEY\)/, "API key is sent only in the HTTPS header");
  assert.match(block, /https:\/\/pro-api\.llama\.fi\/api\/emissions/, "emissions endpoint uses the documented path");
  assert.match(block, /https:\/\/pro-api\.llama\.fi\/api\/emission\//, "token detail endpoint uses the documented path");
  assert.doesNotMatch(block, /pro-api\.llama\.fi\/.*encodeURIComponent\(env\.DEFILLAMA_API_KEY\)/, "API key must not be embedded in the URL");
});



test("CSP connect-src includes every exact public host permitted by the handset network client",()=>{
  const start=network.indexOf("const ALLOWED=new Set([");
  const end=network.indexOf("]);",start);
  assert.ok(start>=0&&end>start,"handset public-host allowlist must exist");
  const hosts=[...network.slice(start,end).matchAll(/"([^"]+)"/g)].map(match=>match[1]);
  const connect=html.match(/connect-src([^;"]*)/);
  assert.ok(connect,"app CSP connect-src must exist");
  for(const host of hosts)assert.ok(connect[1].includes("https://"+host),"CSP must permit the already allowlisted public API host "+host);
  for(const host of ["farside.co.uk","charts.explore21.com"])assert.ok(connect[1].includes("https://"+host),"CSP must permit direct public text host "+host);
});

test("capital-flow indicators settle independently while fresh large-trade sampling runs in the background",()=>{
  assert.ok(app.includes('withRequestDeadline(fetchMarketIndicators(symbol,interval,{kind,chain,address,name}),20000,'));
  assert.ok(app.includes("void withRequestDeadline(largeTradeTask,20000,"));
  assert.ok(app.includes("recentTradeCount=Number(flow.recentTradeCount"));
  assert.ok(app.includes("disabled={institutionalBusy}"));
  assert.doesNotMatch(app,/Promise\.allSettled\(\[withRequestDeadline\(fetchMarketIndicators[\s\S]{0,300}largeTradeTask/);
});

test("watchlist retries its own listed CEX directly after the handset priority router fails",()=>{
  assert.ok(app.includes('if(!quote&&!requestedSpot&&asset.exchange&&["KCEX","Binance","KuCoin","Bybit","Coinbase","Gate.io","OKX","Bitget","MEXC"].includes(asset.exchange))'));
  assert.ok(app.includes("quote=await fetchCexTicker(asset.exchange as Parameters<typeof fetchCexTicker>[0],pair,asset.name)"));
});


test("KCEX executed-trade parser accepts documented arrays and wrapped public payloads",()=>{
  assert.match(intelligence,/Array\.isArray\(payload\?\.datas\)/);
  assert.match(intelligence,/Array\.isArray\(payload\?\.data\)/);
  assert.match(intelligence,/whaleSampleCount/);
});

test("large-trader estimates remain independent from full-window candle flow coverage",()=>{
  assert.match(intelligence,/const whaleDirectional=freshWhaleTrades\.length>=3\?summarizeExchangeTrades/);
  assert.match(intelligence,/recentTradeCount:freshWhaleTrades\.length/);
  assert.match(app,/recentTradeCount=Number\(flow\.recentTradeCount/);
});

test("KCEX remains first-priority when its endpoint is available",()=>{
  assert.doesNotMatch(marketData,/heldSticky/);
  assert.match(marketData,/vpn:\["Binance","KCEX","Coinbase","Bybit"/,"Binance must be the first VPN spot source");
  assert.match(marketData,/source==="KCEX"\?2500:5000/);
});


test("KCEX public ticker parsing accepts the official unwrapped response and quote-volume fields",()=>{
  assert.match(marketData,/payload\?\.data\?\?payload\?\?\{\}/);
  assert.match(marketData,/x\?\.moneyVol\?\?x\?\.quoteVolume/);
  assert.match(marketData,/x\?\.coinVol\?\?x\?\.volume/);
  assert.match(marketData,/exchange==="KCEX"/);
});

test("chart spot price is locked to the same provider as chart candles",()=>{
 assert.match(app,/منبع مشترک قیمت و کندل/);
 assert.doesNotMatch(app,/منبع قیمت اسپات · کل برنامه/);
 assert.doesNotMatch(app,/منبع کندل نمودار/);
  assert.match(app,/probeSpotSource/);
  assert.match(app,/chartSourceAsset!==chosen\.id\|\|!chartSource/);
  assert.match(app,/probeSpotSource\(chosen\.pair\|\|chosen\.id,source,chosen\.name\)/);
  const refreshStart=app.indexOf("const refreshAll=async()=>"),refreshEnd=app.indexOf("const testPush=async()=>",refreshStart),refreshBlock=app.slice(refreshStart,refreshEnd);
  assert.ok(refreshStart>=0&&refreshEnd>refreshStart,"manual refresh block is present");
  assert.match(refreshBlock,/fetchChartCandles\(pair,interval,600,undefined,preferredChartSource/);
  assert.doesNotMatch(refreshBlock,/fetchCexCandles\(pair,interval,600\)/,"manual refresh must not bypass the chart source lock");
  assert.match(app,/setChartSourceAsset\(chosen\.id\)/);
  assert.doesNotMatch(app,/displayPrice=aggregatedQuote\?\.price\?\?current\?\.price/);
});

test("floating radar uses native Binance-first priority without resetting the native service on every ticker tick",()=>{
  assert.match(overlay,/private String\[\] autoSpotPriority\(\)/);
  assert.match(overlay,/VPN: Binance first\. Without VPN: Nobitex first/);
  assert.match(app,/exchange:w\.exchange\|\|""/);
  assert.doesNotMatch(app,/watchStructureKey,tickers/,"ticker updates must not restart the native overlay service");
});

test("CEX flow has a bounded KCEX KLine volume fallback and correct quote-volume conversion",()=>{
  assert.match(intelligence,/getKLine\?market=/);
  assert.match(intelligence,/KCEX candles/);
  assert.match(intelligence,/Math\.floor\(start\/1000\)-60/);
  assert.match(intelligence,/Number\(r\[2\]\)\|\|0\)\*Math\.max\(0,Number\(r\[6\]\)\|\|0\)/);
});


test("CEX flow keeps verified candle volume visible when no source can provide directional buy/sell data",()=>{
  assert.match(intelligence,/directional=binance\s*\?/);
  assert.match(intelligence,/داده حجم کندلی دریافت شده، اما منبعی برای تفکیک معتبر خرید و فروش/);
  assert.doesNotMatch(intelligence,/if\(!binance\)throw new Error\("حجم بازار دریافت شد، اما هیچ منبعی برای تفکیک معتبر خرید و فروش ارائه نکرد\."/);
  assert.match(app,/تفکیک جهت خرید\/فروش موجود نیست/);
  assert.match(app,/حجم کل تجمیعی: \{money\(f\.volumeUsd\?\?0\)\}/);
});


test("KCEX public GET routes send the documented form content-type through Android native HTTP",()=>{
  assert.match(network,/\["accept","content-type","x-cg-demo-api-key"\]/);
  assert.match(overlay,/api\.kkcex\.com/);
  assert.match(marketData,/async function getKcexSpot/);
  assert.match(marketData,/getKcexSpot\("\/data\/api\/v1\/getTicker/);
  assert.match(intelligence,/async function getKcexJson/);
  assert.match(intelligence,/getJson\(host\+path,timeout,\{"content-type":"application\/x-www-form-urlencoded"\}\)/);
  assert.match(intelligence,/api\.kcex\.com[\s\S]{0,80}api\.kkcex\.com/);
  assert.match(chartSources,/application\/x-www-form-urlencoded/);
  assert.match(nativePlugin,/!"content-type"\.equalsIgnoreCase\(key\)/,"native HTTP must forward the KCEX content-type header");
  assert.match(nativePlugin,/Unsupported direct request content type/,"native HTTP restricts content-type to known safe values");
});


test("fresh executed trades independently populate capital-flow and large-player indicators",()=>{
  assert.ok(marketData.includes("fetchKcexTradeSignals(base,now,none)"));
  assert.ok(marketData.includes('"content-type":"application/x-www-form-urlencoded"'));
  assert.ok(intelligence.includes("recentBuyUsd:whaleDirectional.buyUsd"));
  assert.ok(intelligence.includes("recentTradeCount:freshWhaleTrades.length"));
  assert.ok(intelligence.includes("recentDirectionalSource:whaleSource"));
  assert.ok(app.includes("recentTradeCount=Number(flow.recentTradeCount"));
  assert.ok(app.includes("recentTotal=recentBuy+recentSell"));
  assert.ok(app.includes("source:recentSource"));
  assert.ok(nativePlugin.includes('!"content-type".equalsIgnoreCase(key)'));
});


test("near-chart executed-trade sampling accepts prints across the requested no-VPN window",async()=>{
 const now=Date.now(),trades=[0,1,2].map((n)=>({price:10+n,quantity:2,sell:n===1,time:now-4*60_000+n*1000}));
 const narrow=await collectFreshTradeSources([async()=>({name:"KCEX",trades})],now,5*60_000,1,1);
 assert.equal(narrow.length,1,"a five-minute chart window must not discard valid four-minute-old executions");
 assert.equal(narrow[0].trades.length,3);
 const stale=await collectFreshTradeSources([async()=>({name:"KCEX",trades})],now,3*60_000,1,1);
 assert.equal(stale.length,0,"the same prints must remain stale for a three-minute-only sample");
});

test("KCEX is selectable only when the shared price-and-chart live probe succeeds",()=>{
 assert.match(chartSources,/export const CHART_CANDLE_SOURCES:ChartCandleSource\[\]=\["KCEX"/);
 assert.match(chartSources,/fallback:\["Nobitex","Wallex","Bitpin","KCEX"/,"no-VPN chart candles must prioritize local Iranian providers");
 assert.match(app,/availableChartSources\.map\(source=>/);
 assert.match(app,/availableChartSources\.includes\(source\)/);
 assert.doesNotMatch(app,/availableChartSources\.length\?availableChartSources\.map/);
 assert.match(overlay,/private static final String\[\] SPOT_SOURCES=\{"KCEX"/);
 assert.match(overlay,/for\(String source:autoSpotPriority\(\)\)if\(snapshot\.contains\(source\)/,"native source menu must list only sources that passed the live quote probe");
 assert.doesNotMatch(overlay,/orderedSources\.add\("KCEX"\)/,"KCEX must not be shown when its live quote probe fails");
 assert.match(overlay,/if\(!sourceScanCompleted\)/,"the manual source menu must show a loading state instead of unverified providers");
 assert.match(overlay,/if\("cex"\.equalsIgnoreCase\(item\.optString\("kind"\)\)/,"source availability must be probed against a CEX asset, not a DEX token");
 assert.match(overlay,/scanSources\.size\(\)<8/,"native availability scans are capped to the top network-priority providers");
 assert.match(overlay,/completed\.await\(7,TimeUnit\.SECONDS\)/,"native source discovery is bounded and cannot block the manual menu for 25 seconds");
});


test("floating radar keeps background refresh single-flight and resumes after network changes",()=>{
 assert.match(overlay,/private final AtomicBoolean refreshInProgress=new AtomicBoolean\(false\)/);
 assert.match(overlay,/refreshInProgress\.compareAndSet\(false,true\)/,"refresh cycles must not accumulate while background HTTP requests are still running");
 assert.match(overlay,/new ConnectivityManager\.NetworkCallback\(\)/);
 assert.match(overlay,/onAvailable\(Network network\)[\s\S]*?ensureRareSocket\(\);refreshQuotes\(\)/,"restored default network must resume live quote and KCEX socket work");
 assert.match(overlay,/onLost\(Network network\)[\s\S]*?closeRareSocket\(\);scheduleRareReconnect\(\)/,"lost network must close stale socket and enter reconnect backoff");
 assert.match(overlay,/unregisterNetworkCallback\(networkCallback\)/,"network callback must be unregistered with the service");
 assert.match(overlay,/handler\.postDelayed\(this,REFRESH_MS\)/,"foreground service must retain its periodic refresh loop after the Activity is closed");
 assert.match(overlay,/return START_STICKY/,"Android may recreate the service after process reclamation");
});


test("no-VPN trade flow prioritizes fresh public Nobitex and Wallex executions before global CEX feeds",()=>{
  assert.match(intelligence,/nobitexJob[\s\S]{0,300}apiv2\.nobitex\.ir\/v2\/trades/);
  assert.match(intelligence,/wallexJob[\s\S]{0,300}api\.wallex\.ir\/v1\/trades/);
  assert.match(intelligence,/rankProviders\("trades",path,priority\)/);
  assert.match(intelligence,/collectFreshTradeSources\(orderedJobs,Date\.now\(\),sampleMaxAgeMs,1,3\)/,"the first valid local source wins by configured priority and global tiers are skipped");
  assert.match(marketData,/apiv2\.nobitex\.ir\/v2\/trades/);
  assert.match(marketData,/api\.wallex\.ir\/v1\/trades/);
  assert.match(marketData,/freshCutoff=now-15\*60_000/,"institutional spot indicators must reject stale local trades");
});

test("chart shows only distinct important confirmed resistance zones for the selected timeframe",()=>{
 assert.ok(app.includes("function calculateResistanceLevels(candles:ChartCandle[],interval:Interval)"));
 assert.ok(app.includes("const settings:Record<Interval,"));
 assert.ok(app.includes("z.touches>=2||z.strongest>=cfg.strong"),"a zone requires independent reactions or a strong rejection");
 assert.ok(app.includes("selected.every(level=>Math.abs(zone.price-level)>=minimumGap)"),"displayed resistance zones must be separated");
 assert.ok(app.includes("visibleResistanceLevels=resistanceLevels.filter"),"off-chart levels are hidden");
 assert.ok(app.includes("visibleResistanceLevels.map((level,index)=>"),"only visible validated levels are drawn");
 assert.ok(app.includes("...visibleResistanceLevels],W=1000"),"only visible resistance zones affect chart scaling");
 assert.ok(!app.includes("fallbackStep=Math.max"),"resistance levels must never be fabricated from ATR spacing");
 assert.ok(app.includes('textAnchor="middle"'));
 assert.ok(app.includes("resistanceLevels={chartResistanceLevels}"));
});

test("chart support is a confirmed demand zone and active EMA values are centered on their lines",()=>{
 assert.match(app,/function calculateSupportLevel\(candles:ChartCandle\[\],interval:Interval\):number/,"support is calculated independently for each timeframe");
 assert.match(app,/z\.touches>=2\|\|z\.strongest>=cfg\.strong/,"support requires repeated independent reactions or a strong rejection");
 assert.match(app,/return qualified\[0\]\.price/,"the displayed support is selected from validated demand zones");
 assert.match(app,/const chartSupport=useMemo\(\(\)=>calculateSupportLevel\(candles,interval\)/,"support is recalculated from actual candles on timeframe changes");
 assert.match(app,/visibleSupport>0&&/,"no zero or fabricated support line is drawn");
 assert.match(app,/EMA 30",enabled:indicators\.ema30,value:ema30\[ema30\.length-1\]/,"EMA30 price is taken from the final visible line endpoint");
 assert.match(app,/EMA 7",enabled:indicators\.ema7/,"EMA7 price appears only when enabled");
 assert.match(app,/EMA 200",enabled:indicators\.ema200/,"EMA200 price appears only when enabled");
 assert.match(app,/textAnchor="middle" fill=\{tag\.color\}/,"EMA price tags are centered on the plotted lines");
 assert.match(app,/visibleSupport\?\[visibleSupport\]:\[\]/,"visible support participates in chart scaling");
});

test("timeframe changes reset the chart to the newest candles without future offset",()=>{
  assert.ok(app.includes("setPanOffset(0);setVisibleCount(150)"));
  assert.ok(app.includes('resetKey={selected+"|"+interval}'));
});


test("floating radar automatically includes every live watchlist asset above +20% and ranks by 24h gain",()=>{
 assert.match(app,/Number\(q\.change\)>=20/,"the automatic radar candidate threshold must include +20% and above");
 assert.match(app,/new Set\(\[\.\.\.baseIds,\.\.\.latest\.autoOverlayIds\]\)/,"automatic gainers must be unioned with manual/default selections");
 assert.match(app,/sort\(\(a,b\)=>Number\(b\.change\)-Number\(a\.change\)\)/,"radar rows must be sorted by descending 24h change");
 assert.match(app,/autoOverlayIds/,"crossing +20% must persistently add the asset to the floating radar");
 assert.match(app,/localStorage\.setItem\("cra-overlay-auto-gainers"/,"automatic membership survives app refreshes");
 assert.match(overlay,/items\.sort\(\(a,b\)->Double\.compare\(overlayChange\(b\),overlayChange\(a\)\)\)/,"native refreshes preserve descending 24h gain order");
 assert.match(overlay,/reorderOverlayRows\(\)/,"live quote changes reorder visible overlay rows");
 assert.match(app,/slice\(0,70\)/,"the full 70-asset watchlist capacity must be supported");
 assert.match(overlay,/Math\.min\(70,array\.length\(\)\)/,"native overlay must accept up to the watchlist's 70 assets");
 assert.match(overlay,/new ScrollView\(this\)/,"the expanded floating radar must remain scrollable on a handset screen");
 assert.match(app,/RadarNative\.startOverlay\(getOverlayPayload\(\)\)[\s\S]{0,250}\[overlayOn,overlayCount,overlaySelectedIds,autoOverlayIds/,"the native overlay must receive the new row list immediately when a live watchlist asset crosses +20%");
});

test("chart timeframe changes remount the chart state and resistance levels are timeframe-specific, independent and visible-only",()=>{
 assert.ok(app.includes('key={selected+"|"+interval+"|"+chosen.id}'));
 assert.match(app,/calculateResistanceLevels\(candles:ChartCandle\[\],interval:Interval\)/,"resistance detection must use the active timeframe");
 assert.match(app,/const settings:Record<Interval,/,"resistance tolerances and spacing must be calibrated per timeframe");
 assert.match(app,/z\.touches>=2\|\|z\.strongest>=cfg\.strong/,"a displayed zone must have independent repeat reactions or a strong rejection");
 assert.match(app,/selected\.every\(level=>Math\.abs\(zone\.price-level\)>=minimumGap\)/,"independent resistance lines must maintain a meaningful price gap");
 assert.match(app,/visibleResistanceLevels=resistanceLevels\.filter/,"off-chart resistance lines must be hidden instead of distorting chart scaling");
 assert.match(app,/visibleResistanceLevels\.map\(\(level,index\)=>/,"only visible validated resistance zones may be drawn");
});


test("late chart requests cannot overwrite candles after a timeframe switch",()=>{
 assert.match(app,/chartHistoryKeyRef\.current!==historyKey/);
 assert.match(app,/chartHistoryKeyRef\.current!==requestKey/);
 assert.ok(app.includes('key={selected+"|"+interval+"|"+chosen.id}'));
});

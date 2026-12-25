import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const network = read("../src/network.ts");
const worker = read("../cloudflare/worker.js");
const app = read("../src/App.tsx");
const css = read("../src/style.css");
const marketData = read("../src/marketData.ts");
const research = read("../src/research.ts");
const market = read("../src/market.ts");
const intelligence = read("../src/intelligence.ts");
const html = read("../index.html");
const overlay = read("../android-native/TickerOverlayService.java");
const aiPanel = read("../src/AIAnalystPanel.tsx");

test("public market data uses Cloudflare proxy first and direct fallback second", () => {
  assert.match(network, /const proxy=async/);
  assert.match(network, /else\{\s*try\{return await proxy\(\);\}catch\(error\)\{proxyError=error;\}\s*try\{return await direct\(\);\}/);
  assert.match(network, /AbortSignal\.timeout\(11000\)/);
  assert.match(network, /api\.blockchaincenter\.net/);
  assert.match(network, /api\.alternative\.me/);
  assert.match(worker, /api\.coinmarketcap\.com/);
  assert.match(worker, /api\.blockchaincenter\.net/);
  assert.match(worker, /api\.alternative\.me/);
  assert.match(html, /https:\/\/api\.alternative\.me/);
  assert.match(html, /https:\/\/api\.coinmarketcap\.com/);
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

test("global market metrics use the shared proxy-aware fetcher", () => {
  assert.match(app, /fetchMarket\("https:\/\/api\.coingecko\.com\/api\/v3\/global"/);
  assert.match(app, /fetchMarket\("https:\/\/api\.coinpaprika\.com\/v1\/global"/);
  assert.match(app, /fetchMarket\("https:\/\/api\.alternative\.me\/fng/);
  assert.match(app, /fetchMarket\("https:\/\/api\.blockchaincenter\.net/);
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
  assert.match(app, /api\/market\/quote\?symbol=/);
});
test("automatic summary notification controls are rendered only once", () => {
  assert.equal((app.match(/اعلان خودکار/g) || []).length, 1);
  assert.doesNotMatch(app, /summaryControlsInline/);
});


const wrangler = read("../wrangler.toml");

test("rate limiting fails closed when the Durable Object is unavailable", () => {
  assert.match(worker, /async function rateLimitGuard/);
  assert.match(worker, /rate limiting service temporarily unavailable; retry shortly/);
  assert.match(worker, /\},503\)/);
  assert.doesNotMatch(worker, /if\s*\(!await allowRateLimit/);
  assert.doesNotMatch(worker, /allowRateLimit\([^\n]+\) === false/);
});

test("notification fan-out is queue-backed, bounded, and retryable", () => {
  assert.match(worker, /async function processNotificationDevice/);
  assert.match(worker, /env\.NOTIFICATION_QUEUE\.sendBatch\(messages\)/);
  assert.match(worker, /const concurrency=Math\.min\(5,messages\.length\)/);
  assert.match(worker, /message\.retry\(\{delaySeconds:30\}\)/);
  assert.match(worker, /message\.ack\(\)/);
  assert.match(wrangler, /binding = "NOTIFICATION_QUEUE"/);
  assert.match(wrangler, /dead_letter_queue = "crypto-radar-notifications-dlq"/);
  assert.match(wrangler, /max_concurrency = 10/);
});

test("app and worker release version are aligned", () => {
  assert.match(app, /const APP_VERSION="3[.]24[.]18"/);
  assert.doesNotMatch(app, /درصد تغییر ۲۴ساعته/);
  assert.match(app, /smartFlowTitle/);
  assert.match(app, /smartFlowMain/);
  assert.match(css, /\.alertRulesGrid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.compactFlow>small/);
  assert.match(css, /\.panelHead \.panelMove/);
  assert.match(worker, /version:\s*"3\.24\.18"/);
});


test("device registry Durable Objects remove per-minute KV list quota dependence", () => {
  assert.match(worker, /export class DeviceRegistryDurableObject/);
  assert.match(worker, /async function backfillDeviceRegistry/);
  assert.match(worker, /await registerDeviceIds\(env,\[id\]\)/);
  const scheduled=worker.slice(worker.indexOf("  async scheduled(_event, env)"),worker.indexOf("  async queue(batch, env)"));
  assert.match(scheduled,/await backfillDeviceRegistry\(env\)/);
  assert.match(scheduled,/DEVICE_REGISTRY/);
  assert.doesNotMatch(scheduled,/RADAR_KV\.list/);
  assert.match(wrangler,/name = "DEVICE_REGISTRY"/);
  assert.match(wrangler,/tag = "v2-device-registry"/);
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
  assert.match(worker, /getDerivativesPositioning/);
  assert.match(worker, /networkMode/);
  assert.match(network, /getNetworkMode/);
  assert.match(marketData, /api\/market\/indicators/);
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

test("floating radar centers a larger bold yellow price between symbol and percentage", () => {
  assert.match(overlay, /price\.setTextColor\(0xFFFFD54A\)/);
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(16f\)\)/);
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(21f\)\)/);
  assert.match(overlay, /boolean twoLineLayout=items\.size\(\)<=8/);
  assert.match(overlay, /REFRESH_MS=15_000L/);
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
  assert.match(overlay, /rowsContainer\.setOnTouchListener\(dragTouchListener\)/);
  assert.match(overlay, /responsiveTextSize\(float base\)/);
});

test("Market Pulse long symbols wrap with typography reduced by twenty percent",()=>{assert.match(css,/\.marketPulseItem \.marketPulseSymbol\{font-size:8px!important/);assert.match(css,/overflow-wrap:anywhere/);assert.match(css,/\.marketPulseItem span:not\(\.marketPulseSymbol\)\{font-size:9\.6px!important\}/);});

test("live CEX flow splits actual taker buys and sells across four exchange trade feeds", () => {
  assert.match(intelligence, /api\.binance\.com\/api\/v3\/aggTrades/);
  assert.match(intelligence, /api\.exchange\.coinbase\.com\/products\/.*\/trades/);
  assert.match(intelligence, /api\.kucoin\.com\/api\/v1\/market\/histories/);
  assert.match(intelligence, /api\.bybit\.com\/v5\/market\/recent-trade/);
  assert.match(intelligence, /www\.okx\.com\/api\/v5\/market\/trades/);
  assert.match(intelligence, /api\.gateio\.ws\/api\/v4\/spot\/trades/);
  assert.match(intelligence, /Number\(r\[11\]\)/);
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
  assert.match(overlay, /0xFF55DDF7/);
  assert.match(overlay, /0xFFFF4B5D/);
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
  assert.match(overlay, /getChildAt\(2\)/);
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
  for(const key of ["etfFlow","longTermHolders","whales","spotDemand","orderBookImbalance","fundingRate","openInterest","longShortRatio"])assert.match(app,new RegExp("institutionalIndicators\\?\\."+key));
  assert.ok(worker.includes("fundingRate:fundingMetric,openInterest:oiMetric,longShortRatio:ratioMetric"));
  assert.match(app,/data-indicator-count="8"/);
  assert.match(worker,/orderBookImbalance=indicatorRow\(flow\.depthScore/);
  assert.match(worker,/جریان کیف‌پول هوشمند در دسترس نیست/);
  assert.match(worker,/globalLongShortAccountRatio/);
  assert.match(worker,/openInterestHist/);
  assert.match(worker,/priceRows\.length<2/);
});

test("RARE floating quote is pinned to the KCEX RARE/USDT spot market and tolerates optional stale metadata",()=>{
  assert.match(app,/kcexRare\?"—"/);
  assert.match(app,/exchange:kcexRare\?"KCEX"/);
  assert.match(overlay,/source=KCEX/);
  assert.match(overlay,/fetchKcexSpotQuote/);
  assert.ok(overlay.includes("https://api.coingecko.com/api/v3/exchanges/kcex/tickers?coin_ids=superrare"));
  assert.ok(worker.includes("https://api.coingecko.com/api/v3/exchanges/kcex/tickers?coin_ids=superrare"));
  assert.ok(worker.includes('preferredSource==="KCEX"'));
  assert.ok(worker.includes('identifier==="kcex"'));
  assert.match(overlay,/row\.optBoolean\("is_stale",false\)/);
  assert.doesNotMatch(overlay,/!row\.has\("is_stale"\)/);
});

test("up to eight floating radar assets use a larger bold centered second price line",()=>{
  assert.match(overlay,/boolean twoLineLayout=items\.size\(\)<=8/);
  assert.match(overlay,/row\.setOrientation\(twoLineLayout\?LinearLayout\.VERTICAL:LinearLayout\.HORIZONTAL\)/);
  assert.match(overlay,/price\.setGravity\(Gravity\.CENTER\)/);
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(21f\)\)/);
});
 
test("capital flow indicators remain visible with their source even when a metric is temporarily unavailable",()=>{
  assert.match(app,/metric\?\.source\|\|\(institutionalBusy\?/);
  assert.match(app,/داده ناکافی/);
  assert.doesNotMatch(app,/if\(!metric\|\|metric\.score===null\)return null/);
  assert.doesNotMatch(app,/institutionalIndicatorNote/);
  assert.doesNotMatch(app,/آخرین دریافت:/);
});


test("large-trade and smart-money labels never misrepresent order-flow proxies as identified wallets",()=>{
 assert.match(app,/whales\?\.source\?\.includes\("Nansen"\)\?"جریان نهنگ‌ها":"معاملات درشت"/);
 assert.match(worker,/جریان کیف‌پول هوشمند در دسترس نیست/);
 assert.match(app,/عدم‌تعادل عمق سفارش/);
});


test("floating radar polls more frequently, sorts by 24-hour gain, and keeps KCEX stale prices visible",()=>{
 assert.match(overlay,/REFRESH_MS=15_000L/);
 assert.match(overlay,/sortItemsByChange\(\)/);
 assert.match(overlay,/items\.sort\(\(a,b\)->Double\.compare\(b\.optDouble\("change",0\),a\.optDouble\("change",0\)\)\)/);
 assert.match(overlay,/Cache-Control.*no-cache, no-store/);
 assert.match(overlay,/row\.optBoolean\("is_stale",false\)/);
 assert.doesNotMatch(overlay,/last_traded_at/);
});

test("price alerts omit the 24-hour change label and render two assets per row",()=>{
 assert.doesNotMatch(app,/r\.kind==="price"\?"قیمت":"تغییر ۲۴ساعته"/);
 assert.match(app,/className="alertRulesGrid"/);
 assert.match(css,/\.alertRulesGrid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("panel resize controls adjust width and flow cards put sources last",()=>{
 assert.match(app,/resizePanel\(id,"width",-5\)/);
 assert.match(app,/resizePanel\(id,"width",5\)/);
 assert.match(css,/\.flowGrid \.compactFlow>small\{order:3/);
 assert.match(css,/\.smartFlowRow>small\{padding-top:5px;border-top/);
});

test("KCEX RARE overlay uses the official live WebSocket and responds to application heartbeats",()=>{
 assert.match(overlay,/wss:\/\/ws\.kkcex\.com\/websocket/);
 assert.match(overlay,/ex_single_market/);
 assert.match(overlay,/rare_usdt/);
 assert.match(overlay,/GZIPInputStream/);
 assert.match(overlay,/Base64\.decode/);
 assert.match(overlay,/new JSONObject\(\)\.put\("pong"/);
 assert.match(overlay,/onKcexSocketLost/);
 assert.match(overlay,/kcexSocketConnected/);
 assert.match(overlay,/updateExistingRows\(\)/);
 assert.match(overlay,/setTag\("price"\)/);
 assert.match(overlay,/sans-serif-black/);
 assert.match(read("../scripts/prepare-android-native.sh"),/com\.squareup\.okhttp3:okhttp:4\.12\.0/);
 assert.doesNotMatch(app,/setInterval\(sync,15000\)/);
});
test("institutional indicators display title, source with primary value, and score/footer in separate rows",()=>{
 assert.match(app,/className="institutionalTitle"/);
 assert.match(app,/className="institutionalMain"/);
 assert.match(app,/className=\{"institutionalMeta/);
 assert.match(css,/\.institutionalMain/);
 assert.match(css,/\.institutionalMeta/);
});
test("floating radar price uses the increased 16sp single-line and 21sp two-line bold type",()=>{
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(16f\)\)/);
  assert.match(overlay, /price\.setTextSize\(responsiveTextSize\(21f\)\)/);
 assert.match(overlay,/sans-serif-black/);
});

test("AI fallback uses the current documented DeepSeek V4.1 Flash model while Gemini stays first",()=>{
 assert.match(worker,/env\.GEMINI_MODEL\|\|"gemini-3\.8-flash"/);
 assert.ok(worker.indexOf("if (env.GEMINI_API_KEY)")<worker.indexOf("if (env.GROQ_API_KEY)"));
 assert.match(worker,/@cf\/deepseek-ai\/deepseek-v4\.1-flash-1214/);
 assert.doesNotMatch(worker,/@cf\/deepseek-ai\/deepseek-v4\.1-flash-1017/);
 assert.match(worker,/aiEngineVersion:"3\.24\.18"/);
});

test("AI analysis refuses stale quote timestamps as well as stale candles",()=>{
 assert.match(aiPanel,/quoteReceivedAt>0/);
 assert.match(aiPanel,/quoteAge<=90000/);
 assert.match(aiPanel,/sourceAge<=120000/);
 assert.match(aiPanel,/quoteTime=quoteSourceTime\|\|quoteReceivedAt/);
 assert.match(app,/quoteReceivedAt=\{aggregatedQuote\?\.receivedAt/);
 assert.match(worker,/const staleQuote=/);
 assert.match(worker,/marketData\.quoteTime/);
 assert.match(research,/quoteTime:Number\(data\.marketData\.quoteTime\)/);
});

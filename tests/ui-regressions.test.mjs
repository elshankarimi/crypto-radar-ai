import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../src/App.tsx");
const css = read("../src/style.css");
const html = read("../index.html");
const logo = read("../public/icon.svg");
const lit = read("../src/LitAnalysisPanel.tsx");
const marketData = read("../src/marketData.ts");
const intelligence = read("../src/intelligence.ts");
const litPanel = read("../src/LitAnalysisPanel.tsx");
const prep = read("../scripts/prepare-android-native.sh");
const overlay = read("../android-native/TickerOverlayService.java");
const native = read("../android-native/RadarNativePlugin.java");
const td = read("../src/tdSequential.ts");
const analysis = read("../src/analysis.ts");
const forecast = read("../src/forecast.ts");

test("Altcoin Season API is allowed by the app CSP and proxy", () => {
  assert.match(html, /https:\/\/api\.blockchaincenter\.net/);
  assert.match(app, /fetchMarketDirect\("https:\/\/api\.blockchaincenter\.net/);
});

test("market tickers use normalized continuous loop offsets and recover from pointer cancellation", () => {
  assert.match(app, /offset=\(\(offset%loopWidth\)\+loopWidth\)%loopWidth/);
  assert.match(app, /onPointerCancel=/);
  assert.match(app, /onLostPointerCapture=/);
  assert.match(app, /marketMetricsViewport" dir="ltr"/);
  assert.match(css, /\.marketPulseStrip\{direction:ltr!important/);
  assert.match(app, /\[0,1,2\]\.map\(copy=>/);
});

test("unlock token symbols receive deterministic color classes", () => {
  assert.match(app, /function unlockTokenTone\(symbol:string\)/);
  assert.match(app, /unlockTokenName "\+unlockTokenTone\(e\.symbol\)/);
  for (const tone of ["emerald", "cyan", "violet", "amber", "rose", "blue"]) {
    assert.match(css, new RegExp("token-tone-" + tone));
  }
});

test("professional animated crypto radar logo is used in app and Android", () => {
  assert.match(logo, /animateTransform/);
  assert.match(logo, /id="frame"/);
  assert.match(logo, /id="radarSweep"/);
  assert.match(app, /brandMark"><img src="\/icon\.svg"/);
  assert.match(css, /\.brandMark img\{[^}]*width:100%;height:100%;object-fit:cover/);
  assert.match(css, /@keyframes brand-glow/);
  assert.match(prep, /mipmap-anydpi-v26\/ic_launcher_cr_ai\.xml/);
  assert.match(prep, /ic_launcher_cr_ai_foreground\.png/);
  assert.match(prep, /launcher-icon\.webp\.b64/);
  assert.match(prep, /base64 --decode/);
  assert.match(prep, /for density, size in/);
  assert.match(prep, /ic_launcher_cr_ai_art/);
});

test("page swipe navigation follows the user-reordered page sequence",()=>{
  assert.match(app,/const index=pageOrder\.indexOf\(activePage\);navigatePage\(pageOrder\[/);
  assert.doesNotMatch(app,/navigatePage\(APP_PAGES\[\(index/);
});

test("panel movement controls are available only after a two-second hold and width buttons are removed",()=>{
  assert.match(app,/setTimeout\(\(\)=>setReorderPanel\(id\|\|null\),2000\)/);
  assert.match(app,/transferPanel\(reorderPanel\)/);
  assert.doesNotMatch(app,/title="انتقال بخش به بالا"/);
  assert.doesNotMatch(app,/title="پهن‌تر کردن بخش"/);
  assert.doesNotMatch(app,/title="باریک‌تر کردن بخش"/);
});

test("floating radar theme choices persist and sync to the native overlay",()=>{
  assert.match(app,/cra-overlay-color/);
  assert.match(app,/colorIndex:latest\.overlayColorIndex/);
  assert.match(app,/overlayThemeOptions/);
});

test("market pulse uses regular-weight token names and percentages", () => {
  assert.ok(app.includes('<span className="marketPulseSymbol">{asset.symbol}</span><span className={change==null?"muted":change>=0?"up":"down"}>'));
  assert.ok(css.includes(".marketPulseSymbol{font-size:10px;font-weight:400;"));
  assert.ok(css.includes(".marketPulseItem span:not(.marketPulseSymbol){grid-column:2;grid-row:1;font-size:12px;font-weight:400;"));
});


test("oscillator and capital-flow panels contain no explanatory values or source labels",()=>{const start=app.indexOf("const OscillatorPanel=memo(function OscillatorPanel"),end=app.indexOf("const CapitalFlowPanel=memo(function CapitalFlowPanel",start),panel=app.slice(start,end);assert.ok(start>=0&&end>start);assert.doesNotMatch(panel,/institutionalSource|در حال دریافت داده|منبع داده در دسترس نیست|اشباع خرید|اشباع فروش|خط حمایت متحرک|هیستوگرام/);assert.match(panel,/روبه بالا/);assert.match(panel,/اصلاحی/);});

test("price alerts render in a persistent two-column grid",()=>{
  assert.match(app,/className="alertRulesGrid">\{rules\.map\(r=>/);
  assert.match(app,/className="alertItem alertRuleItem"/);
  assert.match(css,/\.alertRulesGrid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("the primary verdict fuses independent technical, capital-flow, trade-flow and LIT evidence",()=>{
  assert.match(app,/fuseMarketVerdicts\(\[mainChartEvidence,oscillatorEvidence,tdEvidence,leadingEvidence,capitalFlowEvidence,tradeFlowEvidence,litEvidence\]\)/);
  assert.match(app,/حکم اصلی تجمیعی/);
  assert.match(app,/حکم جریان معاملات/);
  assert.match(app,/حکم جریان سرمایه و رفتار بازیگران بزرگ/);
  assert.match(css,/\.aggregateVerdictHero/);
});

test("LIT evidence remains available to the aggregate verdict without opening its panel",()=>{
  assert.match(lit,/const frames:Frame\[\]=getRelatedTimeframes\(props\.timeframe\)/);
  assert.doesNotMatch(lit,/if\(props\.hidden\)\{setRows\(\[\]\);return;\}/);
  assert.match(lit,/onVerdictChange\?\.\(buildLitVerdict/);
});

test("the main chart hint displays the fused verdict rather than technical-only bias",()=>{
  assert.match(app,/className=\{"tradeHint aggregateTradeHint "\+finalVerdict\.bias\}/);
  assert.match(app,/حکم تجمیعی: "\+finalVerdict\.label/);
  assert.doesNotMatch(app,/تمایل به خرید · تأیید نشده/);
});


test("chart history swipes stay inside the chart and the selected candle countdown shares the stats row",()=>{
  assert.match(app,/className="chartStack" data-no-swipe onTouchStart=/);
  assert.match(app,/setPanOffset\(next\)/);
  assert.match(app,/visibleStart=Math\.max/);
  assert.match(app,/candleCountdownText/);
  assert.match(app,/className="chartCandleCountdown"/);
  assert.match(css,/\.chartStack\{display:grid;gap:13px;width:100%;min-width:0;touch-action:none/);
  assert.match(css,/\.countdownDigits\{direction:ltr/);
});

test("TD9 and TD13 BUY/SELL evidence participates in the aggregate verdict",()=>{
  assert.match(app,/const tdEvidence=useMemo\(/);
  assert.match(app,/fuseMarketVerdicts\(\[mainChartEvidence,oscillatorEvidence,tdEvidence/);
  assert.match(app,/سیگنال TD Sequential/);
  assert.match(app,/latest\.direction\.toUpperCase\(\)/);
});


test("chart pan follows the finger smoothly and two-finger pinch changes candle density without page swipes",()=>{
 assert.match(app,/visibleCount,setVisibleCount\]=useState\(150\)/);
 assert.match(app,/start\.fraction\+=dx\*\(visibleBars-1\)/);
 assert.match(app,/offset\+whole/);
 assert.match(app,/pinchStart\.current=\{distance,visibleCount:visibleBars/);
 assert.match(app,/pinch\.visibleCount\*pinch\.distance\/distance/);
 assert.match(app,/bw=Math\.max\(1\.5,Math\.min\(26/);
 assert.match(app,/onTouchStart=\{e=>\{e\.stopPropagation\(\)/);
 assert.match(css,/\.chartStack\{display:grid;gap:13px;width:100%;min-width:0;touch-action:none/);
});


test("encrypted backup passwords are masked and can only be revealed by the user",()=>{
  assert.match(app,/type=\{backupPasswordVisible\?"text":"password"\}/);
  assert.match(app,/className="backupPasswordToggle"/);
  assert.match(app,/backupPasswordVisible\?<EyeOff size=\{15\}\/>:<Eye size=\{15\}\/>/);
  assert.match(app,/backupPasswordDialog&&<div className="backupPasswordBackdrop"/);
  assert.doesNotMatch(app,/window\.prompt\("برای رمزگذاری فایل پشتیبان/);
  assert.doesNotMatch(app,/window\.prompt\("گذرواژه فایل پشتیبان/);
  assert.match(css,/\.backupPasswordToggle/);
});

test("chart price and candles use one shared source selector",()=>{
  assert.match(app,/منبع مشترک قیمت و کندل/);
  assert.match(app,/قیمت و نمودار: /);
  assert.doesNotMatch(app,/منبع قیمت اسپات · کل برنامه/);
  assert.doesNotMatch(app,/منبع کندل نمودار/);
  assert.ok(app.includes("probeSpotSource(chosen.pair||chosen.id,source,chosen.name)"));
  assert.ok(css.includes(".chartSourceMenuSectionTitle"));
});


test("Crypto Radar uses the DEX Autopilot native palette, card geometry and mobile spacing",()=>{
 assert.match(css,/--dex-bg:#07111F/);
 assert.match(css,/--dex-panel:#101D30/);
 assert.match(css,/--dex-panel-2:#16263D/);
 assert.match(css,/--dex-line:#263A55/);
 assert.match(css,/--dex-text:#EDF5FF/);
 assert.match(css,/--dex-muted:#91A5C0/);
 assert.match(css,/--dex-cyan:#61E6D0/);
 assert.match(css,/border-radius:17px/);
 assert.match(css,/border-radius:15px/);
 assert.match(css,/border-radius:22px/);
 assert.match(html,/viewport-fit=cover/);
 assert.match(css,/env\(safe-area-inset-top\)/);
 assert.match(css,/env\(safe-area-inset-bottom\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});

test("DEX-native restyling preserves Crypto Radar pages and real market-data features",()=>{
 for(const marker of ['className="pageNav"','className="marketPulseShell"','className="panel chartPanel"','className="panel watchPanel"','className="panel verdictPanel"','className="panel intelligencePanel"','className="panel researchPanel"','className="panel overlaySettingsPanel"','className="alertRulesGrid"']){
  assert.ok(app.includes(marker),marker);
 }
 assert.match(app,/fetchAggregatedQuote/);
 assert.match(app,/fetchChartCandles/);
 assert.match(app,/fetchTradeFlow/);
 assert.match(app,/AIAnalystPanel/);
 assert.match(app,/LitAnalysisPanel/);
 assert.match(app,/calculateResistanceLevels/);
});


test("native floating radar uses the same DEX palette and source-menu surfaces",()=>{
 assert.match(overlay,/OVERLAY_GRADIENTS=\{\{0xFF07111F,0xFF101D30\}/);
 assert.match(overlay,/background\.setCornerRadius\(dp\(17\)\)/);
 assert.match(overlay,/rowAlpha=Math\.max\(0,Math\.min\(255,overlayOpacity\*255\/100\)\)/);
 assert.match(overlay,/rowBackground\.setColor\(Color\.argb\(rowAlpha,22,38,61\)\)/);
 assert.match(overlay,/REFRESH_MS=5_000L/);
 assert.match(overlay,/final int scanCount=Math\.min\(8,snapshot\.size\(\)\)/);
 assert.match(overlay,/rowBackground\.setCornerRadius\(dp\(11\)\)/);
 assert.match(overlay,/0xFF61E6D0/);
 assert.match(overlay,/0xFF6BE3A2/);
 assert.match(overlay,/0xFFFF8294/);
 assert.match(overlay,/new int\[\]\{0xF207111F,0xF2101D30\}/);
 assert.match(overlay,/0xFFEDF5FF/);
});


test("DEX visual refresh preserves Persian RTL and the existing user-controlled page order",()=>{
 assert.match(app,/dir=\{language==="fa"\?"rtl":"ltr"\}/);
 assert.match(app,/pageOrder\.map\(page=>/);
 assert.match(app,/navigatePage\(pageOrder\[/);
 assert.match(css,/\.pageNav button\.active/);
 assert.match(css,/position:fixed;[\s\S]*?bottom:max\(8px,env\(safe-area-inset-bottom\)\)/);
 assert.match(css,/padding-bottom:calc\(88px \+ env\(safe-area-inset-bottom\)\)/);
 assert.match(html,/viewport-fit=cover/);
});

test("token search prioritizes CEX listings and exposes watch stars, truthful identity status, chain and copyable contract",()=>{
  assert.match(app,/CEX · منابع متمرکز/);
  assert.match(app,/DEX · منابع غیرمتمرکز/);
  assert.match(app,/toggleCexSearchWatch\(c,x\)/);
  assert.match(app,/toggleDexSearchWatch\(t\)/);
  assert.match(app,/✓ فهرست فعال CEX/);
  assert.match(app,/✓ هویت بازار/);
  assert.match(app,/این نشان، تأیید امنیت یا بی‌خطر بودن قرارداد نیست/);
  assert.match(app,/CHAIN_LABELS\[t\.chainId\]\|\|t\.chainId/);
  assert.match(app,/copyTokenContract\(t\.address\)/);
  assert.match(app,/navigator\.clipboard\.writeText\(address\)/);
  assert.match(app,/verifySearchDexListings\(dex\.value\)/);
  assert.match(css,/\.tokenValidityBadge/);
  assert.match(css,/\.contractCopyButton/);
});


test("chart timeframe changes anchor the newest candle and normalize candle order",()=>{
 assert.doesNotMatch(app,/useState\(-18\)/);
 assert.match(app,/const \[panOffset,setPanOffset\]=useState\(0\)/);
 assert.match(app,/setPanOffset\(0\);setVisibleCount\(150\)/);
 assert.match(app,/function parseCandles\(rows:unknown\):ChartCandle\[\]\{[\s\S]*?sort\(\(a,b\)=>a\.time-b\.time\)/);
 assert.doesNotMatch(app,/className="chartHistoryStatus"/);
 assert.match(css,/\.chartPanel \.chart\{height:auto!important;min-height:0!important/);
 assert.match(css,/\.chartPanel \.stats\{margin-top:0!important;padding-top:4px!important/);
 assert.match(app,/firstCandleTime\.current=null;lastCandleTime\.current=null/);
 assert.match(app,/if\(first===null\)\{firstCandleTime\.current=null;return;\}/);
 assert.match(app,/if\(!startupReady\|\|pageForPanel\("chart"\)!==activePage\)return/);
});

test("institutional market-data requests are deduplicated and cached briefly on-device",()=>{
 assert.match(marketData,/marketIndicatorCache/);
 assert.match(marketData,/marketIndicatorInflight/);
 assert.match(marketData,/now-cached\.at<45_000/);
 assert.match(marketData,/fetchMarketIndicatorsUncached/);
});


test("trade-flow panels share identical in-flight and short-lived window results",()=>{
 assert.match(intelligence,/flowResultCache/);
 assert.match(intelligence,/flowRequestInflight/);
 assert.match(intelligence,/now-cached\.at<30_000/);
 assert.match(intelligence,/fetchTradeFlowUncached/);
 assert.match(intelligence,/fetchDexTradeFlowUncached/);
});


test("hidden page engines defer network work until their page is active",()=>{
 assert.match(litPanel,/useEffect\(\(\)=>\{if\(props\.hidden\)return;/);
 assert.match(app,/pageForPanel\("smartFlow"\)!==activePage/);
 assert.match(app,/pageForPanel\("unlocks"\)!==activePage/);
 assert.match(app,/pageForPanel\("watch"\)!==activePage/);
 assert.match(app,/pageForPanel\("verdict"\)!==activePage/);
 assert.match(app,/setStartupReady\(true\)/);
 assert.match(app,/useEffect\(\(\)=>\{setAlertVerdict\(analysis\?\.bias\|\|"neutral"\);\},\[analysis\?\.bias\]\);/);
 assert.doesNotMatch(app,/setTimeout\(\(\)=>setStartupReady\(true\),1800\)/);
 assert.match(app,/Math\.min\(3,rest\.length\)/);
 assert.match(app,/setInterval\(\(\)=>void poll\(\),5000\)/);
});


test("EMA labels use the last visible value at the plotted line endpoint",()=>{
 assert.match(app,/value:ema7\[ema7\.length-1\]/);
 assert.match(app,/value:ema30\[ema30\.length-1\]/);
 assert.match(app,/value:ema200\[ema200\.length-1\]/);
 assert.doesNotMatch(app,/value:ema(?:7|30|200)\[Math\.floor\(ema(?:7|30|200)\.length\/2\)\]/);
});

test("Bollinger parameters are available in a collapsible chart-styled drawer",()=>{
 assert.match(app,/bbSettingsOpen,setBbSettingsOpen/);
 assert.match(app,/bbSettingsToggle/);
 assert.match(app,/hidden=\{!bbSettingsOpen\}/);
 assert.match(css,/\.bbSettingsToggle/);
});

test("watchlist uses two independent vertical columns split after one global sort",()=>{
 assert.match(app,/className="watchRowsScroll" dir="ltr" lang="en"/);
 assert.ok(app.includes('[filtered.slice(0,Math.ceil(filtered.length/2)),filtered.slice(Math.ceil(filtered.length/2))]'));
 assert.ok(app.includes('className="watchColumn" dir="ltr" lang="en"'));
 assert.ok(app.includes('className={`watchPairToken ${selected===w.id?"chosen":""}`} dir="ltr" lang="en"'));
 assert.match(app,/const filtered=useMemo/);
 assert.match(app,/watchSort==="gainers"\?bv-av:av-bv/);
 assert.match(app,/w\.symbol\.toLowerCase\(\)/);
 assert.match(app,/title="Add price alert"/);
 assert.match(app,/title="Remove from watchlist"/);
 assert.match(css,/grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
 assert.match(css,/\.watchPanel \.watchRowsScroll\{display:grid!important;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)!important/);
 assert.match(css,/\.watchColumn:first-child\{border-right:1px solid/);
 assert.match(css,/\.watchPairToken \.watchSelect\{display:grid;grid-template-columns:minmax\(0,1fr\) auto auto/);
});

test("trade-flow snapshots survive page switches and reset only when asset or timeframe changes",()=>{
 assert.ok(app.includes('const flowContext=chosen.id+"|"+interval'));
 assert.ok(app.includes("if(flowContextRef.current!==flowContext)"));
 assert.ok(app.includes('setFlowSnapshots([]);setFlowError("");'));
});

test("support and resistance levels require meaningful relative volume",()=>{
 assert.match(app,/z\.volumeRatio>=1\.25/);
 assert.match(app,/function localPivotVolumeRatio\(candles:ChartCandle\[\],index:number\)/);
 assert.match(app,/candles\.slice\(Math\.max\(0,index-20\),index\)/);
 assert.match(app,/const volumeRatio=zone\.pivots\.reduce\(\(sum,p\)=>sum\+p\.volumeRatio,0\)/);
 assert.doesNotMatch(app,/avgVolume=candles\.slice\(-Math\.min\(50/);
});

test("floating radar auto-adds assets only after a fresh positive 24-hour move of at least 20 percent",()=>{
 assert.match(app,/Number\(q\.change\)>=20/);
 assert.match(app,/Date\.now\(\)-q\.receivedAt<120000/);
 assert.match(app,/dexChangeFreshAt\[w\.id\]/);
 assert.match(app,/document\.visibilityState!=="visible"/,"pause DEX change polling while backgrounded");
 assert.match(app,/Math\.ceil\(watch\.filter\(item=>item\.kind==="dex"\)\.length\/10\)\*60000/);
 assert.match(app,/cra-overlay-auto-gainers/);
 assert.match(app,/\.\.\.latest\.autoOverlayIds/);
});


test("floating radar watchdog detects a stopped native service and restarts it",()=>{
 assert.match(app,/overlayStatus\(\):Promise<\{enabled:boolean;running:boolean\}>/);
 assert.match(app,/state\?\.enabled&&!state\?\.running/);
 assert.match(app,/window\.setInterval\(\(\)=>void check\(\),15000\)/);
 assert.match(native,/\.put\("running",TickerOverlayService\.serviceAlive\)/);
 assert.match(overlay,/public static volatile boolean serviceAlive=false/);
});

test("TD Sequential uses perfected setups, qualified countdown 13 and closed chart candles",()=>{
 assert.match(td,/bar8\.low<=Math\.min\(a\.low,b\.low\)/);
 assert.match(td,/bar8\.high>=Math\.max\(a\.high,b\.high\)/);
 assert.match(td,/current\.close<=buyCount8Close/);
 assert.match(td,/current\.close>=sellCount8Close/);
 assert.match(td,/buyCountdown<13/,"unqualified buy TD13 must remain pending");
 assert.match(td,/sellCountdown<13/,"unqualified sell TD13 must remain pending");
 assert.match(app,/calculateTDSequential\(tdCandles\)/);
 assert.match(app,/tdCandles=\{analysisCandles\}/);
});


test("leading forecast percentage is based on walk-forward historical outcomes, not confidence alone",()=>{
 assert.match(forecast,/export function estimateLeadingForecast/);
 assert.match(forecast,/const historical=features\(rows,end\)/);
 assert.match(forecast,/future=rows\[end\+horizon-1\]\.close/);
 assert.match(forecast,/liveContextBars=60/);
 assert.match(forecast,/lastTrainingEnd=rows\.length-liveContextBars-horizon/);
 assert.match(forecast,/sampleStride=Math\.max\(2,horizon\)/);
 assert.match(forecast,/if\(nearest.length<20\)return null/);
 assert.match(app,/estimateLeadingForecast\(analysisCandles,3\)/);
 assert.match(app,/صعودی .*leadingForecast!?\.bullishProbability/);
 assert.match(app,/اصلاحی .*leadingForecast!?\.bearishProbability/);
 assert.match(app,/leadingForecast\.samples>=25/);
 assert.match(app,/Math\.max\(leadingForecast\.bullishProbability,leadingForecast\.bearishProbability\)>=55/);
 assert.match(app,/leadingForecastQualified&&<button/,"only show directional percentages after a strict evidence gate");
 assert.match(app,/برتری آماری کافی برای نمایش پیش‌بینی معتبر وجود ندارد/);
 assert.match(css,/\.leadingProbabilityButton/);
});

# Crypto Radar AI

Persian RTL cryptocurrency market monitor built with React, TypeScript, Vite 8 and Capacitor 9.

## Release 3.24.88 (engine reliability candidate)
- Replaced per-request Durable Object rate-limit calls with Cloudflare's native approximate per-location Rate Limiting binding, and removed the 64-shard-per-minute Durable Object notification fan-out. Device IDs are backfilled once from existing KV records into eight compact KV index shards; the scheduled notification worker reads only eight keys per minute. This avoids Durable Object quota exhaustion while keeping background push fan-out active. Added live health probes for the KV index and native limiter.\n- Floating radar now falls back directly to public CEX spot APIs and DexScreener for all eight assets when Worker quotes are unavailable or stale; quote fallback is bounded to reduce battery/network use. Added Bybit EU proxy support.\n- Fixed Gram/TON ticker migration and resilient Market Pulse quote fallbacks; removed duplicated automatic-notification controls; redesigned the animated app and launcher logos. Also fixed ticker scrolling by aligning the market-pulse viewport to LTR scroll coordinates, measuring the full repeated group, and using extra seamless loop copies; pointer cancel/lost capture can no longer leave auto-scroll paused.
- Fixed the dominance ticker measuring only its first metric instead of the full group, while retaining opposite-direction scrolling.
- Redesigned the brand mark as a professional candlestick/radar identity, with a matching Android adaptive launcher vector (no platform mascot).
- Routed public market REST calls through the Cloudflare Worker first, with direct fallback; added missing CoinMarketCap, BlockchainCenter and Alternative.me proxy hosts, safe CoinGecko demo-key fallback, and longer proxy-aware request timeouts for VPN-free use.
- Restored Altcoin Season Index by allowing its documented public API through the app CSP.
- Reworked both market tickers to wrap continuously and fixed touch-pointer pause handling.
- Added a custom animated crypto radar mark in the app and matching Android adaptive launcher artwork.
- Color-coded token symbols in the upcoming unlock list.
- Reduced EMA 7/30/200 stroke widths; moved chart type, indicator, Bollinger and chart-size controls into one compact horizontal rail.
- Stabilized market-pulse scrolling across language direction changes and made the global metrics ticker touch-scrollable in the opposite direction.
- Removed provider attribution from the total-market-cap label, corrected the Android app label to the version-neutral product name, and made AI analysis language follow the selected app language.

## Engine reliability candidate — 3.24.88
- Provider health ranking uses a 15-minute half-life for locally observed results. Old provider successes and failures decay toward the configured source priority; health is isolated by data capability and VPN/direct route.
- Chart and analysis engines normalize OHLCV inputs, reject impossible OHLC relationships and negative volume, remove future/duplicate timestamps, and run walk-forward tests only on unique valid candles.
- AI model responses are normalized into a bounded typed contract before UI rendering; invalid bias/summary is rejected and untrusted fields are clamped, filtered and length-limited.
- Walk-forward backtests use the same normalized candle series and clamp the configured round-trip cost to a bounded range; the result remains a historical simulation, not a prediction.
- These changes add no external telemetry, API credentials, new Worker requests or dependency upgrades.

## Market data architecture
- Binance public WebSocket/REST and Binance spot OHLCV candles.
- Parallel spot quote checks across Binance, KuCoin and Bybit, with CoinGecko as an aggregated reference.
- Cloudflare Worker quote proxy supports optional CoinGecko Pro, CoinMarketCap and CoinGlass API credentials. The app selects the newest timestamped valid quote; sources without upstream timestamps are treated as receive-time fallbacks. CoinGlass is used as spot-market aggregation/analytics, not as a substitute for exchange execution prices.
- CoinGecko asset identity plus live Binance, KuCoin and Bybit spot instrument metadata is used for CEX discovery. A DEX token is promoted to CEX only after an exact CoinGecko contract/platform match and a matching live USDT spot listing; otherwise it remains DEX. Symbol-only matches are not sufficient for this promotion.
- DexScreener multi-chain token and pool discovery.
- Binance CEX and GeckoTerminal DEX OHLCV charts: 5m, 15m, 1h, 4h, 1d, 1w and 1M (weekly and monthly DEX bars are aggregated from daily candles). Bollinger Bands default to 20-period / 2 standard deviations and can be toggled and tuned in the chart.
- Abnormal-volume watchlist flags compare each asset's current 24h USD volume with its own average across the previous 30 completed daily candles; the watchlist cross-sectional median is not used. DEX historical USD volume is estimated from daily token volume multiplied by its USD candle close where the provider supplies the required history.
- Four-year cycle comparison: fetches the same selected chart window shifted back four calendar years, compares window return, volatility and candle-return correlation, and passes historical context to AI analysis. CEX history uses Binance klines. Public GeckoTerminal DEX OHLCV history covers only about six months, so four-year DEX comparisons are explicitly unavailable unless a separate verified CEX listing is selected. Assets not listed four years ago are clearly marked unavailable; the four-calendar-year date shift is only a comparison anchor, not an exact block-height/halving-phase alignment, and a four-year cycle is not assumed to repeat.
- RSI(14), EMA20/EMA50, MACD and ATR plus a weighted five-model ensemble (trend, momentum, structure breakout, mean reversion and volume confirmation). The displayed confidence is a heuristic score, not a statistically calibrated probability.
- CoinGecko fundamentals and project research: market cap, FDV, supply, volume, ATH distance, project description, categories, links, launch date and public developer/community scores. Exact name + symbol matching is preferred; symbol-only matches are flagged for verification.
- Automated contract-risk checks for DEX watchlist tokens: GoPlus on supported EVM networks and RugCheck on Solana, including common honeypot/owner/authority flags and holder concentration where available. These are screening signals, not formal smart-contract audits.
- Project news digest from CoinDesk and Cointelegraph RSS with a transparent keyword sentiment score. This is a lightweight headline classifier, not semantic analysis or a price predictor.
- Binance aggregate-trade taker buy/sell flow snapshots for 1h and 4h, plus a large-trade proxy. DEX tokens also receive server-side price/24h-change alert checks from their most liquid DexScreener pool when they have an active rule. The Cloudflare Worker also samples up to 20 watchlist CEX pairs every five minutes and can send FCM flow-imbalance alerts. These are exchange-flow proxies, not verified whale identities or on-chain smart-money attribution.
- KCEX spot quote fallback via CoinGecko's public exchange ticker endpoint (`kcex`); availability and freshness depend on CoinGecko coverage and public API limits.

## Cloudflare Worker setup
Deploy `cloudflare/worker.js` to the existing `crypto-radar-alerts` Worker with the `RADAR_KV`, `RATE_LIMITER`, `DEVICE_REGISTRY`, notification queue and Workers AI bindings declared in `wrangler.toml`. The quote proxy route is `GET /api/market/quote?symbol=BTC`.

API credentials must be stored as **Cloudflare Worker secrets**, never in the app or Git:
- Workers AI is the default on-demand analysis provider (`@cf/qwen/qwen3.8-27b`) via the Cloudflare `[ai]` binding. The free allocation is 10,000 Neurons/day; exhausted free quota triggers provider fallback.
- Optional `GROQ_API_KEY` and `GEMINI_API_KEY` enable free-tier fallback providers (subject to each account's eligibility and rate limits).
- Optional `OPENAI_API_KEY` is used only when `AI_ALLOW_PAID_PROVIDERS=true`; leave both unset for free-only operation.
- `CG_API_KEY` — CoinGecko Pro key
- `CMC_API_KEY` — CoinMarketCap API key
- `COINGLASS_API_KEY` — CoinGlass API key

Without these secrets, the app still uses public Binance, KuCoin, Bybit and available public CoinGecko endpoints; the corresponding paid/keyed provider is simply omitted. CoinGlass API access requires a subscription and the relevant spot endpoints are plan-dependent. Do not put keys in localStorage, source code, or a public repository.

## Release 3.23.0
- Market pulse picker scrolls vertically and searches global CEX/DEX listings independently of the watchlist.
- Configurable Bollinger Bands and EMA 7/30/200 overlays, chart-height controls, and a reverse-direction market metrics ticker for BTC dominance, Altcoin Season, Fear & Greed and total market cap.

## Features
- Binance live WebSocket with REST fallback.
- Local watchlist and alert rules, with inline alert dialog from the watchlist.
- Percentage-change background alerts as well as price-level alerts for CEX and up to 20 DEX assets with active rules; downside thresholds are stored as negative percentages.
- Watchlist flow anomaly scanner (up to 20 CEX assets while the app is open) plus five-minute server-side flow-imbalance checks after Worker deployment, with optional Android push notices.
- Local signal journal: manually record technical signals, evaluate them against subsequent candles, and summarize closed outcomes. Historical regime adjustment activates only after at least 30 closed examples in that regime.
- Walk-forward backtest on the final 30% of loaded candles, with a configurable-in-code 0.15% round-trip cost assumption, net average return and max drawdown.
- On-demand AI market analysis through the configured provider fallback chain, using current indicators, selected timeframe OHLCV, four-year historical comparison, available flow/fundamental/news/security context. Provider keys stay in Cloudflare Worker secrets; one request per IP every 30 seconds; AI calls are manual to control API costs.
- Dashboard module order controls persisted locally.
- Touch pull-to-refresh and manual refresh.
- Android floating ticker for up to 8 watchlist assets; a foreground service stores the list and refreshes CEX/DEX quotes through the Worker every 60 seconds, with handset-side direct CEX/DEX fallback when Worker data is unavailable or stale, even after the app UI is closed (subject to Android/HyperOS background and network policies).
- Local technical alerts; 24/7 price/percentage push monitoring requires deploying the updated Worker, an FCM service-account secret, configured RADAR_KV binding and Android notification permission. The foreground scan runs while the app is open; server-side flow and high-impact watchlist news pushes require Worker deployment and FCM configuration. News alerts can be toggled in the alert panel.

## Important boundaries
This app is an analytical tool, not a trading bot or a validated AI model. It does not connect to wallets, request exchange credentials, place orders, or guarantee tops, bottoms or reversals. The displayed bias is a transparent technical heuristic, not a validated trading signal or trained ML model. The signal journal is local and requires manual signal recording; it is not a continuously trained predictive model. News sentiment is keyword-based. Security screening is not a formal audit. Token unlocks are integrated through Tokenomist API v4 when the optional `TOKENOMIST_API_KEY` Worker secret is configured; without it the app clearly shows that the feed is disabled. The v4 endpoint reports cliff unlocks only, not continuous linear emissions. Wallet-labelled smart-money tracking is not available; large-trade and flow signals are exchange proxies. Always verify signals independently.

## Development
```bash
npm ci
npm run dev
npm run build
```

## Android APK
GitHub Actions -> Build Android APK -> Run workflow. The generated signed release APK is available as a workflow artifact and is published to GitHub Releases after signature verification. The private keystore stays in GitHub Actions secrets; never commit signing keys.

## Data and privacy
Only public market data endpoints are queried. API keys, when configured, belong in Cloudflare Worker secrets. Watchlist and alert data are stored locally and synchronized to the configured Worker for push alerts. Android network routing sends only a binary `networkMode` value (`vpn` or `fallback`) to the Worker; it does not transmit Wi-Fi names, cellular identifiers or precise location.


## Deploying the updated alert worker

After merging the feature branch, deploy the updated Worker from the repository root with `npx wrangler deploy`. Keep the existing `RADAR_KV` binding and configure the Cloudflare Worker secret `FCM_SERVICE_ACCOUNT_JSON` with the Firebase service-account JSON. Optionally set `TOKENOMIST_API_KEY` to activate token unlock events. Do not commit the service-account JSON. Verify `GET /health` reports Worker version `3.24.26`, `rateLimiterReadable: true` and `registryReadable: true`, then enable notifications in the Android app and confirm Cloud Sync reports success.


## Release 3.22.0
- Configurable market pulse with 10–30 user-selected assets, a live right-to-left ticker, and direct chart navigation.
- Horizontal swipes inside the market pulse scroll only the ticker and never change the app page.
- App, package, Android `versionName`, and monotonically increasing `versionCode` are generated from the same package version.


### Optional on-chain flow intelligence

The capital-flow panel aggregates token-pool and trade samples from GeckoTerminal and cross-checks matching liquidity pairs with DexScreener. For labeled whale, Smart Trader, Top PnL and exchange net flows, optionally configure the Cloudflare Worker secret `NANSEN_API_KEY`. The app continues to use public DEX/CEX sources when this secret is not configured. Nansen data is queried only when a verified token contract and supported chain are available.

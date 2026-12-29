# Crypto Radar AI

Persian RTL cryptocurrency market monitor built with React, TypeScript, Vite 8 and Capacitor 9.

**Current stable baseline: v3.24.74.** The signed Android APK is available from [GitHub Releases](https://github.com/elshankarimi/crypto-radar-ai/releases/tag/v3.24.74). This is a market-monitoring and analysis tool, not a trading service or a security-certified product. Public repository visibility is for viewing and inspection only; no license is granted to reuse, copy, modify or redistribute the source. See [COPYRIGHT.md](COPYRIGHT.md).

## Historical notes (through v3.24.26)
- Replaced per-request Durable Object rate-limit calls with Cloudflare's native approximate per-location Rate Limiting binding, and removed the 64-shard-per-minute Durable Object notification fan-out. Device IDs are backfilled once from existing KV records into eight compact KV index shards; the scheduled notification worker reads only eight keys per minute. This avoids Durable Object quota exhaustion while keeping background push fan-out active. Added live health probes for the KV index and native limiter.\n- Floating radar now falls back directly to public CEX spot APIs and DexScreener for all eight assets when Worker quotes are unavailable or stale; quote fallback is bounded to reduce battery/network use. Added Bybit EU proxy support.\n- Fixed Gram/TON ticker migration and resilient Market Pulse quote fallbacks; removed duplicated automatic-notification controls; redesigned the animated app and launcher logos. Also fixed ticker scrolling by aligning the market-pulse viewport to LTR scroll coordinates, measuring the full repeated group, and using extra seamless loop copies; pointer cancel/lost capture can no longer leave auto-scroll paused.
- Fixed the dominance ticker measuring only its first metric instead of the full group, while retaining opposite-direction scrolling.
- Redesigned the brand mark as a professional candlestick/radar identity, with a matching Android adaptive launcher vector (no platform mascot).
- Restored Altcoin Season Index by allowing its documented public API through the app CSP.
- Reworked both market tickers to wrap continuously and fixed touch-pointer pause handling.
- Added a custom animated crypto radar mark in the app and matching Android adaptive launcher artwork.
- Color-coded token symbols in the upcoming unlock list.
- Reduced EMA 7/30/200 stroke widths; moved chart type, indicator, Bollinger and chart-size controls into one compact horizontal rail.
- Stabilized market-pulse scrolling across language direction changes and made the global metrics ticker touch-scrollable in the opposite direction.
- Removed provider attribution from the total-market-cap label, corrected the Android app label to the version-neutral product name, and made AI analysis language follow the selected app language.

## Market data architecture
- Market data is handset-first: supported public quotes, candles, trade-flow, DEX, fundamentals, token-security, news and unlock feeds are requested directly from the phone using the documented provider priority and fallback rules.
- Android native HTTPS requests are used for approved providers when WebView CORS blocks a direct request; this remains handset-to-provider traffic.
- The Worker is not the normal market-data transport. It is used for explicitly separate services such as on-demand AI inference, optional cloud alert/device sync, push delivery, operational metadata, and only the fallback routes documented for individual features.
- Provider coverage, rate limits, freshness and availability vary. A provider returning no data is not treated as a valid price; the app must expose unavailable/stale states rather than fabricate quotes.
- See [Phone-first data flow and privacy inventory](docs/PHONE_FIRST_DATA_FLOW.md) for the current source inventory and service boundaries.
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
- Android floating ticker for up to 8 watchlist assets; the foreground service refreshes through the documented handset-direct provider routes, subject to Android/HyperOS background and network policies.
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
Watchlists, alert rules, preferences and signal-journal entries are stored locally. Optional cloud alert sync requires separate in-app consent and can send watchlist and alert configuration to the Worker; device enrollment and FCM registration are separate cloud-notification functions. On-demand AI analysis sends selected market context to the Worker and configured AI provider(s). Direct market-data providers may receive requested asset identifiers and the handset public IP; Worker requests expose request metadata to Cloudflare. The Worker network-routing indicator is a binary `vpn` / `fallback` value and does not contain Wi-Fi names, cellular identifiers or precise location. See [SECURITY.md](SECURITY.md) and [docs/PHONE_FIRST_DATA_FLOW.md](docs/PHONE_FIRST_DATA_FLOW.md). A complete public privacy notice is still under owner review; the current draft is not a final legal notice.


## Deploying the updated alert worker

After merging the feature branch, deploy the updated Worker from the repository root with `npx wrangler deploy`. Keep the existing `RADAR_KV` binding and configure the Cloudflare Worker secret `FCM_SERVICE_ACCOUNT_JSON` with the Firebase service-account JSON. Optionally set `TOKENOMIST_API_KEY` to activate token unlock events. Do not commit the service-account JSON. Verify the deployed Worker's current `/health` response and configured bindings against `SECURITY.md` before enabling cloud notifications. Do not rely on a hard-coded historical Worker version in this README.


## Release 3.22.0
- Configurable market pulse with 10–30 user-selected assets, a live right-to-left ticker, and direct chart navigation.
- Horizontal swipes inside the market pulse scroll only the ticker and never change the app page.
- App, package, Android `versionName`, and monotonically increasing `versionCode` are generated from the same package version.


### Optional on-chain flow intelligence

The capital-flow panel aggregates token-pool and trade samples from GeckoTerminal and cross-checks matching liquidity pairs with DexScreener. For labeled whale, Smart Trader, Top PnL and exchange net flows, optionally configure the Cloudflare Worker secret `NANSEN_API_KEY`. The app continues to use public DEX/CEX sources when this secret is not configured. Nansen data is queried only when a verified token contract and supported chain are available.


## Source code viewing and rights

This repository is public for source-code viewing and inspection only. No license is granted to copy, reuse, modify, or redistribute the source. See [COPYRIGHT.md](COPYRIGHT.md).

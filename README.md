# Crypto Radar AI

Persian RTL cryptocurrency market monitor built with React, TypeScript, Vite 8 and Capacitor 9.

## Market data architecture
- Binance public WebSocket/REST and Binance spot OHLCV candles.
- Parallel spot quote checks across Binance, KuCoin and Bybit, with CoinGecko as an aggregated reference.
- Cloudflare Worker quote proxy supports optional CoinGecko Pro, CoinMarketCap and CoinGlass API credentials. The app selects the newest timestamped valid quote; sources without upstream timestamps are treated as receive-time fallbacks. CoinGlass is used as spot-market aggregation/analytics, not as a substitute for exchange execution prices.
- CoinGecko asset identity plus live Binance, KuCoin and Bybit spot instrument metadata is used for CEX discovery. A DEX token is promoted to CEX only after an exact CoinGecko contract/platform match and a matching live USDT spot listing; otherwise it remains DEX. Symbol-only matches are not sufficient for this promotion.
- DexScreener multi-chain token and pool discovery.
- Binance OHLCV chart intervals: 5m, 15m, 1h, 4h, 1d and 1w.
- RSI(14), EMA20/EMA50, MACD and ATR plus a weighted five-model ensemble (trend, momentum, structure breakout, mean reversion and volume confirmation). The displayed confidence is a heuristic score, not a statistically calibrated probability.
- CoinGecko public fundamental snapshot: market cap, FDV, circulating/total/max supply, 24h volume and ATH distance. CoinGecko symbol matching is best-effort; verify identity for ambiguous symbols.
- Binance aggregate-trade taker buy/sell flow snapshots for 1h and 4h, plus a large-trade proxy. These are exchange-flow indicators, not verified whale identities or on-chain smart-money attribution.
- KCEX spot quote fallback via CoinGecko's public exchange ticker endpoint (`kcex`); availability and freshness depend on CoinGecko coverage and public API limits.

## Cloudflare Worker setup
Deploy `cloudflare/worker.js` to the existing `crypto-radar-alerts` Worker and keep its `RADAR_KV` binding. The quote proxy route is `GET /api/market/quote?symbol=BTC`.

Optional API credentials must be stored as **Cloudflare Worker secrets**, never in the app or Git:
- `CG_API_KEY` — CoinGecko Pro key
- `CMC_API_KEY` — CoinMarketCap API key
- `COINGLASS_API_KEY` — CoinGlass API key

Without these secrets, the app still uses public Binance, KuCoin, Bybit and available public CoinGecko endpoints; the corresponding paid/keyed provider is simply omitted. CoinGlass API access requires a subscription and the relevant spot endpoints are plan-dependent. Do not put keys in localStorage, source code, or a public repository.

## Features
- Binance live WebSocket with REST fallback.
- Local watchlist and alert rules, with inline alert dialog from the watchlist.
- Percentage-change background alerts as well as price-level alerts; downside thresholds are stored as negative percentages.
- Watchlist flow anomaly scanner (up to 20 CEX assets while the app is open) with optional Android push notices.
- Dashboard module order controls persisted locally.
- Touch pull-to-refresh and manual refresh.
- Android overlay snapshot for the first 10 watchlist assets.
- Local technical alerts; 24/7 price/percentage push monitoring requires deploying the updated Worker, an FCM service-account secret, configured RADAR_KV binding and Android notification permission. The smart-flow watchlist scan runs only while the app is open.

## Important boundaries
This app is an analytical tool, not a trading bot or a validated AI model. It does not connect to wallets, request exchange credentials, place orders, or guarantee tops, bottoms or reversals. The displayed bias is a transparent technical heuristic, not a validated trading signal. Browser notifications do not provide reliable background 24/7 monitoring on every device. Always verify signals independently.

## Development
```bash
npm ci
npm run dev
npm run build
```

## Android APK
GitHub Actions -> Build Android APK -> Run workflow. The generated debug APK is available as a workflow artifact. A production release requires signing with a private keystore stored as GitHub Actions secrets; never commit signing keys.

## Data and privacy
Only public market data endpoints are queried. API keys, when configured, belong in Cloudflare Worker secrets. Watchlist and alert data are stored locally and synchronized to the configured Worker for push alerts.


## Deploying the updated alert worker

After merging the feature branch, deploy the updated Worker from the repository root with `npx wrangler deploy`. Keep the existing `RADAR_KV` binding and configure the Cloudflare Worker secret `FCM_SERVICE_ACCOUNT_JSON` with the Firebase service-account JSON. Do not commit the service-account JSON. Verify `GET /health` reports version `3.2.0`, then enable notifications in the Android app and confirm Cloud Sync reports success.

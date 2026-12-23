# Crypto Radar AI

Persian RTL cryptocurrency market monitor built with React, TypeScript, Vite 8 and Capacitor 9.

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
Deploy `cloudflare/worker.js` to the existing `crypto-radar-alerts` Worker and keep its `RADAR_KV` binding. The quote proxy route is `GET /api/market/quote?symbol=BTC`.

API credentials must be stored as **Cloudflare Worker secrets**, never in the app or Git:
- Workers AI is the default on-demand analysis provider (`@cf/qwen/qwen3.8-27b`) via the Cloudflare `[ai]` binding. The free allocation is 10,000 Neurons/day; exhausted free quota triggers provider fallback.
- Optional `GROQ_API_KEY` and `GEMINI_API_KEY` enable free-tier fallback providers (subject to each account's eligibility and rate limits).
- Optional `OPENAI_API_KEY` is used only when `AI_ALLOW_PAID_PROVIDERS=true`; leave both unset for free-only operation.
- `CG_API_KEY` — CoinGecko Pro key
- `CMC_API_KEY` — CoinMarketCap API key
- `COINGLASS_API_KEY` — CoinGlass API key

Without these secrets, the app still uses public Binance, KuCoin, Bybit and available public CoinGecko endpoints; the corresponding paid/keyed provider is simply omitted. CoinGlass API access requires a subscription and the relevant spot endpoints are plan-dependent. Do not put keys in localStorage, source code, or a public repository.

## Features
- Binance live WebSocket with REST fallback.
- Local watchlist and alert rules, with inline alert dialog from the watchlist.
- Percentage-change background alerts as well as price-level alerts for CEX and up to 20 DEX assets with active rules; downside thresholds are stored as negative percentages.
- Watchlist flow anomaly scanner (up to 20 CEX assets while the app is open) plus five-minute server-side flow-imbalance checks after Worker deployment, with optional Android push notices.
- Local signal journal: manually record technical signals, evaluate them against subsequent candles, and summarize closed outcomes. Historical regime adjustment activates only after at least 30 closed examples in that regime.
- Walk-forward backtest on the final 30% of loaded candles, with a configurable-in-code 0.15% round-trip cost assumption, net average return and max drawdown.
- On-demand AI market analysis through the configured provider fallback chain, using current in-app indicators, fresh 15m/1h/4h/1d/1w OHLCV, four-year historical comparison, available flow/fundamental/news/security context. Provider keys stay in Cloudflare Worker secrets; one request per IP every 30 seconds; AI calls are manual to control API costs.
- Dashboard module order controls persisted locally.
- Touch pull-to-refresh and manual refresh.
- Android floating ticker for the first 10 watchlist assets; a foreground service stores the list and refreshes CEX/DEX quotes through the Worker every 60 seconds, even after the app UI is closed (subject to Android/HyperOS background and network policies).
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
GitHub Actions -> Build Android APK -> Run workflow. The generated debug APK is available as a workflow artifact. A production release requires signing with a private keystore stored as GitHub Actions secrets; never commit signing keys. The CI debug keystore is persisted in a repository-scoped Actions cache and the workflow verifies every APK against that exact certificate. The v3.20.4 APK was signed with a different ephemeral key, so Android requires one final uninstall to move from v3.20.4 to v3.20.5; its private key cannot be recovered from the APK. v3.20.5 establishes the persistent signing identity, and subsequent debug APKs built from this cache can update in place. Android signature verification is never bypassed.

## Data and privacy
See [PRIVACY.md](PRIVACY.md) for the current data inventory, push-device deletion flow and privacy-policy draft. The publisher contact details and hosted policy URL must be completed before public distribution. The app does not request wallet seed phrases, private keys or exchange login credentials. Provider API credentials and the Firebase service-account key must remain in Worker secrets, never in the Android package or repository.

## Public release gate
The Android workflow currently produces an installable **debug APK**, not a store-ready signed release. Google Play distribution requires a production-signed Android App Bundle and a private upload key held only in protected CI secrets. The Worker now provisions random per-install device identities, stores only a SHA-256 hash of each device secret, and namespaces each device token, alert configuration and scheduled-notification state separately in KV. The Android secret is encrypted at rest with an Android Keystore AES-GCM key. Registration is self-service and no app-wide enrollment secret is shipped in the APK. IP rate limiting now uses 64 sharded transactional Durable Objects and fails closed if the binding is unavailable. Device owners can explicitly delete their device token and all device-scoped Worker data from the alert settings.


## Deploying the updated alert worker

The `Deploy Cloudflare Worker` GitHub Actions workflow deploys this branch when `cloudflare/worker.js` or `wrangler.toml` changes. It requires the repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `FCM_SERVICE_ACCOUNT_JSON`; optional provider keys remain Cloudflare Worker secrets. No shared enrollment secret is required. The workflow checks the live `/health` response for the multi-device Worker version. Do not commit Firebase credentials or provider keys.


## v3.20.5 security and migration notes

- Android package identity remains `com.cryptoradar.ai`; versionCode is 32005. The CI debug APK uses the repository-cached stable debug keystore. Builds after the cache was established should be signature-compatible with one another. Migration from any APK signed with a different key still requires a one-time uninstall; Android cannot safely bypass signature verification.
- Watchlist page placement is now enforced after restoring Android-native persisted settings, which previously could overwrite the market-page migration with the stale overview-page value.
- Cloudflare request limits now use 64 sharded Durable Objects with transactional counters, rather than isolate-local memory. The Worker fails closed when the durable limiter is unavailable.
- Public release signing is distinct from debug signing. A production release must use an owner-controlled private keystore held in protected CI secrets; do not reuse or publish the debug key.


### Production signing workflow

The manual `Build production-signed Android release` workflow creates a signed APK and AAB. Before running it, the repository owner must add these protected GitHub Actions secrets (Settings → Secrets and variables → Actions):
- `ANDROID_RELEASE_KEYSTORE_BASE64`: base64-encoded private release keystore.
- `ANDROID_RELEASE_KEYSTORE_PASSWORD`
- `ANDROID_RELEASE_KEY_ALIAS`
- `ANDROID_RELEASE_KEY_PASSWORD`

Generate and retain the production keystore securely outside the repository. Keep at least two encrypted offline backups. Never use the cached debug keystore for public distribution, and never send the private keystore or its passwords in chat or commit them to Git. The production workflow intentionally fails closed when any signing secret is missing.

The Worker uses a `RATE_LIMITER` Durable Object binding (64 sharded objects, SQLite-backed transactional counters). The deployment workflow checks that this binding is present before considering the Worker healthy. Device data deletion is available from the alert panel and removes the device's FCM token, configuration and notification state from KV.

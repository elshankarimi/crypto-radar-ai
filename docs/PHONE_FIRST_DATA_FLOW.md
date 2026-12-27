# Phone-first data flow and privacy inventory

## Binding rules

1. Public market/research data is requested from the handset first. On Android, if WebView blocks a provider request because of CORS, the native `RadarNative.fetchPublicGet` method retries from the handset using a strict HTTPS host allowlist. It does not route through Cloudflare.
2. The normal `fetchMarket` helper is handset-direct only. It never contacts the Worker.
3. Worker market proxy use must be explicit and occur only after the feature has exhausted its applicable direct providers. Emergency fallback accepts allowlisted public HTTPS GET URLs only.
4. Never proxy authorization, API-key, token, secret or cookie headers/parameters. The optional CoinGecko demo key is stripped before a proxy retry; native cross-host redirects refuse to forward credential-bearing query strings.
5. Probe direct providers again on subsequent feature refreshes. The app must recover to direct handset acquisition without requiring restart.
6. If neither direct nor emergency sources return valid, fresh data, show unavailable/stale status; do not fabricate or silently reuse old values as current.
7. All allowlisted Worker fallback/service routes share a client-side backoff after HTTP 429/5xx; Cloudflare Error 1027 pauses Worker calls until the next UTC daily quota reset while direct handset feeds continue.

## Feature/source inventory

| Feature | Handset-direct sources / order | Worker role |
|---|---|---|
| CEX quote aggregation | KCEX, Binance, Coinbase, Bybit, CoinGecko, KuCoin, Tabdeal, Nobitex, Wallex | Emergency quote gateway after all listed direct sources fail |
| CEX chart candles (main chart) | Binance, Coinbase, Bybit, KuCoin | Emergency candle fallback after direct chain fails |
| AI analyst CEX inputs | Binance, Bybit, KuCoin, Coinbase for candles; shared direct quote aggregator for price | Emergency market fallback only; AI inference itself remains a Worker service |
| LIT chart candles | Bybit, KuCoin, Coinbase, Binance | Explicit final candle fallback after direct chain fails |
| Android floating ticker | Direct CEX providers on the handset before Worker quote gateway | Emergency quote fallback only |
| DEX quote / contract checks | CoinGecko and GeckoTerminal identity checks, direct CEX quote checks, DexScreener / GeckoTerminal market data | Emergency fallback after direct verification/provider paths fail |
| DEX volume and 24h change | DexScreener direct | Emergency proxy only after direct endpoint failure |
| DEX candles | DexScreener direct pool discovery, GeckoTerminal direct OHLCV | Emergency proxy only after direct endpoint failure |
| CEX listing search | Direct exchange listings and CoinGecko search | Last-resort catalogue only after handset search yields no result |
| Institutional indicators | Direct provider jobs on handset | Worker indicators route only when no direct job produces a valid result |
| CEX trade flow / abnormal volume | Multiple direct exchange feeds | Worker retry only after all applicable direct feeds fail |
| DEX trade flow | DexScreener and GeckoTerminal direct | Worker retry only after both direct feeds fail |
| Fundamentals | CoinGecko direct | No normal Worker acquisition route |
| Token contract security | RugCheck (Solana) or GoPlus (EVM) direct | No normal Worker acquisition route |
| Project news | Eight public RSS feeds fetched directly from handset; Android native HTTP retries if WebView CORS blocks | RSS aggregator only if every direct feed fails; a valid empty direct result does not trigger proxy |
| Token unlocks | TokenUnlocks.org and PatternPlus public feeds direct from handset | Aggregator only if all public direct feeds are unavailable; paid-provider credentials remain on Worker |
| Global market metrics | CoinGecko, CoinPaprika, Alternative.me and BlockchainCenter direct | No per-source proxy fallback |
| Four-year chart comparison | Direct exchange/DEX chart sources through the chart data helpers | Only feature-specific emergency fallback where implemented |

## Service-only Worker operations (not public market-data acquisition)

- AI inference: the handset gathers the selected asset's price, candles, indicators and research context; the Worker performs the requested model inference. Provider API keys remain server-side.
- Device enrollment, optional cloud alert configuration/sync, FCM registration and push delivery: require the relevant user action/feature; these are service functions, not market-data routing.
- AI provider status, news translation, release metadata and operational health: service endpoints, not market-data feeds. AI provider health is cached locally for six hours and release checks run every twelve hours to avoid unnecessary Worker calls.
- Public market emergency proxy: temporary fallback only, never the default acquisition route.

## Privacy boundaries

- Public providers receive the requested symbol, pair or contract address and the handset's public IP when direct access succeeds. The Worker receives client IP metadata only when a Worker service or emergency proxy is called.
- The optional CoinGecko demo key is sent only to CoinGecko directly. It is not forwarded to the Worker.
- Personal learning-profile statistics and trading-performance data remain on-device and are excluded from remote AI-analysis payloads.
- Cloud alert sync may include watchlists and alert preferences only when the user enables that optional feature. Device secrets remain protected by Android Keystore and are not sent to public market providers.
- AI analysis sends selected market context to the Worker for inference. It does not include device ID, device secret, FCM token, watchlist, or local trading-performance profile.
- Direct native HTTP has a strict host allowlist, HTTPS-only URLs, GET-only requests, redirect validation, 2 MB response cap, bounded timeouts, and restricted request headers.

## Latest isolated load-test attempt

- GitHub Actions run 52151370731 created an isolated staging Worker and separate KV namespace, but the first health preflight received HTTP 429 / Cloudflare Error 1027 from the Cloudflare edge. The 1,000-device and 1,000-concurrent-quote phases did not start.
- Cloudflare documents Error 1027 as the Workers Free daily request quota being exceeded (100,000 requests/account/day, reset at midnight UTC): https://developers.cloudflare.com/workers/platform/limits/.
- The workflow deleted the ephemeral Worker and KV namespace. This is a plan-quota block, not a measured concurrency failure. Re-run after the UTC reset or use a paid isolated staging account; never disable rate limiting or point the test at production.

## Release gates still required

- Add/maintain automated tests proving direct providers are attempted before Worker, Worker is not called when a direct source succeeds, secrets are never forwarded, and direct acquisition resumes after recovery.
- Validate Android native HTTP on supported Android versions and verify RSS/API CORS fallback behavior on a physical device.
- Run the isolated staging workflow for 1,000 device registrations/syncs and 1,000 concurrent quote requests. Record p50/p95/p99, throughput, status/error distribution, cache behavior and Worker/storage/rate-limit metrics.
- Review CodeQL and dependency audit results; obtain independent security review for a strong security assurance claim.
- Do not deploy the Worker, publish an APK, merge to main, or promote a stable release until validation, staging load test, device test and owner approval are complete.

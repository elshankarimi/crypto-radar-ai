# Phone-first data flow and privacy inventory

## Binding rules

1. Public market, quote, chart, flow, unlock and news data must be fetched directly from the handset. On Android, if WebView blocks a provider request because of CORS, the native `RadarNative.fetchPublicGet` method retries from the handset using a strict HTTPS host allowlist. It does not route through Cloudflare.
2. The normal `fetchMarket` helper is handset-direct only. No market-data, research-feed or price fallback may call the Worker, even when all handset providers fail.
3. When direct sources fail, return an explicit unavailable/stale result and retry on the next scheduled refresh. Never fabricate data or send a failed public provider request through Worker.
4. Never embed API keys in the APK. CoinMarketCap's supported keyless public quote route may be called directly; the official CoinGlass API requires a private API key and is not called from the handset.
5. Probe direct providers again on subsequent feature refreshes. The app must recover to direct handset acquisition without requiring restart.
6. WebSocket liveness is based on actual market messages, not just a successful handshake. A bounded connect timeout and stale-message watchdog must close stuck sockets and trigger backoff/reconnect.

## Feature/source inventory

| Feature | Handset-direct sources / order | Worker role |
|---|---|---|
| CEX quote aggregation | KCEX, Binance, Coinbase, Bybit, KuCoin; only after this tier fails: CoinGecko, keyless CoinMarketCap, Tabdeal, Nobitex, Wallex, Bitpin | None |
| CEX chart candles (main chart) | Binance, Coinbase, Bybit, KuCoin, Nobitex | None |
| AI analyst CEX inputs | Shared direct quote aggregator; Binance, Bybit, KuCoin, Coinbase and Nobitex direct candles | AI inference only; no Worker market-data fallback |
| LIT chart candles | Binance, Bybit, KuCoin, Coinbase, Nobitex | None |
| Android floating ticker | KCEX, Binance, Coinbase, Bybit, KuCoin, CoinGecko, keyless CoinMarketCap, Tabdeal, Nobitex, Wallex, Bitpin | None |
| DEX quote / contract checks | CoinGecko and GeckoTerminal identity checks, direct CEX quote checks, DexScreener / GeckoTerminal market data | None |
| DEX volume and 24h change | DexScreener direct | None |
| DEX candles | DexScreener direct pool discovery, GeckoTerminal direct OHLCV | None |
| CEX listing search | Direct exchange listings and CoinGecko search | None |
| Institutional indicators | Direct provider jobs on handset | None |
| CEX trade flow / abnormal volume | Multiple direct exchange feeds | None |
| DEX trade flow | DexScreener and GeckoTerminal direct | None |
| Fundamentals | CoinGecko direct | None |
| Token contract security | RugCheck (Solana) or GoPlus (EVM) direct | None |
| Project news | Public RSS feeds fetched directly from handset; Android native HTTP retries if WebView CORS blocks | None |
| Token unlocks | TokenUnlocks.org and PatternPlus public feeds direct from handset | None |
| Global market metrics | CoinGecko, CoinPaprika, Alternative.me and BlockchainCenter direct | None |
| Four-year chart comparison | Direct exchange/DEX chart sources through the chart data helpers | None |

## Service-only Worker operations (not public market-data acquisition)

- AI inference: the handset gathers the selected asset's price, candles, indicators and research context; the Worker performs the requested model inference. Provider API keys remain server-side.
- Device enrollment, optional cloud alert configuration/sync, FCM registration and push delivery: require the relevant user action/feature; these are service functions, not market-data routing.
- AI provider status, release metadata and operational health: service endpoints, not market-data feeds. AI provider health is cached locally for six hours and release checks run every twelve hours to avoid unnecessary Worker calls.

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

- Add/maintain automated tests proving market-data and research feeds never call Worker, provider priority is respected, secrets are never embedded in the APK, and direct acquisition resumes after recovery.
- Validate Android native HTTP on supported Android versions and verify direct RSS/API and CORS/native transport behavior on a physical device.
- Run the isolated staging workflow for 1,000 device registrations/syncs and 1,000 concurrent quote requests. Record p50/p95/p99, throughput, status/error distribution, cache behavior and Worker/storage/rate-limit metrics.
- Review CodeQL and dependency audit results; obtain independent security review for a strong security assurance claim.
- Do not deploy the Worker, publish an APK, merge to main, or promote a stable release until validation, staging load test, device test and owner approval are complete.

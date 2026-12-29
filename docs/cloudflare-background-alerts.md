# Cloudflare background alerts and multi-device scaling

The Worker source is `cloudflare/worker.js`. Version **3.24.30** is an experimental branch until the APK build, Worker smoke tests, and device testing all pass.

## Required Cloudflare configuration

1. Worker: `crypto-radar-alerts`.
2. KV binding: `RADAR_KV` for device authentication, migration state, rate limits and shared metadata.
3. Durable Object binding: `DEVICE_REGISTRY`, backed by SQLite and migrated as `DeviceRegistryDurableObject`.
4. Native rate-limit binding: `REQUEST_LIMITER`.
5. FCM secret: `FCM_SERVICE_ACCOUNT_JSON`. Never commit the service-account JSON.
6. Cron Trigger: `* * * * *` (once per minute).
7. The legacy `NOTIFICATION_QUEUE` binding remains for compatibility; the scheduled scanner no longer enqueues one message per device.
8. GitHub Actions secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `FCM_SERVICE_ACCOUNT_JSON`. Optional provider secrets include `COINGLASS_API_KEY`, `CMC_API_KEY`, `CG_API_KEY`, and the AI-provider keys documented below.

## Multi-device notification architecture

- Device registration and configuration sync write the authenticated device record to KV and upsert the token, config and per-device alert state into a deterministic Durable Object shard.
- The registry uses **32 shards**. Each shard stores its device map and alert state in one SQLite row, rather than issuing KV reads/writes for every device on every scan.
- The once-per-minute Cron dispatches one processing request to each shard. Each shard bulk-loads its shared CEX ticker set, reuses quote/flow caches across devices, evaluates its registered devices with bounded concurrency, then persists changed state once.
- New registrations and configuration changes update only the relevant shard. A one-time v3 backfill migrates existing KV device records before sharded processing starts.
- FCM OAuth access tokens are cached in the Worker isolate instead of being minted separately for each notification.
- New or rotated FCM registration tokens remain pending until the device receives a random 256-bit, two-minute challenge and acknowledges it through an authenticated endpoint. Only the challenge hash is stored; the candidate token is promoted after successful proof. A previously verified token remains active during rotation.
- Android handles the data-only proof message in a native service that extends Capacitor’s Firebase messaging service. It decrypts the per-device credential with the Android Keystore and posts the acknowledgement over fixed HTTPS, including when the WebView is stopped. The app polls an authenticated, rate-limited status endpoint before enabling cloud sync.
- The old queue consumer remains available for compatibility, but the normal scheduled path does not create per-device queue messages.

### Free-plan capacity budget

- 32 shards × 1,440 scans/day = **46,080 Durable Object requests/day** before registration/sync traffic.
- The current Cloudflare Durable Objects Free allowance is 100,000 requests/day; this leaves about 53,920 requests/day for device registration, sync and migration.
- At 5,000 devices, a once-daily sync would bring the simple request estimate to about 51,080 requests/day. This is a budget estimate, not a load-test guarantee.
- The practical ceiling also depends on Durable Object duration, the size of each device's rules/watchlist, FCM sends, DEX assets, and external API availability. Monitor Cloudflare usage and logs; do not describe the free tier as unlimited. For sustained higher loads or more frequent syncs, use Workers Paid or reduce the scan cadence.

## Quote-source routing and handset fallback

- DexScreener is not a general CEX fallback. Before a DEX asset can use it, the Worker verifies the exact chain, contract address, symbol and asset identity against CoinGecko, with GeckoTerminal's exact chain-and-contract token metadata, CoinPaprika's public name/symbol search (not its paid contract endpoint), live CEX quotes, and CEX catalogue coverage (KCEX, Binance, Coinbase, KuCoin, Bybit, Gate.io, OKX, Bitget and MEXC) as the independent fallback.
- If the exact asset has a verified CEX spot listing, the quote path uses the CEX source chain and skips DexScreener. If the exact contract is verified and no CEX spot market is found, the quote path may use DexScreener for that chain and contract.
- If identity or listing status cannot be verified because providers are blocked, rate-limited or unavailable, routing fails closed rather than accidentally using a same-symbol asset or a CEX-listed token's DEX pool.
- The app and Android overlay use the same fail-closed contract-verification gate for handset-side fallback. CoinPaprika is a final CEX quote fallback and is accepted only when its update timestamp is within the freshness window.
- CEX quotes are briefly cached and shared between requests; contract-verification and DEX-pool lookups have longer bounded caches to avoid repeated external calls for the same asset.
- Live quote routing follows the user-defined order: KCEX → Binance → Coinbase → Bybit → CoinGecko → KuCoin → CoinGlass → CoinPaprika → Tabdeal → Nobitex → Wallex → Bitpin → CoinMarketCap. DexScreener is eligible only after the CEX/aggregator checks confirm that the exact contract is not listed. If the Worker cannot return a fresh quote, Android follows the same order for public endpoints; CoinGlass and CoinMarketCap are skipped on-device because their private API keys must not be embedded in the APK. Wallex remains a reserved priority slot until its exact provider/API is identified.

## Other background checks

- Price and 24-hour percentage rules are evaluated on the once-per-minute scan. This is not tick-by-tick monitoring.
- Server-side order-flow checks sample recent exchange trades for configured CEX pairs; they do not prove wallet ownership or on-chain smart-money activity.
- Watchlist news is deduplicated and scanned periodically; keyword classification is not semantic AI verification.
- The optional outlook notification uses the selected CEX asset/timeframes. DEX support depends on the configured rule and source coverage.
- Price and flow alerts retain their configured repeat cooldowns. Android Doze, vendor battery management and notification permission settings can still delay display after FCM accepts a push.

## AI analysis and provider controls

- Manual AI analysis runs on the Worker and uses server-side secrets; provider keys are never sent to the APK.
- Cloudflare Workers AI is available through the `AI` binding. Optional fallback providers include Groq and Gemini. OpenAI is skipped unless `AI_ALLOW_PAID_PROVIDERS=true` is explicitly configured.
- Cloudflare Workers Free has a 10 ms CPU limit for normal Worker and Cron invocations. Durable Objects have separate request/duration quotas; check the current Cloudflare plan limits before increasing shard count or scan frequency.
- AI output is contextual analysis, not a guaranteed forecast or an automated trade instruction.

## Deployment and verification

1. Run GitHub Actions → **Deploy Cloudflare Worker**. The workflow must confirm Worker version `3.24.30`, FCM, KV, the device index, the Durable Object registry and the native rate limiter.
2. Run the Android APK workflow. Do not promote the build to stable until CI passes and the user has tested the APK.
3. Check `GET /health` and Cloudflare Worker/DO usage metrics after deployment.
4. Register more than one test device, sync different alert configurations, and confirm each device receives only its own matching alerts.
5. Confirm the logs show shard counts, active-device counts and failures. An HTTP success from sync is not proof that FCM delivered a notification.

Never store API secrets in the APK, localStorage or the public repository.

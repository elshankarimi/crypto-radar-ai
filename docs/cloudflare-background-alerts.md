# Cloudflare background alerts and flow monitoring

The Worker source is `cloudflare/worker.js`. Committing it to GitHub does **not** deploy it to Cloudflare automatically.

## Required Cloudflare configuration

1. Confirm the target Worker is `crypto-radar-alerts`.
2. Keep the KV binding named `RADAR_KV` and verify the namespace ID in `wrangler.toml` belongs to the intended account.
3. Add the Cloudflare Worker secret `FCM_SERVICE_ACCOUNT_JSON` with the Firebase service-account JSON. Never commit or paste this JSON into chat.
4. Workers AI is enabled through the `[ai]` binding in `wrangler.toml`; the default first provider is Cloudflare Workers AI with `@cf/qwen/qwen3.8-27b`. Its free allocation is 10,000 Neurons/day; on the Workers Free plan, requests stop when the allowance is exhausted. On Workers Paid, usage above that allowance is billed, so keep the account on Workers Free if you require a hard no-overage guarantee. Optional fallback secrets are `GROQ_API_KEY` and `GEMINI_API_KEY`. Optional `OPENAI_API_KEY` is used only when `AI_ALLOW_PAID_PROVIDERS` is explicitly set to `true`; leave both unset for a free-only configuration. OpenAI API billing is separate. Optionally add `TOKENOMIST_API_KEY` for the six-month cliff-unlock calendar.
5. Configure the Cron Trigger as `* * * * *` (once per minute), matching `wrangler.toml`.
6. For one-click deployment, add these repository Actions secrets in GitHub Settings → Secrets and variables → Actions:
   - `CLOUDFLARE_API_TOKEN`: Cloudflare API token with permission to edit Workers Scripts and Workers KV for the target account.
   - `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker and KV namespace.
   - `FCM_SERVICE_ACCOUNT_JSON`: the Firebase service-account JSON (keep it secret; do not commit it).
   - Optional `GROQ_API_KEY`: Groq free-plan API key.
   - Optional `GEMINI_API_KEY`: Gemini API key; free-tier eligibility and quotas depend on the Google AI Studio project.
   - Optional `OPENAI_API_KEY`: OpenAI API key. It is ignored unless `AI_ALLOW_PAID_PROVIDERS` is set to `true`.
   - Optional `AI_ALLOW_PAID_PROVIDERS`: set to `true` only if you explicitly accept paid-provider fallback. Leave unset for free-only operation.
   - Optional `TOKENOMIST_API_KEY`: enables the token unlock calendar.
   - Optional `CG_API_KEY`, `CMC_API_KEY`, `COINGLASS_API_KEY`: enable the respective paid market-data sources when available.
7. Run GitHub Actions → **Deploy Cloudflare Worker** → **Run workflow**. The workflow uploads secrets, deploys the Worker, and fails unless `/health` confirms version `3.9.0`, `aiConfigured: true`, FCM and KV.
8. Do not generate/install the next APK until the deployment workflow passes and the app reports the new Worker version with FCM configured.

## On-demand AI analysis

- The technical analysis panel includes a manual AI analysis action. It sends the selected asset, timeframe, up to 60 recent candles, indicators, and available market context to the Worker.
- The Worker uses a quality-first provider chain: Groq (GPT-OSS 120B) → Cloudflare Workers AI (Qwen 3.8 27B) → Google Gemini (3.1 Flash-Lite) → OpenAI. If no Groq key is configured, Cloudflare Workers AI is used first. Groq and Gemini are optional Worker secrets and their free-tier availability/quotas depend on the provider account. OpenAI is skipped unless `AI_ALLOW_PAID_PROVIDERS=true` is explicitly configured. The app never receives provider keys.
- Requests are limited to one per client IP every 30 seconds when KV is available. Cloudflare Workers AI has a 10,000-Neuron daily free allocation; once exhausted on Workers Free, it falls through to configured providers. Workers Paid accounts can incur overage charges. OpenAI and all other paid-provider fallback are disabled unless configured.
- AI output is a contextual analysis, not a trained proprietary trading model, guaranteed forecast, or automated trade instruction.

## What runs in the background

- Price and 24-hour percentage rules for Binance spot CEX pairs and up to 20 DEX assets with active rules are evaluated once per minute. If the bulk Binance ticker request fails, the Worker falls back to individual pair requests so one endpoint failure does not stop the alert scan.
- An optional selected-token outlook notification can be enabled in the app at a two- or three-hour cadence. It uses Binance candles for a CEX watchlist pair and reports a simple EMA9/EMA21 and six-candle momentum bias (bullish, bearish, or neutral); it is contextual market information, not a guaranteed forecast. DEX pairs are not currently supported for this periodic report. DEX alerts use the most liquid DexScreener pool quote and its reported 24-hour change; coverage depends on pool/API availability.
- Server-side order-flow imbalance checks run every five minutes for up to 20 CEX spot pairs.
- Important watchlist news is checked every ten minutes for both CEX and DEX watchlist assets and can send up to three deduplicated push notifications per scan. Detection uses high-impact headline keywords (security incidents, regulatory actions, ETF/listing/delisting and major network events), not semantic AI classification.
- The app's news-alert toggle is synced to the Worker; turning it off stops background news pushes without disabling price or flow alerts.
- Flow checks sample up to 1,000 recent Binance aggregate trades per pair and require a minimum sampled notional plus strong taker-buy/taker-sell and large-trade imbalance.
- Flow alerts are exchange-level proxies. They do not identify wallet owners, prove whale identity, or establish on-chain smart-money activity.
- Token unlock events are fetched from Tokenomist API v4 when `TOKENOMIST_API_KEY` is configured; v4 reports cliff events, not continuous linear emissions.
- Push delivery requires a valid FCM service account and a registered Android FCM token. The current prototype stores one device token in KV.
- Price rules have a six-hour repeat cooldown; flow alerts have a 30-minute per-pair cooldown.

## Verification

1. Open `GET /health`; it should return Worker version `3.9.0`, `fcmConfigured: true`, and `kvConfigured: true`.
2. Enable Android notifications and allow notification permission.
3. Confirm the app reports successful cloud sync. The health endpoint should also show `aiConfigured: true`.
4. Create a test price rule close to the live price and verify the push after the next cron run.
5. Confirm the Worker logs show successful FCM delivery. Do not treat an HTTP success from sync as proof that a notification was delivered.

## Security and operating limits

- The prototype currently supports one registered device. A production multi-user deployment needs per-device registration/authentication, token lifecycle management, abuse controls and stronger access boundaries.
- Binance API availability, rate limits and regional network access affect evaluation.
- A once-per-minute Cron does not provide tick-by-tick alerts. The five-minute flow scanner samples recent trades, not the complete five-minute trade tape.
- Android Doze, vendor battery management and notification settings can delay display even after FCM accepts a message.
- Do not store API secrets in the APK, localStorage or public repository.

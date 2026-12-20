# Cloudflare background alerts and flow monitoring

The Worker source is `cloudflare/worker.js`. Committing it to GitHub does **not** deploy it to Cloudflare automatically.

## Required Cloudflare configuration

1. Confirm the target Worker is `crypto-radar-alerts`.
2. Keep the KV binding named `RADAR_KV` and verify the namespace ID in `wrangler.toml` belongs to the intended account.
3. Add the Cloudflare Worker secret `FCM_SERVICE_ACCOUNT_JSON` with the Firebase service-account JSON. Never commit or paste this JSON into chat.
4. Optionally add `TOKENOMIST_API_KEY` as a Cloudflare Worker secret to enable the six-month cliff-unlock calendar. Tokenomist API access requires a plan/key; the app never stores this key.
5. Configure the Cron Trigger as `* * * * *` (once per minute), matching `wrangler.toml`.
6. For one-click deployment, add these repository Actions secrets in GitHub Settings → Secrets and variables → Actions:
   - `CLOUDFLARE_API_TOKEN`: Cloudflare API token with permission to edit Workers Scripts and Workers KV for the target account.
   - `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker and KV namespace.
   - `FCM_SERVICE_ACCOUNT_JSON`: the Firebase service-account JSON (keep it secret; do not commit it).
   - Optional `TOKENOMIST_API_KEY`: enables the token unlock calendar.
7. Run GitHub Actions → **Deploy Cloudflare Worker** → **Run workflow**. The workflow uploads secrets, deploys the Worker, and fails unless `/health` confirms version `3.4.0`, FCM and KV.
8. Do not generate/install the next APK until the deployment workflow passes and the app reports the new Worker version with FCM configured.

## What runs in the background

- Price and 24-hour percentage rules for Binance spot CEX pairs are evaluated once per minute.
- Server-side order-flow imbalance checks run every five minutes for up to 20 watchlist assets (CEX and DEX, using their symbol and project name).
- Important watchlist news is checked every ten minutes and can send up to three deduplicated push notifications per scan. Detection uses high-impact headline keywords (security incidents, regulatory actions, ETF/listing/delisting and major network events), not semantic AI classification.
- The app's news-alert toggle is synced to the Worker; turning it off stops background news pushes without disabling price or flow alerts.
- Flow checks sample up to 1,000 recent Binance aggregate trades per pair and require a minimum sampled notional plus strong taker-buy/taker-sell and large-trade imbalance.
- Flow alerts are exchange-level proxies. They do not identify wallet owners, prove whale identity, or establish on-chain smart-money activity.
- Token unlock events are fetched from Tokenomist API v4 when `TOKENOMIST_API_KEY` is configured; v4 reports cliff events, not continuous linear emissions.
- Push delivery requires a valid FCM service account and a registered Android FCM token. The current prototype stores one device token in KV.
- Price rules have a six-hour repeat cooldown; flow alerts have a 30-minute per-pair cooldown.

## Verification

1. Open `GET /health`; it should return Worker version `3.4.0`, `fcmConfigured: true`, and `kvConfigured: true`.
2. Enable Android notifications and allow notification permission.
3. Confirm the app reports successful cloud sync.
4. Create a test price rule close to the live price and verify the push after the next cron run.
5. Confirm the Worker logs show successful FCM delivery. Do not treat an HTTP success from sync as proof that a notification was delivered.

## Security and operating limits

- The prototype currently supports one registered device. A production multi-user deployment needs per-device registration/authentication, token lifecycle management, abuse controls and stronger access boundaries.
- Binance API availability, rate limits and regional network access affect evaluation.
- A once-per-minute Cron does not provide tick-by-tick alerts. The five-minute flow scanner samples recent trades, not the complete five-minute trade tape.
- Android Doze, vendor battery management and notification settings can delay display even after FCM accepts a message.
- Do not store API secrets in the APK, localStorage or public repository.

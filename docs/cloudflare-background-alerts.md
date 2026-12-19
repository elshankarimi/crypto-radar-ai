# Cloudflare background-alert setup

The Worker source is `cloudflare/worker.js`. This configuration is provided as a reproducible reference; adding it to GitHub does **not** deploy it to Cloudflare automatically.

## Cloudflare Worker bindings

In the `crypto-radar-alerts` Worker:

1. Bind the KV namespace as **Variable name** `RADAR_KV`.
2. Add these as **Secrets**, never as plain-text variables:
   - `APP_API_KEY`: a long random value.
   - `FCM_SERVICE_ACCOUNT_JSON`: the complete Firebase service-account JSON.
3. Add a Cron Trigger: `*/5 * * * *` (every five minutes).
4. Deploy the Worker again after changing code, bindings, secrets, or triggers.

The service account needs permission to send Firebase Cloud Messaging messages for the Firebase project. Never commit the service-account JSON or paste its private key into chat.

## Important current behavior

- `/health` is a public health check.
- `/api/register` stores one FCM device token; this prototype currently supports one device.
- `/api/sync` stores enabled price rules and CEX watchlist symbols.
- Scheduled evaluation currently supports Binance spot symbols and **price** rules only. Percentage-change rules and DEX tokens are not evaluated server-side yet.
- A five-minute Cron means alerts are evaluated at most every five minutes, not tick-by-tick.
- The current shared `APP_API_KEY` is a prototype gate, not strong device authentication if embedded in an APK. Do not treat it as a production security boundary.
- The app still needs to send its FCM registration token and rule/watchlist updates to this Worker. Do not claim background alerts are operational until that integration and an end-to-end FCM test are complete.

## Wrangler deployment

The `wrangler.toml` file is a template. Replace the KV namespace placeholder with the namespace ID shown by Cloudflare. Deploy with Wrangler only after logging in to the correct Cloudflare account and confirming the target Worker name. The dashboard can also be used to configure the binding and Cron Trigger manually.

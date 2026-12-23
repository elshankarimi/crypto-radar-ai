# Security and privacy notes

## Required Cloudflare Worker secret

The push-registration endpoint is protected by a private enrollment secret. Configure a strong random value as the Worker secret named `DEVICE_ENROLLMENT_SECRET` before deploying this version.

Generate one locally, for example:

```sh
openssl rand -hex 32
```

Store the value as the GitHub Actions repository secret `DEVICE_ENROLLMENT_SECRET`. The deploy workflow uploads it to the `crypto-radar-alerts` Worker. Alternatively, configure it directly in Cloudflare Workers & Pages → crypto-radar-alerts → Settings → Variables and Secrets. Never put the value in Git, the app bundle, a public issue, or a normal environment variable. Enter it only in the app's password field when pairing the device. It is held in app memory for the current session and is not written to local storage. The already-paired device can refresh the same FCM token without re-entering the secret; changing to a different token requires the secret again.

The Worker also needs its existing `RADAR_KV` binding. New device enrollment or token replacement fails closed if the KV binding or enrollment secret is missing. Enrollment attempts are rate-limited by client IP; the existing paired token can be refreshed without re-enrollment.

## Data handling

- AI analysis sends the selected asset's symbol/name, market and timeframe, recent price/indicator data, OHLCV candles, and available fundamentals, flow, news, token-security findings, and cycle-comparison data to the Worker. The Worker uses its configured Cloudflare AI binding and may use configured third-party AI fallbacks (Groq, Gemini, or OpenAI). Do not submit personal details, wallet seed phrases, private keys, exchange credentials, or other secrets.
- Market and research requests made directly by the app expose the device IP to the corresponding public data providers as part of normal HTTPS requests. The Worker hashes the client IP for rate-limit keys; Cloudflare may separately process request metadata under its own service terms.
- Watchlists, alert rules, panel preferences (including page placement and manual order), and the local signal journal are stored on the device in browser storage. They are not encrypted end-to-end; device encryption and a strong screen lock are recommended.
- The interface uses system fonts and does not fetch Google Fonts, avoiding an extra third-party font request.
- When cloud alerts are enabled, the app sends the watchlist, enabled alert rules, and the FCM device token to the Worker. The Worker stores the device token and alert configuration in Cloudflare KV so scheduled alerts can run.
- The CoinGecko Demo API key is held in session storage rather than persistent local storage.
- The FCM token is held in memory by the app and is not persisted in browser local storage.
- The optional Android floating ticker requires the user to grant the special “display over other apps” permission and runs a foreground service while enabled. It stores up to 20 selected ticker entries (symbol/price and, for DEX assets, chain/contract address) in app-private SharedPreferences; it sends quote lookups to the Worker but does not send the local VPN/Wi-Fi/cellular status.
- Public market/research endpoints expose public market data only. AI analysis is IP-rate-limited; never send wallet seed phrases, private keys, exchange API secrets, or other credentials in analysis payloads.

## Account and isolation model

The current app has no sign-in or per-user identity. Cloud alert state uses one shared `device_token` and shared alert/watchlist records in the Worker KV namespace. This is suitable only for a single owner/device workflow; do not offer the current deployment as a public multi-user service. Multi-user support requires authenticated identities, per-user KV keys, authorization on every sync/read/write route, and a migration plan for existing records.

## Operational checklist

1. Add `DEVICE_ENROLLMENT_SECRET` to GitHub Actions secrets before running the deploy workflow, or configure it directly as a Cloudflare Worker secret.
2. Rotate any API keys that were ever committed to the repository or shared publicly.
3. Review Cloudflare Worker logs and usage for unexpected AI requests or push sends.
4. Keep GitHub Actions permissions minimal and enable secret scanning in repository settings. Dependabot updates are configured for npm and GitHub Actions.
5. Keep `package-lock.json` committed and use `npm ci` in CI so dependency resolution follows the lockfile.
6. Treat automated token-contract checks as screening signals, not proof that a token is safe.

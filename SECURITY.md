# Security and privacy notes

## Device identity and enrollment

- Each Android installation creates a random 256-bit device secret and a separate random device ID. The device ID is an identifier, not an authentication secret.
- The device secret is encrypted at rest with AES-GCM using a key held by Android Keystore. It is not stored in browser localStorage. The app keeps the decrypted value in memory while it is needed.
- First enrollment uses `POST /api/register` with the device ID, device secret and Firebase Cloud Messaging token. The Worker hashes the secret and stores the hash with that device's FCM token in its assigned Durable Object shard. Legacy KV device records are read only for migration. A later token refresh must present the same secret; another secret cannot claim an existing device ID.
- The first-enrollment endpoint does not use a shared `DEVICE_ENROLLMENT_SECRET`. Older documentation referring to that Worker secret and an in-app password field was obsolete. Do not add a shared enrollment secret to the APK.
- Enrollment is rate-limited by client IP. Sync and test-push routes require `x-device-id` and `x-device-secret`; the Worker verifies the stored secret hash using a constant-time comparison.
- The Worker uses Cloudflare's native approximate per-location Rate Limiting binding for request throttling. It does not write per-request rate-limit counters into KV or call a Durable Object for every API request.
- Device registration, authentication and cloud-sync state use 32 sharded Durable Objects rather than per-user KV writes or one global registry object. Each shard stores only its own device IDs, FCM tokens, secret hashes, configuration and processing state. Existing per-device KV records are supported as a legacy migration source; new enrollments and syncs do not consume per-user KV write quota. Registry membership alone is not an authentication source.

## Data sent to services

- Cloud alert sync is disabled by default and requires separate in-app consent, independent of Android notification permission. Only after consent does the app send the watchlist, enabled alert rules, selected news/summary settings and notification preferences to the Worker. The Worker stores each installation's data in one of 32 sharded Durable Objects, selected by device ID; a device must also prove possession of its secret before accessing its configuration.
- Users can disable cloud alert sync in the alert panel. The app calls the authenticated `POST /api/unregister` endpoint, which verifies the per-device secret and deletes that installation's FCM token, cloud configuration, and sharded registry record (including any matching legacy KV record). This does not delete the user's local watchlist or local alert rules.
- The FCM token is sent to the Worker and stored in the device's Durable Object shard so scheduled notifications can be delivered. It is held in app memory rather than persistent browser localStorage.
- AI analysis sends the selected asset's symbol/name, market and timeframe, recent price/indicator data, OHLCV candles, and available fundamentals, flow, news, token-security findings and cycle-comparison data to the Worker. The Worker uses its configured Workers AI binding and may use configured third-party AI fallbacks. Provider credentials remain in Cloudflare Worker secrets. Personal learning profiles and trading-performance statistics remain on-device and are not included in the remote AI request.
- Market-data acquisition is handset-first: CEX quotes/candles, DEX data, fundamentals, token-security checks, public news RSS and public unlock feeds are requested from the phone directly against their listed providers first. The ordinary network helper never calls the Worker. A feature may invoke an explicit emergency Worker fallback only after its complete applicable direct-provider chain fails; the app then probes direct providers again and resumes handset-direct requests when they recover. On Android, if WebView blocks a direct request due to CORS, the native plugin retries it from the handset through a strict HTTPS host allowlist; this is still direct device-to-provider traffic, not a Worker proxy.
- The emergency market proxy receives only an allowlisted public HTTPS GET URL. API-key, authorization, token and secret headers/parameters are blocked from proxying; the optional CoinGecko demo key is stripped before a proxy retry. Worker-only AI inference, optional cloud alerts/device sync, push delivery, release metadata and emergency fallbacks are separate service functions, not the normal market-data acquisition route.
- Direct RSS requests are attempted from the handset across the configured public feeds. The Worker RSS aggregator is called only if all direct RSS feeds fail; a successful direct feed set with no matching news is treated as a valid empty result, not a reason to proxy.
- Public token-unlock feeds (TokenUnlocks.org and PatternPlus) are queried directly from the handset first. Worker unlock aggregation is used only if all direct public unlock feeds are unavailable; API credentials for optional paid providers remain on the Worker and are not shipped to the APK.
- Cloudflare receives the client IP for Worker requests and hashes it for rate-limit keys. When a request is proxied through the Worker, upstream market providers normally see Cloudflare egress IPs; if the app falls back to a direct handset request, the selected provider can see the device's public IP and requested asset identifiers. Cloudflare may separately process request metadata under its service terms.
- Android network routing sends the Worker a binary `networkMode` query value (`vpn` or `fallback`) to select appropriate upstream fallback behavior. It does not send Wi-Fi names, cellular identifiers, VPN provider names, or precise location.
- Watchlists, alert rules, preferences and the local signal journal are stored on-device in app/browser storage. They are protected by Android app sandboxing and device-level encryption, but are not separately encrypted by the app. New exported backups use AES-256-GCM with a passphrase-derived key (PBKDF2-HMAC-SHA-256, 600,000 iterations, random 16-byte salt and 12-byte nonce). The passphrase is never stored by the app. Older plaintext backups remain importable only after an explicit warning; users should migrate them to a newly encrypted backup and securely delete old copies.
- The optional CoinGecko Demo API key is held in session storage rather than persistent local storage.
- The floating ticker requires the user's explicit “display over other apps” permission and runs a foreground service while enabled. It stores up to eight ticker rows in app-private SharedPreferences. It requests quotes through the Worker and, if necessary, directly from public CEX or DEX market endpoints. The service uses a binary VPN/fallback mode indicator; it does not transmit the user's network name or location. Shared edge caches store only public market quotes, indicators, RSS/news and unlock-provider data with short provider-appropriate TTLs; live quotes are cached for up to ten seconds per Cloudflare location. Device IDs, FCM tokens, device secrets and per-device notification state are never placed in these shared caches. Public feed caching uses Cloudflare Cache API rather than repeated KV writes.

- The app does not request `REQUEST_INSTALL_PACKAGES` and does not install APKs itself. The in-app updater validates the official GitHub release URL, then opens it in the system browser; the user downloads and manually opens the APK through Android's installer. This avoids granting the app broad sideload-install capability.

## Isolation model and limitations

- The app has no user account or sign-in identity. Isolation is per installation/device, not per human account. Different installations receive independent device IDs, secrets, FCM tokens and cloud configuration; there is no account-level cross-device sync.
- Initial device enrollment is intentionally self-service and does not require a shared secret embedded in the public APK. Rate limits reduce automated abuse but cannot prove that a new registration belongs to a particular person. Do not treat this as an authenticated public multi-tenant account system.
- Public market-data endpoints are intentionally accessible without device authentication. Device configuration sync and test-push operations require the per-device secret.
- The floating overlay batches up to six manually selected CEX spot assets into one Worker request; AUTO mode is limited to two assets per batch to stay within the Workers Free subrequest budget. Batch quotes are rate-limited per client IP and use a ten-second public edge cache. The Android overlay refreshes on a 60-second cadence while the RARE WebSocket remains live; this reduces backend request volume but does not remove Cloudflare's plan-level daily/monthly request quotas.
- The app's Content Security Policy restricts script sources and limits outbound connections to the app and known API hosts. Android cleartext traffic is disabled and app backup is disabled in the generated manifest.

## Operational checklist

1. Keep `FCM_SERVICE_ACCOUNT_JSON` and optional market/AI provider API keys in Cloudflare Worker secrets only. Never commit service-account JSON, API keys, signing keys or private credentials.
2. Keep `DEVICE_REGISTRY` and `RATE_LIMITER` configured as declared in `wrangler.toml`. `RADAR_KV` remains for legacy-device migration and compatibility, not routine new-device registration or sync writes.
3. Confirm `GET /health` reports `kvReadable: true`, `deviceStorageConfigured: true`, `deviceRegistryConfigured: true` and `requestLimiterReadable: true`. A configured binding alone is not proof that its storage is readable.
4. Review Worker logs, queue retries and usage for unexpected AI requests, emergency proxy requests, enrollment attempts or push sends.
5. Keep the handset-direct provider inventory and fallback tests current; verify that recovery probes restore direct routing without an app restart.
5. Rotate any API keys that were ever committed to the repository or shared publicly.
6. Keep GitHub Actions permissions minimal, enable secret scanning, and review dependency and workflow updates.
7. Keep `package-lock.json` committed and use `npm ci` in CI so dependency resolution follows the lockfile.
8. Treat automated token-contract checks as screening signals, not proof that a token is safe.


## Security controls and scope

- The Worker API uses an explicit CORS origin allowlist for the Android WebView origin ('https://localhost'); wildcard origin access is not permitted. State-changing cloud operations require the per-device secret in custom headers. The app does not use browser cookies for authentication, so a synchronizer-style CSRF token is not applicable; origin restrictions and non-simple authenticated headers are the browser CSRF controls.
- Worker responses include Strict-Transport-Security (without includeSubDomains on the shared workers.dev domain), X-Content-Type-Options, X-Frame-Options, a restrictive API Content-Security-Policy, Referrer-Policy and Permissions-Policy. The app shell also has its own Content Security Policy.
- Public API request bodies are streamed and capped at 1 MB before route parsing. Sensitive routes retain smaller route-specific limits and schema validation. Upstream proxy responses are separately capped.
- Per-route Cloudflare native rate limits protect enrollment, cloud sync, AI analysis, translation, search and other Worker APIs. Public read-only market routes may fail open if the native limiter is unavailable to preserve market visibility; this is not a volumetric DDoS defense. Use Cloudflare WAF / DDoS protections and monitor account-level quotas for public launch.
- The Worker emits structured, payload-free security events for rejected origins, oversized requests, rate-limit denials and device-authentication failures. These are runtime logs, not a durable SIEM. Configure Cloudflare Logpush/retention and alerting before relying on them for incident forensics.
- GitHub CodeQL default code scanning is enabled and the active main-branch ruleset requires its security checks; no duplicate custom CodeQL workflow is added. Gitleaks scans branches; npm audit runs in source validation; Dependabot checks npm and GitHub Actions dependencies weekly. An isolated-staging DAST/API smoke suite checks CORS, security headers, request-size limits and device access control. This smoke suite is not a substitute for a full OWASP ZAP or penetration test.
- The application has no human user accounts, administrator login, password database, payment-card fields or server-side file-upload feature.
- The active GitHub Protect-main ruleset blocks direct branch updates, deletion and non-fast-forward pushes, and requires pull requests plus CodeQL checks. Its current required-approval count is zero; require at least one independent approval before accepting outside contributions or treating PR review as a security gate. 2FA therefore is not an in-app feature. Require phishing-resistant MFA/passkeys or TOTP on the GitHub, Cloudflare and Firebase accounts that administer the project.
- Backup import is a local file operation, not a server upload. The app accepts JSON backup files up to 8 MB, validates the backup envelope and normalizes supported fields before writing app settings. It does not execute uploaded content or render it as HTML.
- Cloudflare Durable Objects and KV are managed platform storage; the app does not store payment-card numbers or user passwords. Per-device secrets are hashed on the Worker before persistence; the FCM registration token must remain recoverable by the notification service and is protected by the Cloudflare storage platform.

## Incident response

1. **Triage:** record the UTC time, affected app/Worker version, endpoint, sanitized event code and suspected impact. Do not copy device secrets, FCM tokens, API keys or personal watchlists into an issue or chat.
2. **Contain:** disable the affected Worker route or revoke the affected device registration. If a signing key, provider key or Cloudflare credential may be exposed, treat it as compromised immediately.
3. **Rotate:** rotate the relevant Cloudflare/Firebase/provider secret and GitHub Actions credential; revoke old credentials and verify the new secret is active before re-enabling the route.
4. **Recover:** deploy a reviewed fix, run CI/SAST and isolated-staging DAST checks, verify Worker health and perform a minimal production smoke test.
5. **Notify:** assess affected users and applicable disclosure obligations; publish a concise incident notice without exposing exploit details or personal data.
6. **Learn:** preserve permitted runtime logs, document root cause and corrective actions, and add a regression test so the issue cannot silently recur.

## Security review applicability

The project is a mobile market-data client with optional per-installation cloud notifications, not a conventional account-based web application. Controls such as in-app 2FA, password hashing, payment-card protection and server-side upload scanning are not applicable to features that do not exist. Reassess this scope before introducing accounts, payments, remote user files or cross-device identity.


## Vulnerability reporting contact

Please report suspected security vulnerabilities privately to **love.elshan@gmail.com**. Do not include API keys, signing keys, device secrets, FCM tokens or personal data in the initial report. The project owner must confirm that this inbox is monitored and establish a response/triage process before broad public distribution.

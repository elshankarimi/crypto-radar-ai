# Crypto Radar AI — Security audit (2026-12-28)

**Scope:** source branch `security/v3.24.57-defense-in-depth`, experimental version 3.24.57. The approved stable baseline remains v3.24.55. This report is not a certification or penetration-test attestation.

## Findings against the 18-item checklist

| # | Control | Assessment | Evidence / remaining work |
|---:|---|---|---|
| 1 | SAST / DAST | **Partly covered; improved** | GitHub CodeQL default code scanning is enabled and required by the active main ruleset. The current main commit's CodeQL checks passed. Candidate branch source validation, Gitleaks and isolated-staging DAST/API smoke checks passed. The candidate PR is still draft, so default CodeQL PR analysis has not yet been triggered. A full OWASP ZAP scan and independent penetration test remain outstanding. |
| 2 | Rate limiting | **Implemented; bounded caveat** | Per-route Cloudflare native limits already cover enrollment, sync, unregister, push tests, AI analysis, translation, market routes and research. Health and release metadata limits were added. Public market read routes may fail open if the limiter service is unavailable to preserve data visibility; this is not a substitute for Cloudflare volumetric DDoS/WAF protection. |
| 3 | Encryption at rest | **Partly covered** | The per-install device secret is encrypted with AES-GCM using Android Keystore. Android app-private storage is protected by OS sandboxing/device encryption, but ordinary local settings are not separately encrypted by the app. New exported backups are encrypted with AES-256-GCM and PBKDF2-HMAC-SHA-256 (600,000 iterations); older plaintext backups require an explicit import warning. No password database exists. |
| 4 | Input validation / injection | **Implemented in relevant paths; regression-tested** | Worker routes validate identities, symbols, payload shape and array bounds; request bodies are capped at 1 MB before route parsing, with smaller route-specific limits. SQL statements inspected are static or parameter-bound. React renders text through its normal escaping path; API responses receive a restrictive CSP. |
| 5 | Dependency scanning | **Implemented** | CI runs `npm audit --audit-level=moderate`; latest candidate validation reported zero vulnerabilities. Dependabot is configured weekly for npm and GitHub Actions. |
| 6 | 2FA | **Not applicable inside the app** | The app has no human login/admin account. Enable phishing-resistant MFA/passkeys or TOTP on GitHub, Cloudflare and Firebase administrator accounts; their account-level MFA state is not verified by this code audit. |
| 7 | Security logs | **Partly implemented** | Worker now emits payload-free structured events for rejected origins, oversized requests, rate-limit denials and device-auth failures. They are runtime logs, not a durable SIEM. Cloudflare Logpush/retention and alerting still need operator configuration. |
| 8 | Old / vulnerable libraries | **Monitored** | `npm audit` is clean on the candidate and Dependabot checks weekly. No blanket version upgrades were made solely because a dependency is old; upgrades should be vulnerability- and compatibility-driven. |
| 9 | Security documentation | **Implemented** | `SECURITY.md` now documents architecture, scope, limitations, security controls and incident response. This audit matrix records the checklist disposition. |
| 10 | CORS | **Fixed in candidate Worker** | Wildcard `*` was removed. Browser access is restricted to the Android WebView origin `https://localhost`; unknown origins are rejected. |
| 11 | CSRF | **Covered by architecture** | The app does not use cookie-based authentication. Sensitive cloud actions require a per-device secret in a custom header, and browser origins are restricted. A separate synchronizer CSRF token is not applicable to this non-cookie API design. |
| 12 | HTTP security headers | **Implemented in candidate Worker** | API responses include HSTS (without `includeSubDomains` on shared `workers.dev`), `X-Content-Type-Options`, `X-Frame-Options`, restrictive CSP, `Referrer-Policy` and `Permissions-Policy`. |
| 13 | Request-size limits | **Implemented** | Worker streams and caps public POST/PUT/PATCH bodies at 1 MB before route parsing; sensitive routes retain smaller limits. DAST verified an oversized request receives HTTP 413. |
| 14 | Secure database backups | **Not a conventional app feature** | There is no central user-profile/payment database or app-managed database backup pipeline. Cloudflare Durable Objects/KV hold notification registry state; device enrollment can be recreated. User-exported settings backups are now encrypted as described above. |
| 15 | Hashing sensitive data | **Applied where appropriate** | Per-device secrets are SHA-256 hashed before Worker persistence and compared in constant time. The app does not store payment-card numbers or user passwords. FCM tokens must remain recoverable for push delivery and are stored in the managed notification registry. |
| 16 | Uploaded-file scanning | **No server upload surface** | The Worker has no user file-upload endpoint. Backup import is local only, limited to 8 MB, parsed as JSON and normalized before settings are written. There is no server-side file store to scan with antivirus. |
| 17 | Access control | **Implemented with one governance gap** | Cloud routes require per-device authentication; public market endpoints are intentionally read-only. The active GitHub Protect-main ruleset blocks direct updates/deletion/non-fast-forward pushes and requires PRs plus CodeQL checks. It currently requires **zero approving reviews**; configure at least one independent approval if reviewer separation is required. Public repository viewers are read-only by default. |
| 18 | Transport encryption | **Implemented** | App market/feed routing accepts HTTPS only; Android cleartext traffic is disabled; Capacitor Android origin uses HTTPS; Worker responses add HSTS. |

## Verification performed

- Candidate source validation: `npm audit` — zero vulnerabilities; TypeScript/Vite build passed; LIT test suite **124/124 passed**.
- Gitleaks branch scan passed.
- v3.24.57 APK build completed and passed signature verification. APK signing certificate SHA-256 matches the trusted certificate: `9ba621174b0d341373b5bf6982c041ddce5ad09a955e64dbebdcfe87e1bbcf06`. APK SHA-256: `a5a527617e399a2984448db7105ace8d5353ad740607a886f1699f7ddf20f2ef`. The prerelease was published and the in-app updater successfully detected v3.24.57. An earlier publication attempt returned HTTP 403; the workflow was corrected to use the scoped workflow token and the final run succeeded.
- Isolated staging DAST/API smoke run **52329058867** passed:
  - security response headers
  - allowed/blocked CORS preflight
  - cloud-sync authentication
  - streamed request-size rejection
  - isolated Worker and KV cleanup succeeded
- No 1,000-user load test was run as part of this DAST run.

## Deployment and release gates

- These Worker hardening changes have been tested in isolated staging only. They have **not** been deployed to the production Worker.
- The production Worker must be reviewed and deployed separately before claiming the new CORS, request-size, logging and unregister behavior is live for users. Until that deployment, the candidate app's remote cloud-unregister behavior is not guaranteed on production.
- The candidate PR is draft and must not be merged or promoted to stable until the signed APK, updater visibility, default CodeQL PR scan, device testing and remaining operational controls are verified.
- v3.24.55 remains the approved stable baseline; v3.24.57 is experimental.

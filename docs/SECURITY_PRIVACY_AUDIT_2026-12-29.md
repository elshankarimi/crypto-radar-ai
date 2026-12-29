# Security and privacy audit — Crypto Radar AI v3.24.74

**Review date:** 2026-12-29  
**Reviewed source:** `main` baseline commit `03d70a3b3e1666d122442a6e06f5a658b3f9a618`, cross-checked against the public-readiness branch.  
**Purpose:** evidence-based source and CI review. This is not a certification, a full penetration test, or a physical-device assessment.

## Executive result

The automated source checks observed for the same application source passed: Gitleaks, `npm audit --audit-level=moderate`, TypeScript/Vite production build, LIT unit tests, Worker syntax validation, and Wrangler queue configuration validation. The review also inspected the Android native transport and device-secret storage, backup cryptography, browser/native network allowlists, Worker device authentication/rate limiting, and the staging DAST test script.

No confirmed critical or high-severity exploitable issue was established by this review. This statement is limited to the evidence below; it does not mean that no vulnerabilities exist.

## Automated checks

| Check | Result | Evidence / scope |
|---|---|---|
| Gitleaks secret scan | PASS | GitHub Actions run 52605819511, PR #108 head `7e1632f4dd173991233f9acd5eec33d0e2a624d4`; job completed successfully. |
| npm audit | PASS at configured threshold | GitHub Actions run 52605819553; `npm audit --audit-level=moderate` completed successfully. No Moderate-or-higher advisory blocked the command; this is not a claim that every dependency has zero advisories. |
| TypeScript/Vite build | PASS | Same validation run; production build completed successfully. |
| Unit/regression tests | PASS | Same validation run; `npm run test:lit` completed successfully: 169 tests passed, 0 failed, including backup cryptography and Worker Durable Object tests. |
| Worker syntax and queue config | PASS | Same validation run; both validation steps completed successfully. |
| CodeQL | PASS / ALERT INVENTORY NOT VERIFIED | CodeQL analysis for Java/Kotlin, Python, JavaScript/TypeScript and Actions completed successfully on PR #108 head `7e1632f4dd173991233f9acd5eec33d0e2a624d4` (run 52605811810). The open-alert inventory was not retrievable; no claim is made that the alert list is empty. |
| Current-version staging DAST | NOT RUN | The DAST script was syntax-validated and expanded to test unauthenticated sync, unregister and test-push endpoints. A workflow-condition defect was identified and corrected on PR #108: manual dispatch now executes DAST for both security-only and load-test modes, and the security-only preflight flag now respects manual dispatch from this branch. A live staging execution has not yet been run. |
| Android Java compile | PASS | Android native source compilation completed successfully in workflow run 52605479173; no APK packaging was performed. |
| Android device matrix | NOT RUN | Requires physical devices and hands-on validation. |
| 100–1,000 client load test | NOT RUN | The prior staging attempt stopped at Cloudflare HTTP 429 / Error 1027 during health preflight. No concurrency phase ran; this is not a capacity measurement. |

## Source controls observed

### Android and local data

- The per-install device secret is encrypted using AES-GCM with a key stored in Android Keystore.
- New exported backups use AES-256-GCM, a random 16-byte salt, a random 12-byte nonce, and PBKDF2-HMAC-SHA-256 with 600,000 iterations. The current minimum passphrase length is 12 characters.
- Backup decryption validates the envelope, algorithm parameters and size limits before decrypting.
- The ordinary watchlist, alert rules and preferences are stored locally in app/browser storage. They are not separately encrypted by the app; protection relies on Android's application sandbox and device-level encryption.
- Native direct HTTP requests are HTTPS-only, host-allowlisted, limited to three redirects that must also pass the allowlist, and capped at 2 MB per response.

### Network and Worker

- The app's direct market-data helper restricts HTTPS hosts and GET methods. Worker calls use a separate route/method allowlist.
- The emergency market proxy blocks credential-bearing headers and sensitive query parameters; the optional CoinGecko demo key is stripped before proxy fallback.
- The Worker hashes device secrets before persistence and uses constant-time comparisons for device authentication.
- Cloud sync and unregister routes require per-device credentials and have rate limits. Optional cloud alert sync is separately consent-gated in the app.
- The Worker includes request-size limits, CORS origin checks and security response headers. The current automated DAST script checks selected headers, allowed/blocked CORS preflight, unauthenticated sync rejection and oversized request rejection; it is a smoke suite, not a complete OWASP ZAP or penetration test.

## Privacy observations

- The app has no human user account or sign-in identity.
- Optional cloud alert sync sends watchlist, alert rules and selected notification settings only after separate consent. The FCM token is used for push delivery.
- Direct handset requests can expose the device's public IP and requested public asset identifiers to the selected market-data provider. Requests sent to the Worker expose the client IP to Cloudflare.
- The app's outbound connections to market-data, infrastructure and optional AI providers are not third-party app integrations. Provider-specific retention and privacy terms still need review.
- The repository contains a Firebase client configuration. The visible Firebase API key is client configuration, not by itself a server credential; Google Cloud/Firebase key restrictions and project settings were not independently verified.
- No explicit analytics dependency was found in the inspected `package.json`; this alone does not prove that no telemetry is present in every generated native dependency or deployed service.

## Findings and follow-up

| Severity | Finding | Status |
|---|---|---|
| INFO | CI secret scan, dependency threshold check, build, unit tests and Worker configuration validation passed. | Verified |
| LOW / hygiene | `android-native/RadarNativePlugin.java` sends a static User-Agent string identifying version 3.24.71 while the app baseline is 3.24.74. No credential exposure was observed from this mismatch; update it in a separately tested code change. | Open |
| REVIEW REQUIRED | CodeQL and Dependabot open-alert inventories, Google API-key restrictions, deployed Worker settings, provider retention, and actual native APK dependency inventory were not independently verified. | Open |
| NOT TESTED | Current-version staging DAST/penetration test, physical Android matrix, and 1,000-client capacity test remain outstanding. | Open |

## Required next steps

1. Run the staging DAST workflow against an isolated Worker built from the exact reviewed commit, then review the raw output and cleanup result.
2. Review CodeQL and Dependabot alerts directly in GitHub and resolve all high/critical findings.
3. Inspect the final signed APK's manifest, permissions, embedded SDKs, exported components, network security configuration and signing identity.
4. Test consent, cloud-sync withdrawal/deletion, notifications, backups and updater behavior on physical Android devices and VPN/no-VPN networks.
5. Run isolated load tests at 100, 250, 500 and 1,000 concurrent clients only after confirming staging quota and budget; retain latency, error, resource and cost evidence.
6. Verify provider privacy terms, data retention and Firebase/Google API-key restrictions before publishing a final privacy notice.

## Scope boundary

This report does not authorize or describe a production deployment, public release, PR merge, or production load test. The approved stable baseline remains v3.24.74 until the owner explicitly approves a newer release.

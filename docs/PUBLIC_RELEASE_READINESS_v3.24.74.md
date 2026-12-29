# Public release readiness — v3.24.74

**Scope:** documentation and release-readiness work only. This branch is based on the approved v3.24.74 baseline. It must not change application code, Worker behavior, signing configuration, release tags, or the stable baseline.

## Current decision

- v3.24.74 remains the approved stable baseline.
- GitHub Releases already distributes the signed APK.
- This checklist does **not** certify the app for mass adoption, a security guarantee, or 1,000 concurrent users.
- Do not merge this branch, deploy a Worker, change branch rules, or publish another APK without the repository owner's explicit approval.

## Evidence verified on 2026-12-29

- GitHub Actions for the current main commit report success for source validation, Android APK build, and secret/credential scanning.
- The source-validation job ran `npm audit --audit-level=moderate`, `npm run build`, LIT unit tests, Worker syntax validation, and load-test/DAST script syntax validation successfully.
- The current source includes `SECURITY.md`, `docs/PHONE_FIRST_DATA_FLOW.md`, an isolated-staging load-test workflow, a public-readiness workflow, and automated secret scanning.
- The previous documented staging load attempt (run 52151370731) stopped at health preflight with Cloudflare HTTP 429 / Error 1027. The 1,000-device and 1,000-concurrent-quote phases did not run. This is not a measured capacity failure and is not a successful load test.
- The repository contains no root `LICENSE` file, and the owner has confirmed that no open-source license should be added. `COPYRIGHT.md` explicitly limits repository access to viewing and inspection; no permission is granted to copy, reuse, modify, or redistribute the project source. Third-party components remain subject to their own licenses.
- The README now identifies v3.24.74 as the stable baseline, documents handset-first market-data routing, and links to the current security/data-flow notes. Historical release notes remain clearly labeled as historical; the owner should still review all remaining feature descriptions against the shipped APK before broad distribution.

## Release gates

### 1. Product and documentation
- [x] Update the README's current version and correct its market-data routing/privacy descriptions; final owner review of historical feature notes remains required.
- [ ] Publish a complete, accessible privacy notice before broad distribution. The draft in `docs/PRIVACY_POLICY_DRAFT.md` records the owner-provided name and email. No postal address or target jurisdiction has been supplied; do not invent either. Confirm exact providers, actual data flows, retention, legal requirements and obtain jurisdiction-appropriate review. The app currently has no third-party app/platform integrations, but it does contact market-data and infrastructure providers for its own features.
- [x] Record the owner-provided public project/privacy contact email (`love.elshan@gmail.com`). [ ] Confirm the inbox is monitored and suitable for support and confidential vulnerability reports.
- [x] Owner decision recorded: source is public for viewing and inspection only; no permission is granted to copy, reuse, modify, or redistribute it. No open-source license is to be added. See `COPYRIGHT.md`.
- [ ] Confirm third-party API, icon, font, package, and content licenses/attributions.

### 2. Security and privacy
- [ ] Independent review of Android app, Worker API, device enrollment/authentication, backup encryption, updater, CI workflows, and secrets handling.
- [ ] Run a full DAST/penetration test against an isolated staging deployment; existing automated API smoke checks are not a full penetration test.
- [ ] Review GitHub CodeQL alerts, Dependabot alerts, npm audit output, and workflow permissions at release time.
- [ ] Confirm Cloudflare, Firebase/FCM, AI providers, and market-data providers' applicable privacy terms and retention settings.
- [ ] Verify consent, withdrawal, and deletion behavior for optional cloud alert sync and push registration on a physical device.
- [ ] Verify incident response and key-rotation procedures, including signing-key custody and recovery.

### 3. Android release quality
- [ ] Test clean install and upgrade from the prior approved stable version on multiple Android versions and OEMs.
- [ ] Test VPN on/off, Wi-Fi/mobile data transitions, airplane-mode recovery, background/foreground transitions, battery restrictions, notifications, overlay permission, encrypted backup/restore, and updater behavior.
- [ ] Verify accessibility, localization/RTL, crash-free sessions, and memory/battery/network use on representative devices.
- [ ] Verify APK signing identity and published asset digest for every future release.

### 4. Capacity and operations
- [ ] Provision a dedicated staging Worker, isolated KV/DO/queue resources, and test-only tokens; never load-test production.
- [ ] Execute staged tests at 100, 250, 500, and 1,000 concurrent clients, only within approved provider and Cloudflare quotas.
- [ ] Record p50/p95/p99 latency, throughput, HTTP status distribution, timeouts, cache hit/miss, queue age/backlog, retries/DLQ, DO/KV use, upstream throttling, FCM failures, and estimated cost.
- [ ] Repeat tests under cache-cold and cache-warm conditions and with controlled upstream failures.
- [ ] Set alert thresholds, quota budgets, rollback criteria, and an operator response plan.
- [ ] Do not claim a user-capacity number until the corresponding staging run has completed successfully and its evidence is reviewed.

## Safe next steps

1. Review the privacy draft against the shipped APK and deployed providers; confirm target jurisdictions, minimum age, retention and legal requirements. No postal address has been supplied.
2. Confirm that the owner email is monitored and that a support/security response process exists.
3. Complete independent security review and physical Android device matrix; CI success is not a substitute.
4. Run isolated staging DAST and load tests only after staging access, quotas and resource availability are confirmed. The latest CI validates test scripts but does not execute the staging tests.
5. Review this checklist and the PR evidence before deciding whether to merge or announce broad public availability.

## Explicit non-goals of this branch

No application/Worker code changes, no Worker deployment, no signing-key or secret changes, no release/tag mutation, no stable-baseline promotion, no production traffic test, and no claim of security certification or capacity certification.

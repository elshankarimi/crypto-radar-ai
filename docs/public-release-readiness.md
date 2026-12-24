# Public Release Readiness

## Current baseline

- App version: 3.23.5
- Backend: Cloudflare Worker + KV + Durable Objects + Workers AI
- Public distribution status: **not yet load-certified**
- The current backend must not be advertised as supporting 1,000 or 100,000 concurrent users until the staged load tests below pass.

## Changes in this readiness branch

1. Rate-limit checks now distinguish a real quota rejection (429) from an unavailable Durable Object limiter (503). Routes fail closed consistently rather than silently bypassing the limiter or misreporting infrastructure failure as a user quota.
2. The scheduled notification scan reuses market tickers, DEX quotes, candle responses, and sampled trade data across devices within one cron invocation. This removes repeated identical upstream calls for users sharing the same assets.

## Remaining scale blockers

- The scheduled handler still iterates device records and sends per-device notifications in one cron invocation. This is not a validated architecture for 100,000 devices; it needs a queue-backed fan-out/consumer design with bounded concurrency, retry/dead-letter handling, and per-device idempotency.
- Public API quotas and AI provider quotas/costs have not been tested under realistic concurrency.
- The current rate limiter is IP-keyed. Users behind the same NAT may share a quota; production policy should combine authenticated device/account limits with an IP abuse ceiling.
- KV is suitable for lightweight state and cache, but it is not a relational user database. Any future account, billing, or analytics requirements need a deliberate storage design.
- No production load test has been run against the live Worker. Do not run stress tests against production without an approved test window and provider quota budget.

## Release gates

| Stage | Required evidence |
|---|---|
| 100 concurrent clients | p95 latency, error rate, 429/503 rate, Worker CPU, upstream request counts |
| 1,000 concurrent clients | same metrics plus AI provider throttling and KV/DO behavior |
| 10,000 clients | queue-backed notification fan-out, bounded backlog, retry and idempotency tests |
| 100,000 registered devices | staged soak test, queue throughput, storage limits, cost model, abuse controls, operational alerts |

## Recommended target architecture

- Keep market data read-only and cache by canonical upstream URL/asset/timeframe.
- Use a shared market-data refresh layer rather than one upstream fetch per device.
- Put push notification jobs onto Cloudflare Queues (or an equivalent durable queue); consume with bounded concurrency and retry/dead-letter policies.
- Use per-device/account quotas plus IP-level abuse protection.
- Add request correlation IDs, structured metrics, error budgets, and alerts for provider throttling, queue lag, Worker exceptions, and KV/DO failures.
- Separate expensive AI analysis from low-cost market-data endpoints; enforce per-device quotas and provider-specific budgets.

## Test policy

Use a staging Worker and synthetic credentials for load tests. Increase concurrency in stages (10, 25, 50, 100, 250, 500, 1,000), stop on sustained 5xx responses, rising queue lag, or provider throttling, and record p50/p95/p99 latency and cost per 1,000 requests.

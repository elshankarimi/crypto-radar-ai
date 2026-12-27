# Crypto Radar AI — Public Release Readiness (v3.24.0)

## Status

This branch is an engineering readiness candidate, not a capacity certification. The Android launcher artwork and in-app/package version are aligned at 3.24.0. The signed APK workflow must pass before publishing an installable release.

## Changes in this candidate

- Notification fan-out moved from a single scheduled execution into Cloudflare Queues.
- Scheduled work is emitted in batches of at most 100 messages (the documented `sendBatch` limit).
- Queue consumer uses bounded per-invocation concurrency (5 device jobs) and a configured maximum of 10 consumer invocations.
- Failed device jobs are retried after 30 seconds; messages exceeding five attempts are routed to a dead-letter queue.
- Per-consumer-batch in-memory promise caches deduplicate identical spot ticker, DEX quote, candle and flow-trade requests.
- Rate-limit failures are fail-closed: quota exhaustion returns HTTP 429; an unavailable Durable Object returns HTTP 503.
- Health endpoint reports the worker version and whether the notification queue binding is present.
- CI tests check queue bindings, bounded concurrency, retries, rate-limit behavior and app/worker version alignment.

## Deployment prerequisites

The deploy workflow provisions `crypto-radar-notifications`; Cloudflare creates the configured dead-letter queue when the consumer is deployed. The Worker deployment must complete and the health check must report `notificationQueueConfigured=true`. Queue configuration must be visible in the Cloudflare account before enabling public traffic.

## Capacity caveats

10,000 registered devices is not the same as 10,000 simultaneous active users. Queue fan-out improves isolation and backpressure, but it does not prove that upstream market-data providers, Firebase Cloud Messaging, KV, Durable Objects, or AI providers can sustain a given traffic profile.

No production load test has been run by this change. Do not claim 10,000-user capacity until staging tests measure:
- 100, 250, 500 and 1,000 concurrent API clients, then staged increases where quotas permit.
- p50/p95/p99 latency, 429/503/5xx rates and timeout rates.
- Queue age/backlog, retry count, DLQ volume and consumer throughput.
- KV/DO operation rates, upstream provider throttling, FCM failures and AI-provider limits.
- Cost per 1,000 active devices and per 1,000 API requests.

Never load-test production without an approved window and budget. Use synthetic accounts, tokens and isolated staging resources.

## Rollback

Keep the user-approved v3.23.10 baseline unchanged. Roll back the Worker and APK independently if either deployment fails; do not overwrite the baseline tag or branch.

## Staging load probe

After a dedicated staging Worker and isolated test data are provisioned, run:

```bash
BASE_URL=https://<staging-host> CONFIRM_STAGING=yes npm run test:load:staging
```

The script refuses the production/default `workers.dev` hostname, supports only the health endpoint or cached BTC quote endpoint, and reports request throughput, p50/p95/p99 latency, status counts and network errors. Start with low concurrency and increase only while monitoring Cloudflare and upstream quotas. The script is intentionally not run against production by CI.

## Device registry and KV list-quota protection

The first production health probe exposed Cloudflare KV's daily `list()` quota being exhausted by the previous per-minute device scan. The hotfix replaces recurring KV enumeration with 64 sharded Durable Object registries. New device enrollments update the appropriate shard; a one-page-per-cron backfill migrates existing `device:*:record` keys into the registry after KV list quota becomes available again. Once backfill completes, scheduled notification fan-out reads only the 64 Durable Object shards and no longer enumerates KV on each minute.

The health endpoint now checks KV with a point `get()` and checks registry readability separately; it does not consume KV list quota. Existing devices are progressively migrated by the backfill cursor, so their notification scheduling is restored as backfill advances. Do not mark the public 10k target certified until a staging test validates the queue backlog and full device backfill.

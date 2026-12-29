import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { RateLimitDurableObject, DeviceRegistryDurableObject, MarketQuoteCacheDurableObject } from "../cloudflare/worker.js";

function mockContext() {
  const values = new Map();
  const storage = {
    async get(key) { return values.get(key); },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async transaction(callback) {
      const txn = {
        async get(key) { return values.get(key); },
        async put(key, value) { values.set(key, structuredClone(value)); }
      };
      return callback(txn);
    }
  };
  return { storage };
}

function request(path, method = "GET", body) {
  return new Request("https://durable-object.internal" + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test("SQLite-backed rate limiter health probe and atomic quota enforcement work", async () => {
  const object = new RateLimitDurableObject(mockContext());
  const health = await object.fetch(request("/health"));
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const check = () => object.fetch(request("/check", "POST", {
    scope: "unit-test",
    key: "device-ip",
    limit: 2,
    ttlSeconds: 60
  }));
  assert.deepEqual(await (await check()).json(), { allowed: true });
  assert.deepEqual(await (await check()).json(), { allowed: true });
  assert.deepEqual(await (await check()).json(), { allowed: false });
  assert.deepEqual(await (await object.fetch(request("/check", "POST", {
    scope: "unit-test",
    key: "different-ip",
    limit: 2,
    ttlSeconds: 60
  }))).json(), { allowed: true });
});

test("SQLite-backed device registry persists unique IDs and answers health checks", async () => {
  const object = new DeviceRegistryDurableObject(mockContext());
  const first = "device_identifier_1234567890";
  const second = "device_identifier_0987654321";

  const healthBefore = await object.fetch(request("/health"));
  assert.equal(healthBefore.status, 200);
  assert.deepEqual(await healthBefore.json(), { ok: true, count: 0 });

  const register = await object.fetch(request("/register", "POST", { deviceIds: [first, second, first, "bad"] }));
  assert.equal(register.status, 200);
  assert.deepEqual(await register.json(), { ok: true, count: 2 });

  const list = await object.fetch(request("/list"));
  assert.deepEqual((await list.json()).devices.sort(), [first, second].sort());

  const healthAfter = await object.fetch(request("/health"));
  assert.deepEqual(await healthAfter.json(), { ok: true, count: 2 });
  assert.equal((await object.fetch(request("/register", "POST", { deviceIds: ["invalid"] }))).status, 400);
});

test("device registry only deletes cloud records after matching the per-device secret", async () => {
  const object = new DeviceRegistryDurableObject(mockContext(), {});
  const deviceId = "device_identifier_1234567890";
  const secretHash = "a".repeat(64);
  await object.fetch(request("/upsertBatch", "POST", {
    devices: [{ deviceId, token: "f".repeat(120), secretHash, config: { rules: [{ id: "rule-1" }] } }]
  }));
  const denied = await object.fetch(request("/delete", "POST", { deviceId, secretHash: "b".repeat(64) }));
  assert.equal(denied.status, 403, "another secret must not delete this installation's cloud data");
  assert.equal((await (await object.fetch(request("/health"))).json()).count, 1);
  const removed = await object.fetch(request("/delete", "POST", { deviceId, secretHash }));
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { ok: true, deleted: true });
  assert.equal((await (await object.fetch(request("/health"))).json()).count, 0);
});

test("public unregister route authenticates the device and removes its cloud configuration", async () => {
  const objects = new Map();
  const registry = {
    idFromName(name) { return name; },
    get(id) {
      if (!objects.has(id)) objects.set(id, new DeviceRegistryDurableObject(mockContext(), {}));
      const object = objects.get(id);
      return { fetch(input, init) { return object.fetch(new Request(input, init)); } };
    }
  };
  const deviceId = "device_identifier_1234567890";
  const deviceSecret = "S".repeat(43);
  const token = "f".repeat(120);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(deviceSecret));
  const secretHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const values = new Map([
    ["device:" + deviceId + ":record", JSON.stringify({ token, secretHash })],
    ["device:" + deviceId + ":config", JSON.stringify({ symbols: ["BTCUSDT"] })],
    ["device:" + deviceId + ":summary_last_sent", "123"],
    ["device:" + deviceId + ":news_fired_state", "{}"],
    ["device:" + deviceId + ":flow_fired_state", "{}"]
  ]);
  const env = {
    DEVICE_REGISTRY: registry,
    REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    RADAR_KV: {
      get: async key => values.get(key) || null,
      delete: async key => values.delete(key),
      list: async ({ prefix }) => ({ keys: [...values.keys()].filter(name => name.startsWith(prefix)).map(name => ({ name })), list_complete: true })
    }
  };
  const headers = { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.10" };
  let shardHash = 2166136261;
  for (const char of deviceId) { shardHash ^= char.charCodeAt(0); shardHash = Math.imul(shardHash, 16777619) >>> 0; }
  const shard = registry.get("notifications:" + (shardHash % 32));
  const seeded = await shard.fetch("https://registry.internal/upsertBatch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ devices: [{ deviceId, token, secretHash, config: { symbols: ["BTCUSDT"] } }] })
  });
  assert.equal(seeded.status, 200, "test fixture seeds an already verified legacy device");
  const authHeaders = { ...headers, "x-device-id": deviceId, "x-device-secret": deviceSecret };
  const removed = await worker.fetch(new Request("https://worker.test/api/unregister", {
    method: "POST", headers: authHeaders, body: "{}"
  }), env);
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.deepEqual(await removed.json(), { ok: true, deleted: true, verified: true, registryDeleted: true, legacyKeysDeleted: 5 });
  const orphanId = "orphan_device_identifier_12345";
  const orphanSecret = "T".repeat(43);
  const orphanDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(orphanSecret));
  const orphanHash = Array.from(new Uint8Array(orphanDigest), byte => byte.toString(16).padStart(2, "0")).join("");
  values.set("device:" + orphanId + ":config", JSON.stringify({ symbols: ["ETHUSDT"] }));
  values.set("device:" + orphanId + ":fired_state", "{}");
  let orphanShardHash = 2166136261;
  for (const char of orphanId) { orphanShardHash ^= char.charCodeAt(0); orphanShardHash = Math.imul(orphanShardHash, 16777619) >>> 0; }
  const orphanShard = registry.get("notifications:" + (orphanShardHash % 32));
  await orphanShard.fetch("https://registry.internal/upsertBatch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ devices: [{ deviceId: orphanId, token: "g".repeat(120), secretHash: orphanHash }] })
  });
  const orphanRemoved = await worker.fetch(new Request("https://worker.test/api/unregister", {
    method: "POST",
    headers: { ...headers, "x-device-id": orphanId, "x-device-secret": orphanSecret },
    body: "{}"
  }), env);
  assert.equal(orphanRemoved.status, 200, await orphanRemoved.clone().text());
  assert.deepEqual(await orphanRemoved.json(), { ok: true, deleted: true, verified: true, registryDeleted: true, legacyKeysDeleted: 2 });
  assert.equal(values.size, 0, "all legacy per-device KV keys, including orphaned state without a record, must be deleted");
  const legacyOnlyId = "legacy_only_device_1234567890";
  const legacyOnlySecret = "U".repeat(43);
  const legacyOnlyDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(legacyOnlySecret));
  const legacyOnlyHash = Array.from(new Uint8Array(legacyOnlyDigest), byte => byte.toString(16).padStart(2, "0")).join("");
  values.set("device:" + legacyOnlyId + ":record", JSON.stringify({ secretHash: legacyOnlyHash }));
  values.set("device:" + legacyOnlyId + ":config", JSON.stringify({ symbols: ["SOLUSDT"] }));
  values.set("device:" + legacyOnlyId + ":news_state", "{}");
  const legacyOnlyRemoved = await worker.fetch(new Request("https://worker.test/api/unregister", {
    method: "POST",
    headers: { ...headers, "x-device-id": legacyOnlyId, "x-device-secret": legacyOnlySecret },
    body: "{}"
  }), env);
  assert.equal(legacyOnlyRemoved.status, 200, await legacyOnlyRemoved.clone().text());
  assert.deepEqual(await legacyOnlyRemoved.json(), { ok: true, deleted: true, verified: true, registryDeleted: false, legacyKeysDeleted: 3 });
  assert.equal(values.size, 0, "authenticated tokenless legacy records and all device-prefixed KV state are removed");
  const deniedAfterRemoval = await worker.fetch(new Request("https://worker.test/api/test-push", {
    method: "POST", headers: authHeaders, body: "{}"
  }), env);
  assert.equal(deniedAfterRemoval.status, 401, "removed device must no longer authenticate for cloud push");
});

test("every app market-proxy host is accepted by the Worker proxy allowlist", () => {
  const network = readFileSync(new URL("../src/network.ts", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const extract = (source, marker) => {
    const start = source.indexOf(marker);
    assert.ok(start >= 0, marker + " exists");
    const open = source.indexOf("[", start);
    const end = source.indexOf("]);", open);
    assert.ok(open >= 0 && end > open, marker + " is a valid list");
    return source.slice(open + 1, end).split(",").map(value => value.trim().replace(/^"|"$/g, "")).filter(Boolean);
  };
  const appHosts = extract(network, "const ALLOWED=new Set(");
  const directOnlyHosts = extract(network, "const DIRECT_ONLY=new Set(");
  const allAppHosts = [...appHosts, ...directOnlyHosts];
  const workerHosts = extract(worker, "const allowedHosts = new Set(");
  const handsetOnlyHosts = new Set(["fapi.binance.com", "api.tabdeal.org", "pro-api.coinmarketcap.com", "data-api.binance.vision", "api.coinmetrics.io", "community-api.coinmetrics.io", "contract.mexc.com"]);
  for (const host of handsetOnlyHosts) assert.ok(allAppHosts.includes(host), host + " remains enabled for direct handset requests");
  assert.ok(directOnlyHosts.includes("api.coinmetrics.io"), "Coin Metrics must never use Worker fallback");
  assert.ok(directOnlyHosts.includes("community-api.coinmetrics.io"), "Coin Metrics Community API must never use Worker fallback");
  assert.ok(directOnlyHosts.includes("contract.mexc.com"), "MEXC public futures must never use Worker fallback");
  const missing = appHosts.filter(host => !handsetOnlyHosts.has(host) && !workerHosts.includes(host));
  assert.deepEqual(missing, []);
});

test("stable updater excludes prereleases and production Worker deploy is main-only", () => {
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
  const releaseStart = worker.indexOf('url.pathname === "/api/app/latest-release"');
  const releaseEnd = worker.indexOf('url.pathname === "/api/proxy"', releaseStart);
  const releaseBlock = worker.slice(releaseStart, releaseEnd);
  assert.ok(releaseBlock.includes("!release.prerelease"), "Worker updater must exclude prerelease releases");
  assert.ok(workflow.includes("branches: [main]"), "Worker deployment push trigger is restricted to main");
  assert.ok(workflow.includes("if: github.ref == 'refs/heads/main'"), "manual dispatch cannot deploy a feature branch");
});

test("production throttling stays native and notifications use bounded sharded Durable Objects", () => {
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const rateStart = worker.indexOf("async function allowRateLimit");
  const rateEnd = worker.indexOf("\n}", rateStart);
  const rateBlock = worker.slice(rateStart, rateEnd);
  assert.ok(rateBlock.includes("env.REQUEST_LIMITER.limit("), "native rate limiter is used");
  assert.ok(!rateBlock.includes("env.RATE_LIMITER.get("), "request throttling does not invoke Durable Objects");
  const scheduledStart = worker.indexOf("async scheduled(");
  const scheduledEnd = worker.indexOf("\n  },", scheduledStart);
  const scheduledBlock = worker.slice(scheduledStart, scheduledEnd);
  assert.ok(scheduledBlock.includes("env.DEVICE_REGISTRY.get("), "scheduled fan-out dispatches to sharded notification objects");
  assert.ok(scheduledBlock.includes("/process"), "each shard processes a bounded device batch");
  assert.ok(scheduledBlock.includes("NOTIFICATION_SHARD_COUNT"), "shard count is centralized");
  assert.ok(!scheduledBlock.includes("NOTIFICATION_QUEUE.sendBatch"), "scheduled fan-out no longer spends queue operations per device");
  assert.ok(worker.includes("NOTIFICATION_SHARD_COUNT=32"), "64 shards keep daily Durable Object requests below the free-tier 100k allowance");
  assert.ok(worker.includes("CREATE TABLE IF NOT EXISTS notification_registry"), "each shard stores its registry in one SQLite row");
  assert.ok(worker.includes("processNotificationDevice(this.env,deviceId,cache,device)"), "device state is processed without per-device KV reads");
  assert.ok(worker.includes("async function upsertNotificationDevices"), "register and sync update the correct shard");
  assert.ok(wrangler.includes('name = "REQUEST_LIMITER"'), "native rate limit binding is configured");
  assert.ok(wrangler.includes('name = "DEVICE_REGISTRY"'), "notification registry binding is configured");
  assert.ok(wrangler.includes("new_sqlite_classes"), "registry uses SQLite-backed Durable Objects");
  assert.ok(wrangler.includes("period = 60"), "native rate limiter uses a supported 60-second period");
});

test("sharded notification registry upserts records and processes an empty shard", async () => {
  const object = new DeviceRegistryDurableObject(mockContext(), { RADAR_KV: {} });
  const deviceId = "device_identifier_1234567890";
  const upsert = await object.fetch(request("/upsertBatch", "POST", {
    devices: [{ deviceId, token: "f".repeat(120), secretHash: "a".repeat(64), config: { rules: [], symbols: [] } }]
  }));
  assert.equal(upsert.status, 200);
  assert.equal((await (await object.fetch(request("/health"))).json()).count, 1);
  const process = await object.fetch(request("/process", "POST"));
  assert.equal(process.status, 200);
  assert.equal((await process.json()).activeDevices, 0);
});

// Multi-device free-tier request budget is covered by the 32-shard tests.

// v3.24.30 regression validation marker.

// v3.24.30 full CI validation marker.

test("global market quote Durable Object coalesces users onto one fresh provider quote", async () => {
  const previousFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    assert.equal(url.hostname, "api.kkcex.com");
    upstreamCalls++;
    await new Promise(resolve => setTimeout(resolve, 20));
    return new Response(JSON.stringify({ data: { price: "90000", rate: "1.25", timestamp: Date.now() } }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  };
  try {
    const object = new MarketQuoteCacheDurableObject({}, {});
    const request = () => new Request("https://market-cache.internal/quotes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assets: [{ symbol: "BTC", name: "Bitcoin" }], source: "AUTO", networkMode: "fallback" })
    });
    const concurrent = await Promise.all(Array.from({ length: 1000 }, () => object.fetch(request())));
    const bodies = await Promise.all(concurrent.map(response => response.json()));
    assert.ok(concurrent.every(response => response.status === 200));
    assert.equal(upstreamCalls, 1, "concurrent users must share one in-flight provider request");
    assert.equal(bodies.reduce((sum, body) => sum + Number(body.cacheMisses || 0), 0), 1);
    assert.equal(bodies.reduce((sum, body) => sum + Number(body.cacheCoalesced || 0), 0), 999);
    const second = await object.fetch(request());
    assert.equal(second.status, 200);
    assert.equal((await second.json()).cacheHits, 1);
    assert.equal(upstreamCalls, 1, "subsequent users must reuse the fresh shared quote");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("global market quote Durable Object follows the exact VPN and no-VPN provider priorities", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "upstream unavailable" }), {
    status: 503, headers: { "content-type": "application/json" }
  });
  const quoteRequest = (networkMode, symbol = "PRIORITYTEST") => new Request("https://market-cache.internal/quotes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assets: [{ symbol, name: "Priority Test" }], source: "AUTO", networkMode })
  });
  try {
    const vpnObject = new MarketQuoteCacheDurableObject({}, {});
    const vpnResponse = await vpnObject.fetch(quoteRequest("vpn"));
    assert.equal(vpnResponse.status, 200);
    const vpnBody = await vpnResponse.json();
    assert.deepEqual(vpnBody.quotes[0].errors.map(item => item.source), [
      "KCEX", "Binance", "Coinbase", "Bybit", "CoinGecko", "CoinGlass", "KuCoin",
      "Tabdeal", "Nobitex", "Wallex", "Bitpin"
    ]);

    const manualObject = new MarketQuoteCacheDurableObject({}, {});
    globalThis.fetch = async input => {
      const url = new URL(typeof input === "string" ? input : input.url);
      if (url.hostname === "apiv2.nobitex.ir") {
        return new Response(JSON.stringify({ stats: { "btc-usdt": { latest: "90000", dayChange: "1" } } }), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
      return new Response(JSON.stringify({ error: "upstream unavailable" }), {
        status: 503, headers: { "content-type": "application/json" }
      });
    };
    const manualResponse = await manualObject.fetch(new Request("https://market-cache.internal/quotes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ assets: [{ symbol: "BTC", name: "Bitcoin" }], source: "Nobitex", networkMode: "vpn" })
    }));
    assert.equal(manualResponse.status, 200);
    assert.equal((await manualResponse.json()).quotes[0].selected.source, "Nobitex",
      "explicit manual source selection must remain available in either network mode");

    globalThis.fetch = async () => new Response(JSON.stringify({ error: "upstream unavailable" }), {
      status: 503, headers: { "content-type": "application/json" }
    });
    const fallbackObject = new MarketQuoteCacheDurableObject({}, {});
    let fallbackCalls = 0;
    globalThis.fetch = async () => { fallbackCalls++; return new Response(JSON.stringify({ error: "upstream unavailable" }), { status: 503, headers: { "content-type": "application/json" } }); };
    const fallbackResponse = await fallbackObject.fetch(quoteRequest("fallback", "PRIORITY2"));
    assert.equal(fallbackResponse.status, 200);
    const fallbackBody = await fallbackResponse.json();
    assert.ok(fallbackCalls > 0, "fallback mode must actually attempt its configured providers");
    assert.equal(fallbackBody.quotes[0].selected, null, JSON.stringify(fallbackBody));
    assert.deepEqual(fallbackBody.quotes[0].errors.map(item => item.source), [
      "Nobitex", "Bitpin", "Tabdeal", "Wallex", "Binance", "Coinbase", "Bybit", "KCEX",
      "CoinGecko", "CoinPaprika", "CoinMarketCap", "CoinGlass"
    ]);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("global market quote Durable Object is bound and migrated in production config", async () => {
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(wrangler, /name = "MARKET_CACHE"\s+class_name = "MarketQuoteCacheDurableObject"/);
  assert.match(wrangler, /tag = "v3-market-quote-cache"\s+new_sqlite_classes = \["MarketQuoteCacheDurableObject"\]/);
});


test("app updater resolves the latest stable GitHub release without REST API rate limits", () => {
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const start = worker.indexOf('if (url.pathname === "/api/app/latest-release"');
  const end = worker.indexOf('if (url.pathname === "/api/proxy"', start);
  const block = worker.slice(start, end);
  assert.ok(start >= 0 && end > start, "latest-release route exists");
  assert.ok(block.includes("github.com/elshankarimi/crypto-radar-ai/releases/latest"), "route resolves GitHub's latest stable release page");
  assert.ok(block.includes("/releases/tag/"), "route extracts the stable semantic-version tag from the redirect or page");
  assert.ok(!block.includes("api.github.com/repos/elshankarimi/crypto-radar-ai/releases"), "route avoids shared-IP REST API rate limits");
  assert.ok(block.includes('method: "HEAD"') && block.includes("content-length"), "route verifies the actual APK asset size before exposing it");
  assert.ok(block.includes("expectedName") && block.includes("assetUrl"), "only the exact versioned signed APK URL is returned");
});


test("latest-release proxy resolves stable release page and verifies the APK asset", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push({ url: url.toString(), init });
    if (url.pathname === "/elshankarimi/crypto-radar-ai/releases/latest") {
      const page = new Response('<meta property="og:url" content="https://github.com/elshankarimi/crypto-radar-ai/releases/tag/v3.24.74">', {
        headers: { "content-type": "text/html" }
      });
      Object.defineProperty(page, "url", { value: "https://github.com/elshankarimi/crypto-radar-ai/releases/tag/v3.24.74" });
      return page;
    }
    if (url.pathname === "/elshankarimi/crypto-radar-ai/releases/download/v3.24.74/Crypto-Radar-AI-3.24.74.apk") {
      assert.equal(init.method, "HEAD");
      return new Response(null, { status: 200, headers: { "content-length": "2000000" } });
    }
    throw new Error("Unexpected upstream URL: " + url);
  };
  try {
    const response = await worker.fetch(new Request("https://worker.test/api/app/latest-release"), {
      REQUEST_LIMITER: { limit: async () => ({ success: true }) }
    });
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(calls.length, 2);
    assert.equal(calls[0].init.cache, "no-store");
    assert.equal(calls[0].init.cf, undefined);
    assert.equal(calls[1].init.cache, "no-store");
    const release = await response.json();
    assert.equal(release.tag_name, "v3.24.74");
    assert.equal(release.prerelease, false);
    assert.equal(release.assets[0].name, "Crypto-Radar-AI-3.24.74.apk");
    assert.equal(release.assets[0].size, 2000000);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("latest-release proxy uses no-store without incompatible Cloudflare cacheTtl zero", async () => {
  const previousFetch = globalThis.fetch;
  let upstreamOptions;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    assert.equal(url.hostname, "api.github.com");
    upstreamOptions = init;
    return new Response(JSON.stringify([{
      tag_name: "v3.24.74",
      draft: false,
      prerelease: false,
      assets: [{
        name: "Crypto-Radar-AI-3.24.74.apk",
        size: 2000000,
        browser_download_url: "https://github.com/elshankarimi/crypto-radar-ai/releases/download/v3.24.74/Crypto-Radar-AI-3.24.74.apk"
      }]
    }]), { headers: { "content-type": "application/json" } });
  };
  try {
    const response = await worker.fetch(new Request("https://worker.test/api/app/latest-release"), {
      REQUEST_LIMITER: { limit: async () => ({ success: true }) }
    });
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(upstreamOptions.cache, "no-store");
    assert.equal(upstreamOptions.cf, undefined, "do not combine cache:no-store with Cloudflare cacheTtl:0");
    const release = await response.json();
    assert.equal(release.tag_name, "v3.24.74");
    assert.equal(release.assets[0].name, "Crypto-Radar-AI-3.24.74.apk");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Worker CORS rejects untrusted origins and allows only the Android WebView origin", async () => {
  const denied = await worker.fetch(new Request("https://worker.test/api/sync", {
    method: "OPTIONS",
    headers: { origin: "https://attacker.example", "access-control-request-method": "POST" }
  }), {});
  assert.equal(denied.status, 403);
  const allowed = await worker.fetch(new Request("https://worker.test/api/sync", {
    method: "OPTIONS",
    headers: { origin: "https://localhost", "access-control-request-method": "POST", "access-control-request-headers": "content-type,x-device-secret" }
  }), {});
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://localhost");
  assert.doesNotMatch(allowed.headers.get("access-control-allow-headers") || "", /x-load-test-token/i);
});

test("Worker applies strict browser security headers and rejects cross-origin requests", async () => {
  const blocked = await worker.fetch(new Request("https://worker.test/health", { headers: { origin: "https://attacker.example" } }), {});
  assert.equal(blocked.status, 403);
  const health = await worker.fetch(new Request("https://worker.test/health"), {});
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.equal(health.headers.get("strict-transport-security"), "max-age=31536000");
  assert.equal(health.headers.get("referrer-policy"), "no-referrer");
  assert.match(health.headers.get("content-security-policy") || "", /default-src 'none'/);
});

test("Worker rejects oversized request bodies before route parsing", async () => {
  const oversized = await worker.fetch(new Request("https://worker.test/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "x".repeat(1000001)
  }), {});
  assert.equal(oversized.status, 413);
  assert.match(await oversized.text(), /request body too large/i);
});

test("cloud sync remains inaccessible without per-device authentication", async () => {
  const env = {
    DEVICE_REGISTRY: { idFromName: name => name, get: () => ({ fetch: async () => new Response(JSON.stringify({ found: false }), { headers: { "content-type": "application/json" } }) }) },
    REQUEST_LIMITER: { limit: async () => ({ success: true }) }
  };
  const denied = await worker.fetch(new Request("https://worker.test/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rules: [], watchlist: [] })
  }), env);
  assert.equal(denied.status, 401);
});


test("public health and release metadata endpoints enforce their per-route rate limits", async () => {
  const env = { REQUEST_LIMITER: { limit: async () => ({ success: false }) } };
  const health = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(health.status, 429);
  const release = await worker.fetch(new Request("https://worker.test/api/app/latest-release"), env);
  assert.equal(release.status, 429);
});

test("device enrollment fails closed when the native rate limiter denies the request", async () => {
  const env = {
    DEVICE_REGISTRY: {},
    REQUEST_LIMITER: { limit: async () => ({ success: false }) }
  };
  const denied = await worker.fetch(new Request("https://worker.test/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceId: "device_identifier_1234567890", deviceSecret: "S".repeat(43), token: "f".repeat(120) })
  }), env);
  assert.equal(denied.status, 429);
});


test("market proxy enforces per-host API path allowlists and never fetches blocked paths", async () => {
  const previousFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async input => {
    upstreamCalls++;
    const url = new URL(typeof input === "string" ? input : input.url);
    assert.ok(["api.binance.com", "api.geckoterminal.com", "api.blockchaincenter.net", "api.coingecko.com", "api.coinpaprika.com"].includes(url.hostname));
    assert.ok(url.pathname === "/api/v3/klines" || url.pathname === "/api/v2/networks/eth/pools/0xabc/ohlcv/hour" || url.pathname === "/api/coin/altcoinseason/" || url.pathname === "/api/v3/global" || url.pathname === "/v1/global");
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  };
  const env = { REQUEST_LIMITER: { limit: async () => ({ success: true }) } };
  const proxy = target => worker.fetch(new Request(
    "https://worker.test/api/proxy?url=" + encodeURIComponent(target),
    { headers: { "CF-Connecting-IP": "192.0.2.50" } }
  ), env);
  try {
    const allowed = await proxy("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=20");
    assert.equal(allowed.status, 200);
    assert.equal(upstreamCalls, 1, "approved market endpoint should reach upstream");
    const approvedGeckoPath = await proxy("https://api.geckoterminal.com/api/v2/networks/eth/pools/0xabc/ohlcv/hour?aggregate=1&limit=100");
    assert.equal(approvedGeckoPath.status, 200);
    assert.equal(upstreamCalls, 2, "approved DEX OHLCV endpoint should remain available");
    const approvedAltSeason = await proxy("https://api.blockchaincenter.net/api/coin/altcoinseason/");
    assert.equal(approvedAltSeason.status, 200);
    assert.equal(upstreamCalls, 3, "the required altcoin-season endpoint remains available");
    const approvedCoinGeckoGlobal = await proxy("https://api.coingecko.com/api/v3/global");
    assert.equal(approvedCoinGeckoGlobal.status, 200);
    const approvedCoinPaprikaGlobal = await proxy("https://api.coinpaprika.com/v1/global");
    assert.equal(approvedCoinPaprikaGlobal.status, 200);
    assert.equal(upstreamCalls, 5, "required global market metrics endpoints remain available");
    const blockedBlockchainCenterPath = await proxy("https://api.blockchaincenter.net/api/internal/config");
    assert.equal(blockedBlockchainCenterPath.status, 403, "unrelated BlockchainCenter paths are denied");

    const blockedPath = await proxy("https://api.binance.com/api/v3/account?timestamp=1");
    assert.equal(blockedPath.status, 403);
    const blockedHostPath = await proxy("https://api.coinpaprika.com/v1/users/me");
    assert.equal(blockedHostPath.status, 403);
    const blockedTraversal = await proxy("https://api.binance.com/api/v3/../account");
    assert.equal(blockedTraversal.status, 403);
    assert.equal(upstreamCalls, 5, "blocked paths must never reach upstream");
  } finally {
    globalThis.fetch = previousFetch;
  }
});


test("news translation uses only first-party Workers AI and preserves Persian headlines", async () => {
  const workerSource = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  const start = workerSource.indexOf('if (url.pathname === "/api/news/translate"');
  const end = workerSource.indexOf('if (url.pathname === "/api/register"', start);
  const route = workerSource.slice(start, end);
  assert.ok(start >= 0 && end > start, "news translation route exists");
  for (const forbidden of ["translate.googleapis.com", "translate.google.com", "generativelanguage.googleapis.com", "api.groq.com", "openrouter.ai", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"]) {
    assert.ok(!route.includes(forbidden), "translation route must not call " + forbidden);
  }

  let modelCalls = 0;
  const env = {
    REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    AI: { run: async (model, input) => {
      modelCalls++;
      assert.equal(model, "@cf/meta/m2m100-1.2b");
      assert.equal(input.source_lang, "en");
      assert.equal(input.target_lang, "fa");
      return { translated_text: "قیمت بیت‌کوین افزایش یافت" };
    } }
  };
  const response = await worker.fetch(new Request("https://worker.test/api/news/translate", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.51" },
    body: JSON.stringify({ titles: ["Bitcoin price rises", "خبر فارسی"] })
  }), env);
  assert.equal(response.status, 200, await response.clone().text());
  const body = await response.json();
  assert.deepEqual(body.translations, ["قیمت بیت‌کوین افزایش یافت", "خبر فارسی"]);
  assert.equal(modelCalls, 1, "Persian headlines must not be sent to a translation provider");
});


test("device registry records authenticated activity and deletes all inactive device identities", async () => {
  const ctx = mockContext();
  const object = new DeviceRegistryDurableObject(ctx, {});
  const deviceId = "device_identifier_9876543210";
  const secretHash = "b".repeat(64);
  await object.fetch(request("/upsertBatch", "POST", {
    devices: [{ deviceId, token: "f".repeat(120), secretHash, config: { symbols: ["BTCUSDT"] } }]
  }));
  const auth = await object.fetch(request("/auth", "POST", { deviceId, secretHash }));
  assert.equal(auth.status, 200);
  const authenticated = await (await object.fetch(request("/get?deviceId=" + deviceId))).json();
  assert.ok(Number(authenticated.device.lastSeenAt) > 0, "successful device authentication refreshes lastSeenAt");

  const expiredId = "device_identifier_expired_123";
  const expiredAiOnlyId = "ai_device_expired_123456789";
  await ctx.storage.put("devices", {
    [expiredId]: {
      deviceId: expiredId,
      token: "g".repeat(120),
      secretHash,
      config: { symbols: ["BTCUSDT"] },
      state: { old: "state" },
      updatedAt: Date.now() - 91 * 86400000
    },
    [expiredAiOnlyId]: {
      deviceId: expiredAiOnlyId,
      token: "",
      secretHash,
      config: null,
      state: {},
      updatedAt: Date.now() - 91 * 86400000
    }
  });
  const processed = await object.fetch(request("/process", "POST"));
  assert.equal(processed.status, 200);
  assert.equal((await processed.json()).expiredTokens, 1, "only expired FCM tokens are counted");
  assert.equal((await (await object.fetch(request("/get?deviceId=" + expiredId))).json()).found, false);
  assert.equal((await (await object.fetch(request("/get?deviceId=" + expiredAiOnlyId))).json()).found, false, "expired AI-only identity is deleted too");
});


test("AI analysis requires enrolled device identity and enforces a per-device daily quota", async () => {
  const registry = new DeviceRegistryDurableObject(mockContext(), {});
  const rateLimiter = new RateLimitDurableObject(mockContext());
  const env = {
    DEVICE_REGISTRY: { idFromName: name => name, get: () => ({ fetch: (input, init) => registry.fetch(input instanceof Request ? input : new Request(input, init)) }) },
    RATE_LIMITER: { idFromName: name => name, get: () => ({ fetch: (input, init) => rateLimiter.fetch(input instanceof Request ? input : new Request(input, init)) }) },
    REQUEST_LIMITER: { limit: async () => ({ success: true }) }
  };
  const deviceId = "ai_device_identifier_123456";
  const deviceSecret = "c".repeat(43);
  const enrolled = await worker.fetch(new Request("https://worker.test/api/ai/enroll", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.61" },
    body: JSON.stringify({ deviceId, deviceSecret })
  }), env);
  assert.equal(enrolled.status, 200, await enrolled.clone().text());
  for (let index = 0; index < 10; index++) {
    const repeated = await worker.fetch(new Request("https://worker.test/api/ai/enroll", {
      method: "POST",
      headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.61" },
      body: JSON.stringify({ deviceId, deviceSecret })
    }), env);
    assert.equal(repeated.status, 200, "re-enrolling the same authenticated identity is idempotent");
    assert.equal((await repeated.json()).alreadyEnrolled, true);
  }

  const unauthorized = await worker.fetch(new Request("https://worker.test/api/ai/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.62" },
    body: "{}"
  }), env);
  assert.equal(unauthorized.status, 401);

  const analyze = () => worker.fetch(new Request("https://worker.test/api/ai/analyze", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "CF-Connecting-IP": "192.0.2.61",
      "x-device-id": deviceId,
      "x-device-secret": deviceSecret
    },
    body: JSON.stringify({
      symbol: "BTC",
      market: "CEX",
      timeframe: "1h",
      price: 100,
      candles: Array.from({ length: 20 }, (_, index) => ({
        time: Date.now() - (20 - index) * 3600000,
        open: 100, high: 102, low: 99, close: 101, volume: 1000
      })),
      marketData: {
        fetchedAt: Date.now(),
        candleTime: Date.now() - 3600000,
        quoteTime: Date.now(),
        quoteSource: "unit-test",
        candleSource: "unit-test"
      }
    })
  }), env);
  for (let index = 0; index < 20; index++) {
    const attempt = await analyze();
    assert.equal(attempt.status, 503, "each authenticated fresh request reaches provider availability within the daily quota");
  }
  const denied = await analyze();
  assert.equal(denied.status, 429, "the 21st valid attempt is denied by the device daily quota");
});


test("AI enrollment preserves an authenticated legacy FCM token and cloud configuration", async () => {
  const registry = new DeviceRegistryDurableObject(mockContext(), {});
  const rateLimiter = new RateLimitDurableObject(mockContext());
  const deviceId = "legacy_ai_device_identifier_123";
  const deviceSecret = "d".repeat(43);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(deviceSecret));
  const secretHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const values = new Map([
    ["device:" + deviceId + ":record", JSON.stringify({ token: "f".repeat(120), secretHash })],
    ["device:" + deviceId + ":config", JSON.stringify({ symbols: ["BTCUSDT"], rules: [{ id: "legacy-rule" }] })]
  ]);
  const env = {
    DEVICE_REGISTRY: { idFromName: name => name, get: () => ({ fetch: (input, init) => registry.fetch(input instanceof Request ? input : new Request(input, init)) }) },
    RATE_LIMITER: { idFromName: name => name, get: () => ({ fetch: (input, init) => rateLimiter.fetch(input instanceof Request ? input : new Request(input, init)) }) },
    REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    RADAR_KV: { get: async key => values.get(key) || null }
  };
  const enrolled = await worker.fetch(new Request("https://worker.test/api/ai/enroll", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.77" },
    body: JSON.stringify({ deviceId, deviceSecret })
  }), env);
  assert.equal(enrolled.status, 200, await enrolled.clone().text());
  const stored = await (await registry.fetch(request("/get?deviceId=" + deviceId))).json();
  assert.equal(stored.device.token, "f".repeat(120), "legacy FCM token must survive AI enrollment");
  assert.deepEqual(stored.device.config, { symbols: ["BTCUSDT"], rules: [{ id: "legacy-rule" }] });
});


test("FCM token is promoted only after the authenticated device acknowledges its one-time challenge", async () => {
  const registry = new DeviceRegistryDurableObject(mockContext(), {});
  const deviceId = "fcm_proof_device_identifier_123";
  const deviceSecret = "e".repeat(43);
  const challenge = "a".repeat(64);
  const digest = async value => {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  };
  const secretHash = await digest(deviceSecret);
  const challengeHash = await digest(challenge);
  const candidateToken = "f".repeat(140);
  await registry.fetch(request("/upsertBatch", "POST", {
    devices: [{
      deviceId,
      token: "o".repeat(120),
      secretHash,
      config: { rules: [{ id: "proof-rule" }] },
      pendingFcm: { token: candidateToken, challengeHash, expiresAt: Date.now() + 120000 }
    }]
  }));
  const env = {
    DEVICE_REGISTRY: {
      idFromName: name => name,
      get: () => ({ fetch: (input, init) => registry.fetch(input instanceof Request ? input : new Request(input, init)) })
    },
    REQUEST_LIMITER: { limit: async () => ({ success: true }) }
  };
  const ack = value => worker.fetch(new Request("https://worker.test/api/fcm/ack", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-device-id": deviceId,
      "x-device-secret": deviceSecret
    },
    body: JSON.stringify({ challenge: value })
  }), env);
  const denied = await ack("b".repeat(64));
  assert.equal(denied.status, 403, "an incorrect challenge must not activate the candidate token");
  assert.equal((await (await registry.fetch(request("/get?deviceId=" + deviceId))).json()).device.token, "o".repeat(120), "previous verified token remains active during rotation");
  const accepted = await ack(challenge);
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { ok: true, verified: true });
  const stored = (await (await registry.fetch(request("/get?deviceId=" + deviceId))).json()).device;
  assert.equal(stored.token, candidateToken, "the token is promoted only after proof");
  assert.equal(stored.pendingFcm, undefined, "the one-time challenge is cleared after acknowledgement");
  const status = await worker.fetch(new Request("https://worker.test/api/fcm/status", {
    headers: { "x-device-id": deviceId, "x-device-secret": deviceSecret }
  }), env);
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { verified: true, pending: false });
});


test("market cache reset endpoint is staging-only and requires the ephemeral load-test token", async () => {
  const cache = new MarketQuoteCacheDurableObject(mockContext(), { LOAD_TEST_MODE: "true" });
  cache.quoteCache.set("fixture", { at: Date.now(), row: { symbol: "BTC" } });
  const env = {
    LOAD_TEST_MODE: "true",
    LOAD_TEST_TOKEN: "load-test-secret",
    MARKET_CACHE: {
      idFromName: name => name,
      get: () => ({ fetch: (input, init) => cache.fetch(input instanceof Request ? input : new Request(input, init)) })
    }
  };
  const clear = token => worker.fetch(new Request("https://worker.test/api/loadtest/market-cache/clear", {
    method: "POST",
    headers: token ? { "x-load-test-token": token } : undefined
  }), env);
  assert.equal((await clear("wrong-token")).status, 404, "invalid load-test credentials must not clear cache");
  assert.equal(cache.quoteCache.size, 1);
  const cleared = await clear("load-test-secret");
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), { ok: true, cleared: true });
  assert.equal(cache.quoteCache.size, 0);
  assert.equal((await worker.fetch(new Request("https://worker.test/api/loadtest/market-cache/clear", {
    method: "POST",
    headers: { "x-load-test-token": "load-test-secret" }
  }), {})).status, 404, "the route is absent outside isolated load-test mode");
});


test("synthetic FCM enrollment is accepted only with the ephemeral staging token", async () => {
  const objects = new Map();
  const registry = {
    idFromName: name => name,
    get(id) {
      if (!objects.has(id)) objects.set(id, new DeviceRegistryDurableObject(mockContext(), {}));
      const object = objects.get(id);
      return { fetch: (input, init) => object.fetch(input instanceof Request ? input : new Request(input, init)) };
    }
  };
  const env = {
    LOAD_TEST_MODE: "true",
    LOAD_TEST_TOKEN: "ephemeral-load-secret",
    DEVICE_REGISTRY: registry,
    REQUEST_LIMITER: { limit: async () => ({ success: true }) }
  };
  const deviceId = "synthetic_load_device_123456";
  const deviceSecret = "L".repeat(43);
  const token = "z".repeat(140);
  const response = await worker.fetch(new Request("https://worker.test/api/register", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-load-test-token": "ephemeral-load-secret",
      "x-load-test-ip": "synthetic-user-1"
    },
    body: JSON.stringify({ deviceId, deviceSecret, token })
  }), env);
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(await response.json(), {
    ok: true, deviceId, verified: true, loadTest: true, storage: "sharded-durable-objects"
  });
  const deniedEnv = { ...env, LOAD_TEST_MODE: "false" };
  const denied = await worker.fetch(new Request("https://worker.test/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deviceId: "production_like_device_123456", deviceSecret, token })
  }), deniedEnv);
  assert.equal(denied.status, 503, "without staging mode, registration must require real FCM configuration");
});

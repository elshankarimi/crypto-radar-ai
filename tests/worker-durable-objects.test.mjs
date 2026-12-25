import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RateLimitDurableObject, DeviceRegistryDurableObject } from "../cloudflare/worker.js";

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
  const workerHosts = extract(worker, "const allowedHosts = new Set(");
  const missing = appHosts.filter(host => !workerHosts.includes(host));
  assert.deepEqual(missing, []);
});

test("production throttling avoids per-request Durable Objects and registry fan-out uses one shard", () => {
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
  assert.ok(scheduledBlock.includes('idFromName("device-registry:v2")'), "scheduled fan-out uses one stable registry object");
  assert.equal((scheduledBlock.match(/env\.DEVICE_REGISTRY\.get\(/g) || []).length, 1, "scheduled fan-out makes one registry request");
  assert.ok(!scheduledBlock.includes("for(let shard=0;shard<64"), "scheduled fan-out does not query 64 registry shards");
  assert.ok(wrangler.includes('name = "REQUEST_LIMITER"'), "native rate limit binding is configured");
  assert.ok(wrangler.includes("period = 60"), "native rate limiter uses a supported 60-second period");
});

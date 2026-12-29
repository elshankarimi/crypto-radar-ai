import assert from "node:assert/strict";

const base = String(process.env.BASE_URL || "").replace(/\/$/, "");
const token = String(process.env.LOAD_TEST_TOKEN || "");
assert.ok(token.length >= 32, "isolated staging token is required");
const target = new URL(base);
assert.equal(target.protocol, "https:", "DAST target must use HTTPS");
assert.match(target.hostname, /^crypto-radar-loadtest-[0-9]+\.[a-z0-9.-]+\.workers\.dev$/i, "DAST is restricted to this run's isolated load-test Worker");

async function call(path, init = {}) {
  return fetch(base + path, {
    ...init,
    headers: {
      "x-load-test-token": token,
      ...(init.headers || {})
    },
    redirect: "manual",
    signal: AbortSignal.timeout(15000)
  });
}

const health = await call("/health");
assert.equal(health.status, 200, "staging health endpoint must be available");
for (const [header, expected] of [
  ["strict-transport-security", /^max-age=31536000$/i],
  ["x-content-type-options", /^nosniff$/i],
  ["x-frame-options", /^DENY$/i],
  ["referrer-policy", /^no-referrer$/i],
  ["content-security-policy", /default-src 'none'; frame-ancestors 'none'/i]
]) {
  const value = health.headers.get(header) || "";
  assert.match(value, expected, header + " must be present and strict");
}
assert.match(health.headers.get("permissions-policy") || "", /camera=\(\)/i);
console.log("PASS: transport and browser security response headers");

const deniedPreflight = await call("/api/sync", {
  method: "OPTIONS",
  headers: {
    origin: "https://attacker.example",
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type,x-device-secret"
  }
});
assert.equal(deniedPreflight.status, 403, "untrusted browser origins must fail preflight");

const appPreflight = await call("/api/sync", {
  method: "OPTIONS",
  headers: {
    origin: "https://localhost",
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type,x-device-secret"
  }
});
assert.equal(appPreflight.status, 204, "the Android app WebView origin must pass preflight");
assert.equal(appPreflight.headers.get("access-control-allow-origin"), "https://localhost");
assert.doesNotMatch(appPreflight.headers.get("access-control-allow-headers") || "", /x-load-test-token/i);
console.log("PASS: CORS allowlist and preflight restrictions");

const unauthenticated = await call("/api/sync", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ rules: [], watchlist: [] })
});
assert.equal(unauthenticated.status, 401, "cloud sync must reject requests without a per-device credential");
console.log("PASS: cloud sync access control");

const unauthenticatedUnregister = await call("/api/unregister", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}"
});
assert.equal(unauthenticatedUnregister.status, 401, "device deletion must reject requests without a per-device credential");

const unauthenticatedPush = await call("/api/test-push", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}"
});
assert.equal(unauthenticatedPush.status, 401, "test notifications must reject requests without a per-device credential");
console.log("PASS: unregister and push endpoints require device authentication");

const oversized = await call("/api/register", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "x".repeat(1000001)
});
assert.equal(oversized.status, 413, "oversized request bodies must be rejected before route parsing");
console.log("PASS: streamed request-body size limit");

console.log("DAST/API security smoke checks passed against isolated staging only.");

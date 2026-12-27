import test from "node:test";
import assert from "node:assert/strict";
import { compareQuoteFreshness, quoteFreshnessTimestamp } from "../src/quoteFreshness.ts";

test("receive-time quote outranks an older exchange-timestamp quote", () => {
  const now = 1_800_000_000_000;
  const olderTimestamped = { sourceTime: now - 110_000, receivedAt: now - 500 };
  const newerReceiveTime = { sourceTime: null, receivedAt: now - 250 };
  assert.ok(compareQuoteFreshness(olderTimestamped, newerReceiveTime) > 0);
});

test("upstream timestamps are used when available", () => {
  const now = 1_800_000_000_000;
  const older = { sourceTime: now - 5_000, receivedAt: now - 100 };
  const newer = { sourceTime: now - 1_000, receivedAt: now - 300 };
  assert.ok(compareQuoteFreshness(newer, older) < 0);
});

test("invalid or absent upstream timestamps fall back to receive time", () => {
  const now = 1_800_000_000_000;
  assert.equal(quoteFreshnessTimestamp({ sourceTime: null, receivedAt: now - 200 }), now - 200);
  assert.equal(quoteFreshnessTimestamp({ sourceTime: Number.NaN, receivedAt: now - 100 }), now - 100);
});

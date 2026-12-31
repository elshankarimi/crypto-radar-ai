import test from "node:test";
import assert from "node:assert/strict";
import { buildCryptoRadarIntelligenceExport } from "../src/intelligenceExport.ts";

const now = 1_800_000_000_000;
const quote = {
  symbol: "BTC", price: 90_000, change: 1.2, source: "Binance",
  sourceTime: now - 1000, receivedAt: now, ageMs: 1000,
  quality: "exchange-timestamp", market: "CEX"
};

test("exports a typed CEX quote without inventing a verdict", () => {
  const result = buildCryptoRadarIntelligenceExport({
    asset: { kind: "cex", symbol: "BTC", canonicalId: "cex:binance:BTCUSDT", exchange: "Binance", pair: "BTCUSDT" },
    quote, timeframe: "15m", now
  });
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.asset.canonicalId, "cex:binance:BTCUSDT");
  assert.equal(result.market.quote.price, 90_000);
  assert.equal(result.verdict.status, "insufficient");
  assert.equal(result.verdict.updatedAt, null);
  assert.ok(result.provenance.missingFields.includes("verdictUpdatedAt"));
});

test("preserves sampled-flow provenance and does not relabel unavailable flow", () => {
  const result = buildCryptoRadarIntelligenceExport({
    asset: { kind: "cex", symbol: "BTC", canonicalId: "cex:binance:BTCUSDT", exchange: "Binance", pair: "BTCUSDT" },
    quote, timeframe: "1h", now,
    flow: {
      symbol: "BTC", windowHours: 1, buyUsd: 100, sellUsd: 50, netUsd: 50,
      buyRatio: 2 / 3, largeBuyUsd: 0, largeSellUsd: 0, largeTradeCount: 0,
      tradeCount: 12, coverage: "sampled", sampleNote: "bounded sample", updatedAt: now - 2000,
      marketKind: "CEX", source: "Binance", sources: ["Binance"], sourceCount: 1
    }
  });
  assert.equal(result.flow.coverage, "sampled");
  assert.equal(result.flow.sourceCount, 1);
  assert.equal(result.flow.sampleNote, "bounded sample");
});

test("filters unlock events with mismatched identity or missing provenance", () => {
  const result = buildCryptoRadarIntelligenceExport({
    asset: { kind: "dex", symbol: "ABC", canonicalId: "dex:base:0xabc", chain: "base", address: "0xabc" },
    quote, timeframe: "4h", now,
    unlockEvents: [
      { assetCanonicalId: "dex:base:0xabc", eventAt: now + 86_400_000, amount: 100, unit: "ABC", source: "provider", sourceTime: now },
      { assetCanonicalId: "dex:base:0xdef", eventAt: now + 86_400_000, amount: 100, unit: "ABC", source: "provider", sourceTime: now },
      { assetCanonicalId: "dex:base:0xabc", eventAt: now, amount: 100, unit: "ABC", source: "", sourceTime: now }
    ]
  });
  assert.equal(result.context.unlockEvents.length, 1);
});

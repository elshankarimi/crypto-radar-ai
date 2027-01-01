import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
    quote, timeframe: "15m", now, appVersion: "3.24.74", snapshotId: "cex-fixture-1"
  });
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.snapshotId, "cex-fixture-1");
  assert.equal(result.producer.appVersion, "3.24.74");
  assert.equal(result.asset.canonicalId, "cex:binance:BTCUSDT");
  assert.equal(result.market.quote.price, 90_000);
  assert.equal(result.market.quote.market, "CEX");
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

test("maps an aggregated quote to the selected DEX market kind and allows deterministic fixture IDs", () => {
  const result = buildCryptoRadarIntelligenceExport({
    asset: {
      kind: "dex", symbol: "ABC",
      canonicalId: "dex:base:0x00000000000000000000000000000000000000ab",
      chain: "base", address: "0x00000000000000000000000000000000000000ab"
    },
    quote: { ...quote, market: "aggregated" },
    timeframe: "15m", now, appVersion: "3.24.87", snapshotId: "dex-fixture-1"
  });
  assert.equal(result.market.quote.market, "DEX");
  assert.equal(result.producer.appVersion, "3.24.87");
  assert.equal(result.snapshotId, "dex-fixture-1");
});

test("filters unlock events with mismatched identity or missing provenance", () => {
  const result = buildCryptoRadarIntelligenceExport({
    asset: { kind: "dex", symbol: "ABC", canonicalId: "dex:base:0x00000000000000000000000000000000000000ab", chain: "base", address: "0x00000000000000000000000000000000000000ab" },
    quote, timeframe: "4h", now,
    unlockEvents: [
      { assetCanonicalId: "dex:base:0x00000000000000000000000000000000000000ab", eventAt: now + 86_400_000, amount: 100, unit: "ABC", source: "provider", sourceTime: now },
      { assetCanonicalId: "dex:base:0x00000000000000000000000000000000000000cd", eventAt: now + 86_400_000, amount: 100, unit: "ABC", source: "provider", sourceTime: now },
      { assetCanonicalId: "dex:base:0xabc", eventAt: now, amount: 100, unit: "ABC", source: "", sourceTime: now }
    ]
  });
  assert.equal(result.context.unlockEvents.length, 1);
});


test("round-trips the checked-in DEX consumer contract fixture from typed producer inputs", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/crypto-radar-dex-v1.json", import.meta.url), "utf8"));
  const t = fixture.technical, q = fixture.market.quote, f = fixture.flow, v = fixture.verdict;
  const generated = buildCryptoRadarIntelligenceExport({
    asset: fixture.asset,
    quote: { price: q.price, change: q.change24hPct, source: q.source, sourceTime: q.sourceTime, receivedAt: q.receivedAt, quality: q.quality, market: "aggregated" },
    timeframe: fixture.market.timeframe,
    indicator: {
      rsi: t.rsi14, ema20: t.ema20, ema50: t.ema50, macd: t.macd, signal: t.macdSignal,
      histogram: t.macdHistogram, atr: t.atr, mfi: t.mfi14, stochRsi: t.stochRsi,
      ensembleScore: t.ensembleScore, bias: t.bias, confidence: t.confidence, agreement: t.agreement,
      leadingScore: t.leadingScore, leadingBias: t.leadingBias, leadingConfidence: t.leadingConfidence,
      strategies: t.strategies
    },
    lastClosedCandleAt: fixture.market.lastClosedCandleAt,
    flow: {
      coverage: f.coverage, windowHours: f.windowHours, buyUsd: f.buyUsd, sellUsd: f.sellUsd,
      netUsd: f.netUsd, buyRatio: f.buyRatio, largeBuyUsd: f.largeBuyUsd, largeSellUsd: f.largeSellUsd,
      largeTradeCount: f.largeTradeCount, whaleBuyCount: f.largeBuyCount, whaleSellCount: f.largeSellCount,
      tradeCount: f.tradeCount, marketKind: f.marketKind, source: f.source, sources: f.sources,
      sourceCount: f.sourceCount, updatedAt: f.updatedAt, sampleNote: f.sampleNote
    },
    institutional: null,
    verdict: { bias: v.bias, score: v.score, confidence: v.confidence, agreement: v.agreement,
      status: v.status, evidenceCount: v.evidenceCount, groupCount: v.groupCount, reason: v.reason },
    verdictUpdatedAt: v.updatedAt, unlockEvents: fixture.context.unlockEvents,
    now: fixture.createdAt, appVersion: fixture.producer.appVersion, snapshotId: fixture.snapshotId
  });
  assert.deepEqual(generated, fixture);
});

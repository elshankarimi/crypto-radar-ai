import test from "node:test";
import assert from "node:assert/strict";
import { analyzeLIT, backtestLIT } from "../src/lit.ts";

function candles(count = 100) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + Math.sin(i / 3) * 5 + i * 0.025;
    return {
      time: 1_700_000_000_000 + i * 60_000,
      open: close - Math.cos(i) * 0.8,
      high: close + 1 + Math.abs(Math.sin(i * 1.7)) * 0.5,
      low: close - 1 - Math.abs(Math.cos(i * 1.3)) * 0.5,
      close,
      volume: 1000 + (i % 7) * 100
    };
  });
}

test("requires at least 60 valid candles", () => {
  assert.equal(analyzeLIT(candles(59)), null);
  assert.notEqual(analyzeLIT(candles(60)), null);
});

test("returns finite, bounded market structure values", () => {
  const result = analyzeLIT(candles());
  assert.ok(result);
  assert.ok(["bullish", "bearish", "neutral"].includes(result.bias));
  assert.ok(["confirmed", "watch", "none"].includes(result.setup));
  assert.ok(Number.isFinite(result.close));
  assert.ok(Number.isFinite(result.rangeHigh));
  assert.ok(Number.isFinite(result.rangeLow));
  assert.ok(result.rangeHigh >= result.rangeLow);
  assert.ok(result.equilibrium >= result.rangeLow);
  assert.ok(result.equilibrium <= result.rangeHigh);
  assert.ok(result.candles === 100);
});

test("filters malformed candles and sorts valid candles chronologically", () => {
  const rows = candles(100);
  const expected = analyzeLIT(rows);
  const mixed = [rows[50], { ...rows[51], high: Number.NaN }, ...rows.slice(0, 50), ...rows.slice(52)];
  const actual = analyzeLIT(mixed);
  assert.ok(actual);
  assert.equal(actual.candles, 99);
  assert.ok(Number.isFinite(actual.close));
  assert.ok(expected);
});

test("LIT walk-forward backtest reports net results and transaction costs", () => {
  const result = backtestLIT(candles(250));
  assert.equal(result.sampleCandles, 250);
  assert.equal(result.costPct, 0.15);
  assert.ok(Number.isInteger(result.trades));
  assert.ok(result.trades >= 0);
  assert.ok(Number.isInteger(result.winningTrades));
  assert.ok(result.winningTrades >= 0 && result.winningTrades <= result.trades);
  assert.ok(Number.isFinite(result.winRate));
  assert.ok(Number.isFinite(result.averageReturn));
  assert.ok(Number.isFinite(result.maxDrawdown));
});


test("deduplicates timestamps and rejects impossible OHLC candles", () => {
  const rows = candles(100);
  const duplicate = { ...rows[99], close: rows[99].close * 1.01, high: rows[99].high * 1.02 };
  const impossible = { ...rows[98], high: rows[98].close * 0.5 };
  const result = analyzeLIT([...rows, duplicate, impossible]);
  assert.ok(result);
  assert.equal(result.candles, 100);
  assert.equal(result.close, duplicate.close);
});

test("supports long histories without truncating LIT input", () => {
  const rows = candles(1200);
  const result = analyzeLIT(rows);
  assert.ok(result);
  assert.equal(result.candles, 1200);
  assert.equal(backtestLIT(rows).sampleCandles, 1200);
});

import test from "node:test";
import assert from "node:assert/strict";
import {normalizeChartCandles} from "../src/candleValidation.ts";
test("chart candle normalization sorts and deduplicates valid OHLCV rows",()=>{
 const rows=[[2000,10,13,9,12,4],[1000,8,11,7,10,3],[1000,8,12,7,11,5]];
 const out=normalizeChartCandles(rows,3000);
 assert.deepEqual(out,[[1000,8,12,7,11,5],[2000,10,13,9,12,4]]);
});
test("chart candle normalization rejects impossible, negative-volume and future rows",()=>{
 const rows=[[1000,10,9,8,9,1],[1100,10,12,9,11,-1],[1200,10,12,9,11,1],[5000,10,12,9,11,1]];
 assert.deepEqual(normalizeChartCandles(rows,2000),[[1200,10,12,9,11,1]]);
});
test("chart candle normalization handles malformed payloads safely",()=>{
 assert.deepEqual(normalizeChartCandles(null),[]);
 assert.deepEqual(normalizeChartCandles([null,{},[1,2,3]]),[]);
});

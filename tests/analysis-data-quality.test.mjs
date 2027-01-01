import test from "node:test";
import assert from "node:assert/strict";
import {normalizeAnalysisCandles,analyze,backtestEnsemble} from "../src/analysis.ts";
const valid=(time,close=100)=>({time,open:close-1,high:close+2,low:close-2,close,volume:10});
test("analysis input is sorted, deduplicated and rejects impossible OHLCV",()=>{
 const rows=[valid(2),valid(1),{...valid(3),high:90},{...valid(4),volume:-1},valid(1,105)];
 const normalized=normalizeAnalysisCandles(rows);
 assert.deepEqual(normalized.map(x=>x.time),[1,2]);
 assert.equal(normalized[0].close,105);
});
test("analysis returns insufficient data instead of calculating on malformed candles",()=>{
 assert.equal(analyze([{...valid(1),high:1}]),null);
});
test("walk-forward backtest reports normalized candle count and bounds transaction cost",()=>{
 const rows=Array.from({length:90},(_,i)=>valid(i+1,100+i*.15));
 const result=backtestEnsemble([...rows,{...valid(90),high:1}],99);
 assert.equal(result.sampleCandles,90);
 assert.equal(result.costPct,5);
});

import test from "node:test";
import assert from "node:assert/strict";
import { filterFreshExecutedTrades, normalizeTradeTimestamp } from "../src/tradeFreshness.ts";

test("normalizes seconds, milliseconds, microseconds and nanoseconds to milliseconds",()=>{
 const now=1_800_000_000_000;
 assert.equal(normalizeTradeTimestamp(now/1000),now);
 assert.equal(normalizeTradeTimestamp(now),now);
 assert.equal(normalizeTradeTimestamp(now*1000),now);
 assert.equal(normalizeTradeTimestamp(now*1_000_000),now);
});

test("accepts only valid executed trades within the live freshness window",()=>{
 const now=1_800_000_000_000;
 const trades=[
  {price:100,quantity:2,sell:false,time:now-1000},
  {price:101,quantity:1,sell:true,time:(now-2000)/1000},
  {price:99,quantity:3,sell:false,time:(now-3000)*1000},
  {price:98,quantity:1,sell:false,time:now-181000},
  {price:97,quantity:1,sell:false,time:now+60000},
  {price:0,quantity:1,sell:false,time:now-1000},
  {price:100,quantity:0,sell:false,time:now-1000},
  {price:100,quantity:1,sell:"buy",time:now-1000}
 ];
 const result=filterFreshExecutedTrades(trades as any,now,180000);
 assert.equal(result.length,3);
 assert.ok(result.every(row=>row.time>=now-180000&&row.time<=now+30000));
});

test("stale or malformed provider payloads produce no usable sample so fallback can continue",()=>{
 const now=1_800_000_000_000;
 const stale=Array.from({length:5},(_,i)=>({price:100+i,quantity:1,sell:i%2===0,time:now-600000-i*1000}));
 const malformed=[{price:100,quantity:1,sell:false,time:"not-a-time" as any}];
 assert.deepEqual(filterFreshExecutedTrades(stale,now,180000),[]);
 assert.deepEqual(filterFreshExecutedTrades(malformed,now,180000),[]);
});

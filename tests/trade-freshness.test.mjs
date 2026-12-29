import test from "node:test";
import assert from "node:assert/strict";
import { collectFreshTradeSources, filterFreshExecutedTrades, normalizeTradeTimestamp } from "../src/tradeFreshness.ts";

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
 const result=filterFreshExecutedTrades(trades,now,180000);
 assert.equal(result.length,3);
 assert.ok(result.every(row=>row.time>=now-180000&&row.time<=now+30000));
});

test("stale or malformed provider payloads produce no usable sample so fallback can continue",()=>{
 const now=1_800_000_000_000;
 const stale=Array.from({length:5},(_,i)=>({price:100+i,quantity:1,sell:i%2===0,time:now-600000-i*1000}));
 const malformed=[{price:100,quantity:1,sell:false,time:"not-a-time"}];
 assert.deepEqual(filterFreshExecutedTrades(stale,now,180000),[]);
 assert.deepEqual(filterFreshExecutedTrades(malformed,now,180000),[]);
});

test("Binance-first ordered fallback skips stale data and does not probe KCEX when two better venues are fresh",async()=>{
 const now=1_800_000_000_000,calls=[];
 const sample=(name,age)=>({name,trades:Array.from({length:3},(_,i)=>({price:100+i,quantity:1,sell:i%2===0,time:now-age-i*1000}))});
 const result=await collectFreshTradeSources([
  async()=>{calls.push("Binance");return sample("Binance",600000);},
  async()=>{calls.push("Coinbase");return sample("Coinbase",1000);},
  async()=>{calls.push("Bybit");return sample("Bybit",2000);},
  async()=>{calls.push("KuCoin");return sample("KuCoin",3000);},
  async()=>{calls.push("MEXC");throw Error("blocked");},
  async()=>{calls.push("OKX");throw Error("blocked");},
  async()=>{calls.push("Gate.io");throw Error("blocked");},
  async()=>{calls.push("KCEX");return sample("KCEX",1000);}
 ],now,180000,2,2);
 assert.deepEqual(calls,["Binance","Coinbase","Bybit","KuCoin"]);
 assert.deepEqual(result.map(x=>x.name),["Coinbase","Bybit"]);
 assert.ok(result.every(x=>x.trades.every(t=>t.time>=now-180000)));
});

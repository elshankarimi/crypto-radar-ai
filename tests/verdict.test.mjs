import test from "node:test";
import assert from "node:assert/strict";
import { closedCandlesForTimeframe, calculateOscillatorVerdict, buildInstitutionalVerdict, buildTradeFlowVerdict, buildLitVerdict, fuseMarketVerdicts, getTradeFlowWindowsForTimeframe, getTradeFlowWindowWeightsForTimeframe, getRelatedTimeframes } from "../src/verdict.ts";
import { calculateTDSequential } from "../src/tdSequential.ts";

const now=Date.now();
const makeCandles=(direction=1,count=260)=>Array.from({length:count},(_,i)=>{
 const close=100+direction*i*.2+Math.sin(i/4)*.12;
 return {time:now-(count-i)*60_000,open:close-direction*.12,high:close+.3,low:close-.3,close,volume:1000+i*2};
});
const evidence=(id,group,bias,score)=>({id,label:id,group,bias,score,confidence:80,updatedAt:now,maxAgeMs:60_000,weight:1,note:"test"});

test("oscillator ensemble detects sustained bullish and bearish trends",()=>{
 const up=calculateOscillatorVerdict(makeCandles(1));
 const down=calculateOscillatorVerdict(makeCandles(-1));
 assert.ok(up);
 assert.ok(down);
 assert.equal(up.bias,"bullish");
 assert.equal(down.bias,"bearish");
 assert.ok(up.sampleCount>=5);
});

test("institutional verdict ignores unavailable metrics and requires independent fresh evidence",()=>{
 const metric=(signal,score,source)=>({signal,score,value:null,detail:"",source,updatedAt:now});
 const bundle={fetchedAt:now,etfFlow:metric("bullish",85,"ETF"),longTermHolders:metric("bullish",80,"LTH"),whales:metric("unavailable",null,"Nansen"),spotDemand:metric("bullish",90,"CVD"),smartAccumulation:metric("unavailable",null,"Nansen"),orderBookImbalance:metric("bullish",75,"OrderBook"),fundingRate:metric("neutral",50,"Funding"),openInterest:metric("unavailable",null,"OI"),longShortRatio:metric("unavailable",null,"L/S"),derivativesPositioning:metric("unavailable",null,"Derivatives")};
 const result=buildInstitutionalVerdict(bundle);
 assert.ok(result);
 assert.equal(result.bias,"bullish");
 assert.equal(result.sampleCount,5);
 assert.equal(buildInstitutionalVerdict(null),null);
});

test("trade-flow verdict incorporates buy/sell imbalance and large-trade direction",()=>{
 const flow={symbol:"RARE",windowHours:1,buyUsd:800,sellUsd:200,netUsd:600,buyRatio:.8,largeBuyUsd:300,largeSellUsd:20,largeTradeCount:4,whaleBuyCount:3,whaleSellCount:1,tradeCount:120,coverage:"sampled",sampleNote:"sample",updatedAt:now,marketKind:"CEX",source:"Binance",sources:["Binance","Bybit"],sourceCount:2,buyCount:70,sellCount:50,volumeUsd:2000,directionalSource:"Binance + Bybit"};
 const result=buildTradeFlowVerdict([flow]);
 assert.ok(result);
 assert.equal(result.bias,"bullish");
 assert.ok(result.confidence>50);
});

test("LIT verdict is emitted only when timeframe data exists and records confirmed count",()=>{
 assert.equal(buildLitVerdict("bullish",2,[]),null);
 const result=buildLitVerdict("bullish",2,[{result:{updatedAt:now}},{result:{updatedAt:now-1000}}]);
 assert.ok(result);
 assert.equal(result.bias,"bullish");
 assert.equal(result.sampleCount,2);
});

test("aggregate verdict requires three valid signals across at least two independent domains",()=>{
 const insufficient=fuseMarketVerdicts([evidence("chart","technical","bullish",.8),evidence("osc","technical","bullish",.7)]);
 assert.equal(insufficient.status,"insufficient");
 const missingDomain=fuseMarketVerdicts([evidence("chart","technical","bullish",.8),evidence("osc","technical","bullish",.7),evidence("flow","flow","bullish",.6)]);
 assert.equal(missingDomain.status,"insufficient");
 const bullish=fuseMarketVerdicts([
  evidence("chart","technical","bullish",.8),
  evidence("osc","technical","bullish",.7),
  evidence("flow","flow","bullish",.6),
  evidence("lit","structure","bullish",.5)
 ]);
 assert.equal(bullish.bias,"bullish");
 assert.equal(bullish.status,"ready");
 assert.equal(bullish.groupCount,3);
});

test("aggregate verdict returns wait when independent sources conflict or become stale",()=>{
 const conflict=fuseMarketVerdicts([
  evidence("chart","technical","bullish",.8),
  evidence("osc","technical","bullish",.7),
  evidence("flow","flow","bearish",-.8),
  evidence("lit","structure","neutral",0)
 ]);
 assert.equal(conflict.status,"conflict");
 assert.equal(conflict.bias,"neutral");
 const stale={...evidence("old","flow","bullish",.9),updatedAt:now-3_600_000,maxAgeMs:60_000};
 const staleResult=fuseMarketVerdicts([evidence("chart","technical","bullish",.8),evidence("osc","technical","bullish",.7),stale]);
 assert.equal(staleResult.status,"insufficient");
});

test("closed-candle filter removes live bars, invalid OHLC and duplicate timestamps",()=>{
 const rows=makeCandles(1,4),now=rows[3].time+299_999;
 const result=closedCandlesForTimeframe([...rows,rows[2],{...rows[1],high:1,low:10}], "5m",now);
 assert.equal(result.length,3);
 assert.deepEqual(result.map(x=>x.time),[rows[0].time,rows[1].time,rows[2].time]);
});

test("unavailable neutral metrics are not counted as evidence",()=>{
 const metric=(signal,score)=>({signal,score,value:null,detail:"",source:"test",updatedAt:now});
 const empty={fetchedAt:now,etfFlow:metric("neutral",null),longTermHolders:metric("neutral",null),whales:metric("unavailable",null),spotDemand:metric("unavailable",null),smartAccumulation:metric("unavailable",null),orderBookImbalance:metric("unavailable",null),fundingRate:metric("unavailable",null),openInterest:metric("unavailable",null),longShortRatio:metric("unavailable",null),derivativesPositioning:metric("unavailable",null)};
 assert.equal(buildInstitutionalVerdict(empty),null);
});

test("trade-flow windows follow the selected chart timeframe and exclude distant horizons",()=>{
 assert.deepEqual(getTradeFlowWindowsForTimeframe("15m"),[.25,.5,1,4]);
 assert.deepEqual(getTradeFlowWindowsForTimeframe("1h"),[.25,1,4,8]);
 assert.deepEqual(getTradeFlowWindowsForTimeframe("4h"),[1,4,8,24]);
 assert.deepEqual(getTradeFlowWindowsForTimeframe("1d"),[4,8,24,168]);
 assert.deepEqual(getTradeFlowWindowWeightsForTimeframe("1h"),[.9,1.2,.9,.7]);
 assert.deepEqual(getTradeFlowWindowWeightsForTimeframe("4h"),[.9,1.2,.9,.7]);
 assert.deepEqual(getTradeFlowWindowWeightsForTimeframe("1d"),[.8,.9,1.2,.7]);
 assert.deepEqual(getRelatedTimeframes("15m"),["15m","1h","4h"]);
 assert.deepEqual(getRelatedTimeframes("1h"),["15m","1h","4h"]);
 assert.deepEqual(getRelatedTimeframes("4h"),["1h","4h","1d"]);
 assert.deepEqual(getRelatedTimeframes("1d"),["4h","1d","1w"]);
});

test("TD Sequential emits TD9 BUY/SELL setup markers and TD13 countdown confirmations",()=>{
 const down=Array.from({length:40},(_,i)=>{const close=200-i;return {time:now+i*60000,open:close+.2,high:close+.4,low:close-.4,close,volume:100};});
 const up=Array.from({length:40},(_,i)=>{const close=100+i;return {time:now+i*60000,open:close-.2,high:close+.4,low:close-.4,close,volume:100};});
 const buy=calculateTDSequential(down),sell=calculateTDSequential(up);
 assert.ok(buy.some(x=>x.setup===9&&x.direction==="buy"));
 assert.ok(buy.some(x=>x.countdown===13&&x.direction==="buy"));
 assert.ok(sell.some(x=>x.setup===9&&x.direction==="sell"));
 assert.ok(sell.some(x=>x.countdown===13&&x.direction==="sell"));
});

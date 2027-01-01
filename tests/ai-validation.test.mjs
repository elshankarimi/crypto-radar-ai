import test from "node:test";
import assert from "node:assert/strict";
import {normalizeAIAnalysis} from "../src/aiValidation.ts";
const valid={bias:"bullish",confidence:84,summary:"Evidence-based summary",bullishFactors:["Trend"],bearishFactors:[],entryZone:"Wait for retest",invalidation:"Close below support",targets:["T1","T2"],scenarios:["Breakout"],risks:["Volatility"],timeHorizon:"1h",disclaimer:"Not guaranteed"};
test("AI response is normalized to the typed bounded contract",()=>{
 const result=normalizeAIAnalysis({...valid,confidence:140,summary:" x ".repeat(1000),bullishFactors:[" Trend ","Trend",null],timeframeOutlook:[{timeframe:"1h",bias:"neutral",confidence:120,reason:"reason",historicalWinRate:150,historicalSampleCount:12},{timeframe:"bad",bias:"bullish",reason:"skip"}]});
 assert.equal(result.confidence,100);
 assert.equal(result.bullishFactors.length,1);
 assert.ok(result.summary.length<=1600);
 assert.equal(result.timeframeOutlook?.length,1);
 assert.equal(result.timeframeOutlook?.[0].historicalWinRate,100);
});
test("invalid bias or missing summary is rejected",()=>{
 assert.throws(()=>normalizeAIAnalysis({...valid,bias:"BUY"}));
 assert.throws(()=>normalizeAIAnalysis({...valid,summary:" "}));
});
test("malformed model arrays and optional fields are safely bounded",()=>{
 const result=normalizeAIAnalysis({...valid,bullishFactors:"not-array",targets:[1,"T1"],risks:[{}],confidence:"bad"});
 assert.deepEqual(result.bullishFactors,[]);
 assert.deepEqual(result.targets,["T1"]);
 assert.deepEqual(result.risks,[]);
 assert.equal(result.confidence,0);
});

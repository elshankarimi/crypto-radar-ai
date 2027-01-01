import test from "node:test";
import assert from "node:assert/strict";
import {estimateLeadingForecast} from "../src/forecast.ts";

function candles(count=280){
 const rows=[];let previous=100;
 for(let i=0;i<count;i++){
  const close=100+i*.035+Math.sin(i/7)*2.2+Math.sin(i/19)*1.1;
  const open=previous,high=Math.max(open,close)+.45+Math.abs(Math.sin(i))*.2,low=Math.min(open,close)-.4-Math.abs(Math.cos(i))*.2;
  rows.push({time:1700000000000+i*3600000,open,high,low,close,volume:1000+((i*137)%500)});
  previous=close;
 }
 return rows;
}

test("independent leading forecast rejects insufficient history",()=>{
 assert.equal(estimateLeadingForecast(candles(100),3),null);
});

test("independent leading forecast returns bounded empirical probabilities from historical analogues",()=>{
 const result=estimateLeadingForecast(candles(),3);
 assert.ok(result);
 assert.ok(result.samples>=20&&result.samples<=30);
 for(const value of [result.bullishProbability,result.bearishProbability,result.neutralProbability])assert.ok(Number.isInteger(value)&&value>=0&&value<=100);
 assert.ok(Math.abs(result.bullishProbability+result.bearishProbability+result.neutralProbability-100)<=1);
 assert.equal(result.horizonBars,3);
});

test("forecast excludes overlapping outcomes from the live context and requires enough independent analogues",()=>{
 assert.equal(estimateLeadingForecast(candles(220),12),null);
 const result=estimateLeadingForecast(candles(360),12);
 assert.ok(result);
 assert.equal(result.samples,20);
 assert.equal(result.horizonBars,12);
});

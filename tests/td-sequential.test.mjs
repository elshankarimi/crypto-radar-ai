import test from "node:test";
import assert from "node:assert/strict";
import {calculateTDSequential} from "../src/tdSequential.ts";

function directionalCandles(direction,count=32){
 const rows=[];let previous=100;
 for(let i=0;i<count;i++){
  const close=direction==="buy"?100-i*.8:100+i*.8;
  const open=previous,high=Math.max(open,close)+.35,low=Math.min(open,close)-.35;
  rows.push({time:1700000000000+i*3600000,open,high,low,close,volume:1000+i*10});previous=close;
 }
 return rows;
}

test("TD Sequential confirms perfected TD9 and qualified TD13 on a sustained buy sequence",()=>{
 const marks=calculateTDSequential(directionalCandles("buy"));
 assert.ok(marks.some(mark=>mark.direction==="buy"&&mark.setup===9));
 assert.ok(marks.some(mark=>mark.direction==="buy"&&mark.countdown===13));
});

test("TD Sequential confirms perfected TD9 and qualified TD13 on a sustained sell sequence",()=>{
 const marks=calculateTDSequential(directionalCandles("sell"));
 assert.ok(marks.some(mark=>mark.direction==="sell"&&mark.setup===9));
 assert.ok(marks.some(mark=>mark.direction==="sell"&&mark.countdown===13));
});

test("TD Sequential ignores malformed candles",()=>{
 const rows=directionalCandles("buy");
 rows.splice(8,0,{...rows[7],time:rows[7].time+1,high:0});
 assert.ok(calculateTDSequential(rows).every(mark=>mark.setup===9||mark.countdown===13));
});

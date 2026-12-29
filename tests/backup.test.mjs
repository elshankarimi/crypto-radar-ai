import test from "node:test";
import assert from "node:assert/strict";
import {normalizeBackupPayload} from "../src/backup.ts";

const panels=["chart","watch","backup","alerts"];
const pages=["overview","watch","analysis","market","tools"];
const defaults={
 "cra-watch-v2":[{id:"BTCUSDT",symbol:"BTC",name:"Bitcoin",kind:"cex"}],
 "cra-watch-sort":"manual","cra-overview-sort":"manual","cra-alert-rules":[],
 "cra-panel-order":panels,"cra-panel-pages":{},"cra-signal-journal-v1":[],
 "cra-news-alerts":true,"cra-summary-assets":[],"cra-summary-timeframes":["1h","4h"],
 "cra-selected-token":"BTCUSDT","cra-visual-theme":"aurora","cra-chart-type":"candles",
 "cra-interval":"1h","cra-overlay-count":8
};

test("restores original v1 backup schema and migrates older settings safely",()=>{
 const restored=normalizeBackupPayload({format:"crypto-radar-ai-backup",version:1,data:{
  "cra-watch-v2":[{id:"ETHUSDT",symbol:"ETH",name:"Ethereum",kind:"cex"},{id:"OLDDEX",symbol:"OLD",name:"Old token",kind:"dex"}],
  "cra-watch-sort":"gainers","cra-alert-rules":[{id:"r1",assetId:"ETHUSDT",symbol:"ETH",kind:"price",direction:"above",value:4000}],
  "cra-panel-order":["watch","chart"],"cra-signal-journal-v1":[{id:"s1"}],"cra-news-alerts":"false",
  "cra-custom-color":"teal","cra-cg-key":"must-not-import","cra-device-id-v1":"device_identifier_must_not_export"
 }},defaults,panels,pages);
 assert.equal(restored["cra-watch-v2"].length,2);
 assert.equal(restored["cra-watch-v2"][1].kind,"dex");
 assert.equal(restored["cra-alert-rules"][0].enabled,true);
 assert.deepEqual(restored["cra-panel-order"],["watch","chart","backup","alerts"]);
 assert.equal(restored["cra-news-alerts"],"false");
 assert.equal(restored["cra-custom-color"],"teal");
 assert.equal(restored["cra-cg-key"],undefined);
 assert.equal(restored["cra-device-id-v1"],undefined);
});

test("rejects malformed or unrelated backup files with a clear error",()=>{
 assert.throws(()=>normalizeBackupPayload({format:"other",version:1,data:{}},defaults,panels,pages),/ساختار فایل پشتیبان معتبر نیست/);
 assert.throws(()=>normalizeBackupPayload({format:"crypto-radar-ai-backup",version:1,data:{"cra-watch-v2":{}}},defaults,panels,pages),/واچ‌لیست/);
});

test("preserves valid current-format settings and filters obsolete panel references",()=>{
 const restored=normalizeBackupPayload({format:"crypto-radar-ai-backup",version:3,data:{
  "cra-watch-v2":["BTCUSDT","SUIUSDT"],"cra-panel-order":["watch","removed","watch"],
  "cra-panel-pages":{"watch":"market","backup":"old-page"},"cra-ambient-effects":"snow"
 }},defaults,panels,pages);
 assert.deepEqual(restored["cra-watch-v2"].map(x=>x.symbol),["BTC","SUI"]);
 assert.deepEqual(restored["cra-panel-order"],["watch","chart","backup","alerts"]);
 assert.deepEqual(restored["cra-panel-pages"],{"watch":"market"});
 assert.equal(restored["cra-ambient-effects"],"snow");
});

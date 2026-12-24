import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const network = read("../src/network.ts");
const worker = read("../cloudflare/worker.js");
const app = read("../src/App.tsx");
const css = read("../src/style.css");
const marketData = read("../src/marketData.ts");
const research = read("../src/research.ts");
const market = read("../src/market.ts");
const intelligence = read("../src/intelligence.ts");
const html = read("../index.html");

test("public market data uses Cloudflare proxy first and direct fallback second", () => {
  assert.match(network, /const proxy=async/);
  assert.match(network, /else\{\s*try\{return await proxy\(\);\}catch\(error\)\{proxyError=error;\}\s*try\{return await direct\(\);\}/);
  assert.match(network, /AbortSignal\.timeout\(11000\)/);
  assert.match(network, /api\.blockchaincenter\.net/);
  assert.match(network, /api\.alternative\.me/);
  assert.match(worker, /api\.coinmarketcap\.com/);
  assert.match(worker, /api\.blockchaincenter\.net/);
  assert.match(worker, /api\.alternative\.me/);
  assert.match(html, /https:\/\/api\.alternative\.me/);
  assert.match(html, /https:\/\/api\.coinmarketcap\.com/);
});

test("CoinGecko keyed requests have a safe public no-key proxy fallback", () => {
  assert.match(network, /demoKeyHeader/);
  assert.match(network, /safeTarget\.searchParams\.delete\("x_cg_demo_api_key"\)/);
  assert.match(marketData, /timeout=12000/);
  assert.match(research, /timeout=14000/);
  assert.match(market, /timeout=12000/);
  assert.match(intelligence, /timeout=14000/);
});

test("both tickers measure the full first repeated group and keep three copies for seamless looping", () => {
  assert.match(app, /track=viewport\?\.firstElementChild as HTMLElement\|null,group=track\?\.firstElementChild as HTMLElement\|null/);
  assert.match(app, /const loopWidth=group\.getBoundingClientRect\(\)\.width,maxScroll=viewport\.scrollWidth-viewport\.clientWidth/);
  assert.match(app, /const loopWidth=group\.getBoundingClientRect\(\)\.width\+8,maxScroll=viewport\.scrollWidth-viewport\.clientWidth/);
  assert.match(app, /\[0,1,2,3,4\]\.map\(copy=>/);
  assert.match(css, /\.marketPulseStrip\{direction:ltr!important/);
  assert.match(app, /onPointerCancel=/);
  assert.doesNotMatch(app, /prefers-reduced-motion: reduce/);
});

test("global market metrics use the shared proxy-aware fetcher", () => {
  assert.match(app, /fetchMarket\("https:\/\/api\.coingecko\.com\/api\/v3\/global"/);
  assert.match(app, /fetchMarket\("https:\/\/api\.coinpaprika\.com\/v1\/global"/);
  assert.match(app, /fetchMarket\("https:\/\/api\.alternative\.me\/fng/);
  assert.match(app, /fetchMarket\("https:\/\/api\.blockchaincenter\.net/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SOURCE_PRIORITY, pickByPriority } from "../src/priceSources.ts";

const now = 1_800_000_000_000;
const quote = (source, age = 0, price = 1) => ({ source, price, sourceTime: now - age, receivedAt: now });

test("owner-defined source order wins over freshness", () => {
  const order = ["KCEX", "Binance", "Coinbase", "Bybit", "CoinGecko", "KuCoin", "CoinGlass"];
  for (let i = 1; i < order.length; i++) assert.ok(SOURCE_PRIORITY[order[i - 1]] < SOURCE_PRIORITY[order[i]]);
  assert.equal(pickByPriority([quote("Binance", 0), quote("KCEX", 60_000)], now).source, "KCEX");
});

test("a stale higher-priority quote yields to the next fresh source", () => {
  assert.equal(pickByPriority([quote("KCEX", 180_000), quote("Coinbase", 5_000), quote("Binance", 200_000)], now).source, "Coinbase");
  assert.equal(pickByPriority([quote("KCEX", 180_000), null], now), null);
});

test("Iranian exchanges rank below every international source and Worker order matches the app", () => {
  for (const local of ["Tabdeal", "Nobitex", "Wallex", "Bitpin"]) assert.ok(SOURCE_PRIORITY[local] > SOURCE_PRIORITY.CoinGlass);
  const worker = readFileSync(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
  assert.match(worker, /"KCEX Spot": 0, Binance: 1, Coinbase: 2, Bybit: 3, CoinGecko: 4, KuCoin: 5, CoinGlass: 6/);
  const app = readFileSync(new URL("../src/marketData.ts", import.meta.url), "utf8");
  assert.match(app, /const tiers=\[\[kcex,binance\],\[coinbase\],\[bybit\],\[coingecko\],\[kucoin\],\[gateway\]\];/);
  assert.match(app, /if\(mode!=="vpn"\)tiers\.push\(\[tabdeal,nobitex,wallex,bitpin\]\)/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../src/App.tsx");
const css = read("../src/style.css");
const html = read("../index.html");
const logo = read("../public/icon.svg");
const prep = read("../scripts/prepare-android-native.sh");

test("Altcoin Season API is allowed by the app CSP", () => {
  assert.match(html, /https:\/\/api\.blockchaincenter\.net/);
  assert.match(app, /api\.blockchaincenter\.net\/api\/coin\/altcoinseason/);
});

test("market tickers use normalized continuous loop offsets", () => {
  assert.match(app, /offset=\(\(offset%loopWidth\)\+loopWidth\)%loopWidth/);
  assert.match(app, /onPointerEnter=\{e=>\{if\(e\.pointerType==="mouse"\)/);
  assert.match(app, /onPointerUp=\{e=>\{if\(e\.pointerType!=="mouse"\)/);
  assert.match(app, /marketMetricsViewport" dir="ltr"/);
});

test("unlock token symbols receive deterministic color classes", () => {
  assert.match(app, /function unlockTokenTone\(symbol:string\)/);
  assert.match(app, /unlockTokenName "\+unlockTokenTone\(e\.symbol\)/);
  for (const tone of ["emerald", "cyan", "violet", "amber", "rose", "blue"]) {
    assert.match(css, new RegExp("token-tone-" + tone));
  }
});

test("animated crypto logo is used in app and Android receives adaptive icons", () => {
  assert.match(logo, /animateTransform/);\n  assert.match(logo, /M163 324V265/);
  assert.match(logo, /animate attributeName="stroke-dashoffset"/);
  assert.match(app, /brandMark"><img src="\/icon\.svg"/);
  assert.match(prep, /mipmap-anydpi-v26\/ic_launcher\.xml/);
  assert.match(prep, /ic_launcher_foreground\.xml/);
});

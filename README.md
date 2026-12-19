# Crypto Radar AI

Persian RTL cryptocurrency market monitor built with React, TypeScript, Vite 8 and Capacitor 9.

## Features in this release
- Binance public market WebSocket for live watchlist prices.
- Binance public REST candles with 15m, 1h, 4h and 1d intervals.
- Local watchlist persistence in browser storage.
- RSI(14), EMA20/EMA50, MACD and ATR calculations.
- Transparent rule-based directional bias and ATR reference levels.
- Browser notification permission flow and locally recorded alerts.
- PWA shell caching and an Android APK build workflow using Capacitor 9.

## Important boundaries
This app is an analytical tool, not an AI model and not an execution/trading bot. It does not connect to wallets, request exchange credentials, place orders, or guarantee tops, bottoms or reversals. The displayed bias is a transparent technical heuristic, not a validated trading signal. Browser notifications require permission and do not provide reliable background 24/7 monitoring on every device. Always verify signals independently.

## Development
```bash
npm ci
npm run dev
npm run build
```

## Android APK
GitHub Actions -> Build Android APK -> Run workflow. The generated debug APK is available as a workflow artifact. A production release requires signing with a private keystore stored as GitHub Actions secrets; never commit signing keys.

## Data and privacy
Only public Binance market endpoints are used. No private API keys, wallet secrets or trading permissions are requested. Watchlist data is stored locally in the browser.

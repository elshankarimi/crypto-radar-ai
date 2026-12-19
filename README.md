# Crypto Radar AI

A Persian RTL crypto market monitoring dashboard.

## Current scope (v0.1.0)
- Live ticker stream from Binance public WebSocket.
- Watchlist for BTC, ETH, SOL, SUI, BNB and XRP.
- 24-hour price change, high, low and quote volume.
- Responsive Persian RTL dashboard.

## Important
This is an initial web application scaffold, not a finished AI trading-analysis product and not a native Android APK. It does not generate buy/sell signals or financial predictions. More advanced indicators, multi-timeframe analysis, persistent 24/7 monitoring, push notifications, backend services and mobile packaging require separate implementation and testing.

## Run locally
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
```

Market data is obtained from Binance public market streams. No API key, wallet connection, trading permission or private key is requested.
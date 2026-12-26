/**
 * Single source of truth for which price feed wins.
 * Order (owner's choice): KCEX, Binance, Coinbase, Bybit, CoinGecko, KuCoin, CoinGlass.
 * Iranian exchanges come last and are queried only while no VPN is active.
 */
export const SOURCE_PRIORITY: Record<string, number> = {
  KCEX: 0, "KCEX Spot": 0, Binance: 1, Coinbase: 2, Bybit: 3, CoinGecko: 4, KuCoin: 5, CoinGlass: 6,
  CoinMarketCap: 7, "Gate.io": 8, OKX: 9, Bitget: 10, CoinPaprika: 11, DexScreener: 12, GeckoTerminal: 13,
  Tabdeal: 20, Nobitex: 21, Wallex: 22, Bitpin: 23, Bit24: 24,
};

export const MAX_QUOTE_AGE_MS = 120_000;

export type PriorityQuote = { source: string; sourceTime: number | null; receivedAt: number };

export function isFreshQuote(quote: PriorityQuote, now = Date.now()): boolean {
  const stamp = typeof quote.sourceTime === "number" && quote.sourceTime > 0 ? quote.sourceTime : quote.receivedAt;
  return Number.isFinite(stamp) && now - stamp >= -5_000 && now - stamp < MAX_QUOTE_AGE_MS;
}

/** Highest-priority fresh quote, or null when every candidate is missing or stale. */
export function pickByPriority<T extends PriorityQuote>(rows: ReadonlyArray<T | null | undefined>, now = Date.now()): T | null {
  const rank = (row: T) => SOURCE_PRIORITY[row.source] ?? 99;
  const fresh = rows.filter((row): row is T => !!row && isFreshQuote(row, now));
  fresh.sort((a, b) => rank(a) - rank(b) || (b.sourceTime || b.receivedAt) - (a.sourceTime || a.receivedAt));
  return fresh[0] ?? null;
}

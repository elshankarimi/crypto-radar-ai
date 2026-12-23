export type QuoteFreshnessInput = {
  sourceTime: number | null;
  receivedAt: number;
};

/** Prefer the upstream timestamp when present; otherwise use local receive time. */
export function quoteFreshnessTimestamp(quote: QuoteFreshnessInput): number {
  const sourceTime = quote.sourceTime;
  return typeof sourceTime === "number" && Number.isFinite(sourceTime) && sourceTime > 0
    ? sourceTime
    : quote.receivedAt;
}

/** Sort freshest quotes first, regardless of whether a provider exposes sourceTime. */
export function compareQuoteFreshness(
  a: QuoteFreshnessInput,
  b: QuoteFreshnessInput,
): number {
  return quoteFreshnessTimestamp(b) - quoteFreshnessTimestamp(a);
}

import type { IndicatorSnapshot } from "./analysis";
import type { FlowSnapshot } from "./intelligence";
import type { AggregatedQuote, MarketIndicatorsBundle } from "./marketData";
import type { FusedVerdict } from "./verdict";

export type BridgeAssetIdentity =
  | { kind: "cex"; symbol: string; name?: string; canonicalId: string; exchange: string; pair: string }
  | { kind: "dex"; symbol: string; name?: string; canonicalId: string; chain: string; address: string; poolAddress?: string | null };

export type BridgeUnlockEvent = {
  assetCanonicalId: string;
  eventAt: number;
  amount: number;
  unit: string;
  source: string;
  sourceTime: number;
  circulatingSupplyPct?: number | null;
};

export type CryptoRadarExportInput = {
  asset: BridgeAssetIdentity;
  quote: AggregatedQuote;
  timeframe: string;
  indicator?: IndicatorSnapshot | null;
  lastClosedCandleAt?: number | null;
  flow?: FlowSnapshot | null;
  institutional?: MarketIndicatorsBundle | null;
  verdict?: FusedVerdict | null;
  /** Timestamp of the oldest/limiting evidence included in the fused verdict. Never use export time here. */
  verdictUpdatedAt?: number | null;
  unlockEvents?: BridgeUnlockEvent[];
  now?: number;
  appVersion?: string;
  snapshotId?: string;
};

const optionalNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function mapInstitutional(bundle: MarketIndicatorsBundle | null | undefined) {
  if (!bundle) return { fetchedAt: null, indicators: {} };
  const keys = [
    "etfFlow", "longTermHolders", "whales", "spotDemand", "smartAccumulation",
    "orderBookImbalance", "fundingRate", "openInterest", "longShortRatio",
    "derivativesPositioning"
  ] as const;
  const indicators: Record<string, unknown> = {};
  for (const key of keys) {
    const item = bundle[key];
    indicators[key] = {
      score: optionalNumber(item.score),
      signal: item.signal,
      value: item.value,
      detail: item.detail,
      source: item.source,
      updatedAt: item.updatedAt
    };
  }
  return { fetchedAt: bundle.fetchedAt, indicators };
}

/**
 * Converts existing typed Crypto Radar evidence into the versioned bridge envelope.
 * This is a pure mapper: it performs no network access, storage, analytics or UI reads.
 * Consumers must still validate the result and independently validate executable quotes.
 */
export function buildCryptoRadarIntelligenceExport(input: CryptoRadarExportInput) {
  const now = input.now ?? Date.now();
  const quote = input.quote;
  const indicator = input.indicator;
  const flow = input.flow;
  const verdict = input.verdict;

  return {
    schema: "org.crypto-radar-ai.intelligence" as const,
    schemaVersion: 1 as const,
    producer: {
      app: "Crypto Radar AI",
      repository: "elshankarimi/crypto-radar-ai",
      appVersion: input.appVersion ?? "3.24.74",
      exportAdapterVersion: 1
    },
    snapshotId: input.snapshotId ?? `cra-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: now,
    asset: { ...input.asset },
    market: {
      quote: {
        price: quote.price,
        change24hPct: optionalNumber(quote.change),
        source: quote.source,
        sourceTime: quote.sourceTime,
        receivedAt: quote.receivedAt,
        quality: quote.quality,
        market: input.asset.kind === "cex" ? "CEX" : "DEX"
      },
      timeframe: input.timeframe,
      lastClosedCandleAt: input.lastClosedCandleAt ?? null
    },
    technical: indicator ? {
      rsi14: optionalNumber(indicator.rsi),
      ema20: optionalNumber(indicator.ema20),
      ema50: optionalNumber(indicator.ema50),
      macd: optionalNumber(indicator.macd),
      macdSignal: optionalNumber(indicator.signal),
      macdHistogram: optionalNumber(indicator.histogram),
      atr: optionalNumber(indicator.atr),
      mfi14: optionalNumber(indicator.mfi),
      stochRsi: optionalNumber(indicator.stochRsi),
      ensembleScore: optionalNumber(indicator.ensembleScore),
      bias: indicator.bias,
      confidence: optionalNumber(indicator.confidence),
      agreement: optionalNumber(indicator.agreement),
      leadingScore: optionalNumber(indicator.leadingScore),
      leadingBias: indicator.leadingBias,
      leadingConfidence: optionalNumber(indicator.leadingConfidence),
      strategies: indicator.strategies.map(vote => ({
        name: vote.name, score: vote.score, weight: vote.weight, rationale: vote.rationale
      })),
      lastClosedCandleAt: input.lastClosedCandleAt ?? null
    } : null,
    flow: flow ? {
      coverage: flow.coverage,
      windowHours: flow.windowHours,
      buyUsd: flow.buyUsd,
      sellUsd: flow.sellUsd,
      netUsd: flow.netUsd,
      buyRatio: flow.buyRatio,
      largeBuyUsd: flow.largeBuyUsd,
      largeSellUsd: flow.largeSellUsd,
      largeTradeCount: flow.largeTradeCount,
      largeBuyCount: flow.whaleBuyCount ?? null,
      largeSellCount: flow.whaleSellCount ?? null,
      tradeCount: flow.tradeCount,
      marketKind: flow.marketKind ?? quote.market,
      source: flow.source ?? null,
      sources: flow.sources ?? [],
      sourceCount: flow.sourceCount ?? (flow.sources?.length ?? 0),
      updatedAt: flow.updatedAt,
      sampleNote: flow.sampleNote
    } : { coverage: "unavailable", updatedAt: null },
    institutional: mapInstitutional(input.institutional),
    verdict: {
      bias: verdict?.bias ?? "neutral",
      score: verdict ? optionalNumber(verdict.score) : null,
      confidence: verdict ? optionalNumber(verdict.confidence) : null,
      agreement: verdict ? optionalNumber(verdict.agreement) : null,
      status: verdict?.status ?? "insufficient",
      evidenceCount: verdict?.evidenceCount ?? 0,
      groupCount: verdict?.groupCount ?? 0,
      updatedAt: input.verdictUpdatedAt ?? null,
      reason: verdict?.reason ?? "No fused verdict supplied"
    },
    context: {
      unlockEvents: (input.unlockEvents ?? []).filter(event =>
        event.assetCanonicalId === input.asset.canonicalId &&
        Number.isSafeInteger(event.eventAt) && event.eventAt > 0 &&
        Number.isSafeInteger(event.sourceTime) && event.sourceTime > 0 &&
        Number.isFinite(event.amount) && event.amount >= 0 &&
        typeof event.source === "string" && event.source.trim().length > 0
      ),
      notes: []
    },
    provenance: {
      sourceTimestamps: [
        { source: quote.source, observedAt: quote.sourceTime ?? quote.receivedAt },
        ...(flow ? [{ source: flow.source ?? "trade-flow", observedAt: flow.updatedAt }] : []),
        ...(input.institutional ? [{ source: "institutional-bundle", observedAt: input.institutional.fetchedAt }] : [])
      ],
      missingFields: [
        ...(!indicator ? ["technical"] : []),
        ...(!flow ? ["flow"] : []),
        ...(!input.institutional ? ["institutional"] : []),
        ...(!verdict ? ["verdict"] : []),
        ...(input.verdictUpdatedAt == null ? ["verdictUpdatedAt"] : [])
      ],
      warnings: quote.quality === "receive-time" ? ["quote_uses_receive_time_not_exchange_time"] : []
    }
  };
}

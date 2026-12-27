export const PERIODS = ["1m", "3m", "6m", "1y", "3y", "5y", "10y"] as const;
export type Period = (typeof PERIODS)[number];
export type SortKey = Period | "cashYield" | "dailyChange" | "pullbackScore";
export type Mode = "price" | "total";
export type Country = "CN" | "US" | "AU";
export type PullbackZone = "exceeded" | "approaching" | "pullback" | "near-peak";
export interface PullbackEpisode {
  peakDate: string;
  troughDate: string;
  confirmDate: string;
  depth: number;
  days: number;
}
export interface PullbackMonitor {
  score: number;
  zone: PullbackZone;
  currentDepth: number;
  currentDays: number;
  peakDate: string;
  peakPrice: number;
  targetPrice: number;
  depthThreshold: number;
  daysThreshold: number;
  medianDepth: number;
  medianDays: number;
  maxDepth: number;
  maxDays: number;
  depthRatio: number;
  timeRatio: number;
  combinedRatio: number;
  sampleCount: number;
  rule: {
    minDrop: number;
    reboundConfirm: number;
    quantile: number;
  };
  recentEpisodes: PullbackEpisode[];
}
export interface Instrument {
  id: string;
  symbol: string;
  name: string;
  country: Country;
  kind: "etf" | "index";
  benchmark: string;
  currency: "CNY" | "USD" | "AUD";
  sourceUrl: string;
  historyUrl: string;
  firstDate: string;
  lastDate: string;
  expectedLastDate?: string;
  freshUntil?: string;
  calendar?: string;
  count: number;
  status: "fresh" | "stale" | "unavailable";
  close: number | null;
  dailyChange: number | null;
  cashYield: number | null;
  dividendStatus: "available" | "unavailable" | "no-distributions";
  frankingRate: number | null;
  returns: Record<Mode, Record<Period, number | null>>;
  pullbackMonitor?: PullbackMonitor | null;
  error?: string;
}
export interface Market {
  offlineCached?: boolean;
  schemaVersion: 1;
  generatedAt: string;
  instruments: Instrument[];
  industry?: Instrument[];
  failures: { id: string; error: string }[];
  methodology: string[];
}
export interface Bar {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  adjustedClose: number | null;
  volume: number | null;
  rawClose?: number | null;
  rawOpen?: number | null;
  rawHigh?: number | null;
  rawLow?: number | null;
}
export interface History {
  priceComparisonUnavailable?: boolean;
  splitError?: string;
  id: string;
  sourceUrl: string;
  retrievedAt: string;
  adjustment: "provider-adjusted-close" | "none" | "split-normalized-price";
  bars: Bar[];
  dividends: { date: string; amount: number; sourceUrl?: string }[] | null;
  splits: { date: string; ratio: number }[];
  coverage: {
    firstDate: string;
    lastDate: string;
    count: number;
    complete: boolean;
    reason?: string;
  };
}
export interface Filters {
  search: string;
  country: "all" | Country;
  kind: "all" | "etf" | "index";
  yieldKnown: boolean;
  yieldMin: string;
  yieldMax: string;
}

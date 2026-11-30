import type { Coin, Trend } from '@/types';

/** Compact number formatting: 1.2K, 3.4M, 5.6B. */
export function formatCompact(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(2);
}

/** Price with adaptive decimals based on magnitude. */
export function formatPrice(p: number): string {
  if (p >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(2);
  if (p >= 0.01) return p.toFixed(4);
  if (p >= 0.0001) return p.toFixed(6);
  return p.toFixed(8);
}

export function formatPct(pct: number, withSign = true): string {
  const sign = withSign && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function trendOf(changePct: number): Trend {
  return changePct >= 0 ? 'up' : 'down';
}

export function classifyTrend(prev: number, next: number): Trend {
  return next >= prev ? 'up' : 'down';
}

/** Mini list (used for "Hot" tab): prioritize a blend of volume + |change|. */
export function hotScore(c: Coin): number {
  return c.volume24h * (1 + Math.abs(c.changePct24h) / 50);
}

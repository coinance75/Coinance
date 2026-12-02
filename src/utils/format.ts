import type { Coin, Trend } from '@/types';

/** Compact number formatting: 1.2K, 3.4M, 5.6B. */
export function formatCompact(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(2);
}

const FOUR_DEC_FX_SYMBOLS = new Set(['EURUSD', 'GBPUSD', 'AUDUSD']);
const THREE_DEC_SYMBOLS = new Set(['USDJPY', 'XAGUSD', 'XAG-USDT-SWAP']);
const TWO_DEC_SYMBOLS = new Set(['USDINR', 'XAUUSD', 'XAU-USDT-SWAP', 'WTIUSD', 'WTI-USDT-SWAP', 'BRENTUSD']);

/** Price with asset-aware and magnitude-adaptive precision. */
export function formatPrice(p: number, quoteOrSymbol?: string): string {
  if (!Number.isFinite(p) || p === 0) return '0.00';
  const abs = Math.abs(p);
  const tag = quoteOrSymbol?.toUpperCase() ?? '';

  if (tag) {
    if (FOUR_DEC_FX_SYMBOLS.has(tag) || (tag === 'USD' && abs >= 0.5 && abs < 10)) {
      return p.toFixed(4);
    }
    if (THREE_DEC_SYMBOLS.has(tag) || tag === 'JPY' || tag === 'XAG') {
      return p.toFixed(3);
    }
    if (TWO_DEC_SYMBOLS.has(tag) || tag === 'INR') {
      return abs >= 1000
        ? p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : p.toFixed(2);
    }
  }

  if (abs >= 1000) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 10) return p.toFixed(2);
  if (abs >= 2) return p.toFixed(3);
  if (abs >= 0.01) return p.toFixed(4);
  if (abs >= 0.0001) return p.toFixed(6);
  return p.toFixed(8);
}

/** Currency symbol prefix for a quote asset. */
export function quotePrefix(quote?: string): string {
  switch (quote?.toUpperCase()) {
    case 'INR':
      return '₹';
    case 'JPY':
      return '¥';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'USD':
    case 'USDT':
    case 'USDC':
    default:
      return '$';
  }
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

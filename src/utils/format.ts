import type { Coin, Trend } from '@/types';

/** Compact number formatting: 1.2K, 3.4M, 5.6B. */
export function formatCompact(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(2);
}

const FOUR_DEC_FX_SYMBOLS = new Set([
  'EURUSD',
  'GBPUSD',
  'AUDUSD',
  'USDCHF',
  'USDCAD',
  'NZDUSD',
  'EURGBP',
]);
const THREE_DEC_SYMBOLS = new Set([
  'USDJPY',
  'EURJPY',
  'GBPJPY',
  'XAGUSD',
  'XAG-USDT-SWAP',
  'NATGASUSD',
  'NATGAS-USDT-SWAP',
  'COPPERUSD',
  'COPPER-USDT-SWAP',
]);
const TWO_DEC_SYMBOLS = new Set([
  'USDINR',
  'XAUUSD',
  'XAU-USDT-SWAP',
  'XPTUSD',
  'XPT-USDT-SWAP',
  'WTIUSD',
  'WTI-USDT-SWAP',
  'BRENTUSD',
  'BRENT-USDT-SWAP',
]);

/** Price with asset-aware and magnitude-adaptive precision. */
export function formatPrice(p: number, quoteOrSymbol?: string): string {
  if (!Number.isFinite(p) || p === 0) return '0.00';
  const abs = Math.abs(p);
  const tag = quoteOrSymbol?.toUpperCase() ?? '';

  if (tag) {
    if (FOUR_DEC_FX_SYMBOLS.has(tag) || (tag === 'USD' && abs >= 0.5 && abs < 10)) {
      return p.toFixed(4);
    }
    if (THREE_DEC_SYMBOLS.has(tag) || tag === 'JPY' || tag === 'XAG' || tag === 'NATGAS' || tag === 'COPPER') {
      return p.toFixed(3);
    }
    if (TWO_DEC_SYMBOLS.has(tag) || tag === 'INR' || tag === 'XPT') {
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
    case 'CHF':
      return 'CHF ';
    case 'CAD':
      return 'C$';
    case 'AUD':
      return 'A$';
    case 'NZD':
      return 'NZ$';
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

function stepDecimals(step: number): number {
  const s = step.toString().toLowerCase();
  if (s.includes('e-')) {
    const [coeff, exp] = s.split('e-');
    const frac = coeff.includes('.') ? coeff.split('.')[1].length : 0;
    return Math.min(Number(exp) + frac, 10);
  }
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : Math.min(s.length - dot - 1, 10);
}

function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(step) || step <= 0) return value;
  const stepped = Math.round(value / step) * step;
  return Number(stepped.toFixed(stepDecimals(step)));
}

/** Snap a price to the instrument's tickSize without floating-point drift. */
export function roundToTick(value: number, tickSize: number): number {
  return roundToStep(value, tickSize);
}

/** Snap a quantity to the instrument's lotSize without floating-point drift. */
export function roundToLot(value: number, lotSize: number): number {
  return roundToStep(value, lotSize);
}

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

/** Returns "HH:MM:SS" until the next 8h UTC funding boundary (00:00 / 08:00 / 16:00 UTC). */
export function formatFundingCountdown(nowMs = Date.now()): string {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nextBoundaryMs = (Math.floor(safeNow / EIGHT_HOURS_MS) + 1) * EIGHT_HOURS_MS;
  const totalSec = Math.max(0, Math.floor((nextBoundaryMs - safeNow) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Deterministic synthetic index price near markPrice for Mark vs Index spread display. */
export function computeIndexPrice(symbol: string, markPrice: number): number {
  if (!Number.isFinite(markPrice) || markPrice <= 0) return 0;
  const upper = symbol.toUpperCase();
  let hash = 0;
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 33 + upper.charCodeAt(i)) >>> 0;
  }
  // Map hash to [-4.5 bps, +4.5 bps], avoiding exact zero so Mark vs Index spread is informative.
  const unit = (hash % 17) - 8; // -8..+8
  const signed = unit === 0 ? 1 : unit;
  const basis = signed * 0.000045;
  return markPrice * (1 + basis);
}

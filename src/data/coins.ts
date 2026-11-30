import type { Coin } from '@/types';

/**
 * Seed list of tradable markets. Prices are realistic late-2025 ballpark values
 * and are only used as a starting point — the live price feed (Binance WS or the
 * simulated tick generator) updates them continuously in the UI.
 */
const SEED: Array<{
  symbol: string;
  name: string;
  quote?: string;
  category: Coin['category'];
  price: number;
  changePct24h: number;
  volume24h: number;
  sparkSeed: number;
}> = [
  { symbol: 'BTCUSDT', name: 'Bitcoin', category: 'Spot', price: 96420.34, changePct24h: 1.42, volume24h: 28_400_000_000, sparkSeed: 3 },
  { symbol: 'ETHUSDT', name: 'Ethereum', category: 'Spot', price: 3380.18, changePct24h: 2.18, volume24h: 14_200_000_000, sparkSeed: 7 },
  { symbol: 'SOLUSDT', name: 'Solana', category: 'Spot', price: 214.62, changePct24h: 4.86, volume24h: 5_300_000_000, sparkSeed: 11 },
  { symbol: 'BNBUSDT', name: 'BNB', category: 'Spot', price: 692.41, changePct24h: 0.73, volume24h: 1_900_000_000, sparkSeed: 13 },
  { symbol: 'XRPUSDT', name: 'XRP', category: 'Spot', price: 1.342, changePct24h: -1.12, volume24h: 3_100_000_000, sparkSeed: 17 },
  { symbol: 'ADAUSDT', name: 'Cardano', category: 'Spot', price: 0.612, changePct24h: -2.41, volume24h: 620_000_000, sparkSeed: 19 },
  { symbol: 'DOGEUSDT', name: 'Dogecoin', category: 'Meme', price: 0.3821, changePct24h: 6.92, volume24h: 1_700_000_000, sparkSeed: 23 },
  { symbol: 'PEPEUSDT', name: 'Pepe', category: 'Meme', price: 0.00002184, changePct24h: 12.34, volume24h: 980_000_000, sparkSeed: 29 },
  { symbol: 'SHIBUSDT', name: 'Shiba Inu', category: 'Meme', price: 0.00002841, changePct24h: 3.71, volume24h: 540_000_000, sparkSeed: 31 },
  { symbol: 'WIFUSDT', name: 'dogwifhat', category: 'Meme', price: 2.84, changePct24h: -4.12, volume24h: 320_000_000, sparkSeed: 37 },
  { symbol: 'FETUSDT', name: 'Artificial Superintelligence', category: 'AI', price: 1.46, changePct24h: 8.21, volume24h: 410_000_000, sparkSeed: 41 },
  { symbol: 'RENDERUSDT', name: 'Render', category: 'AI', price: 8.72, changePct24h: 5.43, volume24h: 280_000_000, sparkSeed: 43 },
  { symbol: 'TAOUSDT', name: 'Bittensor', category: 'AI', price: 412.5, changePct24h: 7.12, volume24h: 190_000_000, sparkSeed: 47 },
  { symbol: 'GRTUSDT', name: 'The Graph', category: 'AI', price: 0.248, changePct24h: -1.84, volume24h: 120_000_000, sparkSeed: 53 },
  { symbol: 'AVAXUSDT', name: 'Avalanche', category: 'Spot', price: 41.32, changePct24h: 2.64, volume24h: 480_000_000, sparkSeed: 59 },
  { symbol: 'LINKUSDT', name: 'Chainlink', category: 'Spot', price: 24.18, changePct24h: 1.97, volume24h: 510_000_000, sparkSeed: 61 },
  { symbol: 'DOTUSDT', name: 'Polkadot', category: 'Spot', price: 8.94, changePct24h: -0.62, volume24h: 240_000_000, sparkSeed: 67 },
  { symbol: 'MATICUSDT', name: 'Polygon', category: 'Spot', price: 0.521, changePct24h: 0.41, volume24h: 180_000_000, sparkSeed: 71 },
  { symbol: 'LTCUSDT', name: 'Litecoin', category: 'Spot', price: 104.32, changePct24h: -0.88, volume24h: 320_000_000, sparkSeed: 73 },
  { symbol: 'NEARUSDT', name: 'NEAR Protocol', category: 'AI', price: 6.18, changePct24h: 3.42, volume24h: 210_000_000, sparkSeed: 79 },
  { symbol: 'ARBUSDT', name: 'Arbitrum', category: 'Spot', price: 1.84, changePct24h: -3.21, volume24h: 160_000_000, sparkSeed: 83 },
  { symbol: 'OPUSDT', name: 'Optimism', category: 'Spot', price: 2.41, changePct24h: -1.94, volume24h: 140_000_000, sparkSeed: 89 },
  { symbol: 'APTUSDT', name: 'Aptos', category: 'Spot', price: 11.82, changePct24h: 4.12, volume24h: 130_000_000, sparkSeed: 97 },
  { symbol: 'INJUSDT', name: 'Injective', category: 'AI', price: 28.64, changePct24h: 9.81, volume24h: 95_000_000, sparkSeed: 101 },
  { symbol: 'TRXUSDT', name: 'TRON', category: 'Spot', price: 0.2341, changePct24h: 0.21, volume24h: 360_000_000, sparkSeed: 103 },
  { symbol: 'WBTCUSDT', name: 'Wrapped BTC', category: 'Spot', price: 96_180.21, changePct24h: 1.39, volume24h: 42_000_000, sparkSeed: 107 },
  { symbol: 'XAUUSD', name: 'Gold / US Dollar', quote: 'USD', category: 'Futures', price: 2654.80, changePct24h: 0.84, volume24h: 4_850_000_000, sparkSeed: 113 },
];

export const COINS: Coin[] = SEED.map((s) => {
  const quote = s.quote ?? 'USDT';
  const base = s.symbol.endsWith(quote) ? s.symbol.slice(0, -quote.length) : s.symbol;
  const change24h = (s.price * s.changePct24h) / 100;
  const high24h = s.price * (1 + Math.abs(s.changePct24h) / 100 + 0.004);
  const low24h = s.price * (1 - Math.abs(s.changePct24h) / 100 - 0.004);
  return {
    symbol: s.symbol,
    base,
    quote,
    name: s.name,
    category: s.category,
    price: s.price,
    change24h,
    changePct24h: s.changePct24h,
    high24h,
    low24h,
    volume24h: s.volume24h,
    sparkSeed: s.sparkSeed,
  };
});

export const COIN_BY_SYMBOL: Record<string, Coin> = Object.fromEntries(
  COINS.map((c) => [c.symbol, c]),
);

/** Perpetual futures contracts supported on the Futures terminal. */
export const FUTURES_SYMBOLS = new Set<string>([
  'XAUUSD',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'LTCUSDT',
  'NEARUSDT',
  'ARBUSDT',
  'OPUSDT',
  'APTUSDT',
  'INJUSDT',
]);

export const FUTURES_COINS: Coin[] = COINS.filter(
  (c) => c.category === 'Futures' || FUTURES_SYMBOLS.has(c.symbol),
);

export const SPOT_COINS: Coin[] = COINS.filter((c) => c.category !== 'Futures');

/** Map app-specific symbols (like XAUUSD) to Binance Spot proxies for live WS/REST feeds. */
const BINANCE_SYMBOL_ALIASES: Record<string, string> = {
  XAUUSD: 'PAXGUSDT',
};

export function toBinanceSymbol(symbol: string): string {
  return BINANCE_SYMBOL_ALIASES[symbol.toUpperCase()] ?? symbol.toUpperCase();
}

export const TICKER_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];

/** Deterministic pseudo-random in [0,1) from an integer seed. */
export function seededRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

/** Build a deterministic 24-point sparkline ending at the current price. */
export function buildSparkline(seed: number, endPrice: number, points = 24): number[] {
  const out: number[] = [];
  let p = endPrice * (1 - (seededRand(seed) - 0.5) * 0.08);
  for (let i = 0; i < points; i++) {
    const drift = (seededRand(seed + i * 3) - 0.5) * 0.04;
    p = Math.max(p * (1 + drift), endPrice * 0.5);
    out.push(p);
  }
  // Force the last point to the real current price for continuity.
  out[points - 1] = endPrice;
  return out;
}

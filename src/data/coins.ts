import type { AssetClass, Coin, MarketCategory } from '@/types';

interface SeedEntry {
  symbol: string;
  base?: string;
  name: string;
  quote?: string;
  category: MarketCategory;
  price: number;
  changePct24h: number;
  volume24h: number;
  sparkSeed: number;
  tickSize?: number;
  lotSize?: number;
  minNotional?: number;
  maxLeverage?: number;
  makerFee?: number;
  takerFee?: number;
  isNewListing?: boolean;
  fundingRate?: number;
}

const CATEGORY_SPEC_DEFAULTS: Record<
  MarketCategory,
  {
    assetClass: AssetClass;
    tradingHours: string;
    minNotional: number;
    maxLeverage: number;
    makerFee: number;
    takerFee: number;
  }
> = {
  'Crypto Major': {
    assetClass: 'crypto',
    tradingHours: '24/7',
    minNotional: 10,
    maxLeverage: 100,
    makerFee: 0.0008,
    takerFee: 0.001,
  },
  'Crypto Minor': {
    assetClass: 'crypto',
    tradingHours: '24/7',
    minNotional: 10,
    maxLeverage: 50,
    makerFee: 0.0008,
    takerFee: 0.001,
  },
  'Metals & Commodities': {
    assetClass: 'commodity',
    tradingHours: '23/5 CME Globex UTC',
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0003,
    takerFee: 0.0005,
  },
  Forex: {
    assetClass: 'forex',
    tradingHours: '24/5 Sun 22:00-Fri 22:00 UTC',
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0001,
    takerFee: 0.0002,
  },
  Futures: {
    assetClass: 'futures',
    tradingHours: '24/7',
    minNotional: 10,
    maxLeverage: 30,
    makerFee: 0.0003,
    takerFee: 0.0005,
  },
};

function defaultTickSize(price: number, category: MarketCategory, quote: string): number {
  if (category === 'Forex') {
    return quote === 'JPY' || quote === 'INR' ? 0.01 : 0.0001;
  }
  if (price >= 10) return 0.01;
  if (price >= 2) return 0.001;
  if (price >= 0.01) return 0.0001;
  return 0.00000001;
}

function defaultLotSize(price: number, category: MarketCategory, quote: string): number {
  if (category === 'Forex') {
    return quote === 'INR' ? 100 : 1000;
  }
  if (price >= 10000) return 0.0001;
  if (price >= 1000) return 0.001;
  if (price >= 100) return 0.01;
  if (price >= 10) return 0.1;
  if (price >= 0.01) return 1;
  return 10000;
}

/**
 * Seed list of tradable markets. Prices are realistic late-2025 ballpark values
 * and are only used as a starting point — the live price feed (Binance WS or the
 * simulated tick generator) updates them continuously in the UI.
 */
const SEED: SeedEntry[] = [
  // ─── Crypto Major ───
  { symbol: 'BTCUSDT', name: 'Bitcoin', category: 'Crypto Major', price: 96420.34, changePct24h: 1.42, volume24h: 28_400_000_000, sparkSeed: 3, maxLeverage: 125, fundingRate: 0.0001 },
  { symbol: 'ETHUSDT', name: 'Ethereum', category: 'Crypto Major', price: 3380.18, changePct24h: 2.18, volume24h: 14_200_000_000, sparkSeed: 7, maxLeverage: 125, fundingRate: 0.0001 },
  { symbol: 'SOLUSDT', name: 'Solana', category: 'Crypto Major', price: 214.62, changePct24h: 4.86, volume24h: 5_300_000_000, sparkSeed: 11, maxLeverage: 100, fundingRate: 0.00012 },
  { symbol: 'BNBUSDT', name: 'BNB', category: 'Crypto Major', price: 692.41, changePct24h: 0.73, volume24h: 1_900_000_000, sparkSeed: 13, maxLeverage: 100, fundingRate: 0.00008 },
  { symbol: 'XRPUSDT', name: 'XRP', category: 'Crypto Major', price: 1.342, changePct24h: -1.12, volume24h: 3_100_000_000, sparkSeed: 17, maxLeverage: 100, fundingRate: 0.0001 },

  // ─── Crypto Minor ───
  { symbol: 'PEPEUSDT', name: 'Pepe', category: 'Crypto Minor', price: 0.00002184, changePct24h: 12.34, volume24h: 980_000_000, sparkSeed: 29, maxLeverage: 50, isNewListing: true, fundingRate: 0.00014 },
  { symbol: 'SUIUSDT', name: 'Sui', category: 'Crypto Minor', price: 3.42, changePct24h: 5.64, volume24h: 1_120_000_000, sparkSeed: 33, maxLeverage: 75, isNewListing: true, fundingRate: 0.00012 },
  { symbol: 'LINKUSDT', name: 'Chainlink', category: 'Crypto Minor', price: 24.18, changePct24h: 1.97, volume24h: 510_000_000, sparkSeed: 61, maxLeverage: 75, fundingRate: 0.0001 },
  { symbol: 'AVAXUSDT', name: 'Avalanche', category: 'Crypto Minor', price: 41.32, changePct24h: 2.64, volume24h: 480_000_000, sparkSeed: 59, maxLeverage: 75, fundingRate: 0.0001 },
  { symbol: 'DOGEUSDT', name: 'Dogecoin', category: 'Crypto Minor', price: 0.3821, changePct24h: 6.92, volume24h: 1_700_000_000, sparkSeed: 23, maxLeverage: 75, lotSize: 10, fundingRate: 0.00011 },
  { symbol: 'TAOUSDT', name: 'Bittensor', category: 'Crypto Minor', price: 412.5, changePct24h: 7.12, volume24h: 190_000_000, sparkSeed: 47, maxLeverage: 50, isNewListing: true, fundingRate: 0.00013 },
  { symbol: 'ADAUSDT', name: 'Cardano', category: 'Crypto Minor', price: 0.612, changePct24h: -2.41, volume24h: 620_000_000, sparkSeed: 19, maxLeverage: 75, fundingRate: 0.00009 },
  { symbol: 'SHIBUSDT', name: 'Shiba Inu', category: 'Crypto Minor', price: 0.00002841, changePct24h: 3.71, volume24h: 540_000_000, sparkSeed: 31, maxLeverage: 50 },
  { symbol: 'WIFUSDT', name: 'dogwifhat', category: 'Crypto Minor', price: 2.84, changePct24h: -4.12, volume24h: 320_000_000, sparkSeed: 37, maxLeverage: 50, isNewListing: true, fundingRate: 0.00012 },
  { symbol: 'FETUSDT', name: 'Artificial Superintelligence', category: 'Crypto Minor', price: 1.46, changePct24h: 8.21, volume24h: 410_000_000, sparkSeed: 41, maxLeverage: 50, fundingRate: 0.0001 },
  { symbol: 'RENDERUSDT', name: 'Render', category: 'Crypto Minor', price: 8.72, changePct24h: 5.43, volume24h: 280_000_000, sparkSeed: 43, maxLeverage: 50, fundingRate: 0.0001 },
  { symbol: 'DOTUSDT', name: 'Polkadot', category: 'Crypto Minor', price: 8.94, changePct24h: -0.62, volume24h: 240_000_000, sparkSeed: 67, maxLeverage: 75, fundingRate: 0.00009 },
  { symbol: 'LTCUSDT', name: 'Litecoin', category: 'Crypto Minor', price: 104.32, changePct24h: -0.88, volume24h: 320_000_000, sparkSeed: 73, maxLeverage: 75, fundingRate: 0.00008 },
  { symbol: 'NEARUSDT', name: 'NEAR Protocol', category: 'Crypto Minor', price: 6.18, changePct24h: 3.42, volume24h: 210_000_000, sparkSeed: 79, maxLeverage: 75, fundingRate: 0.0001 },
  { symbol: 'ARBUSDT', name: 'Arbitrum', category: 'Crypto Minor', price: 1.84, changePct24h: -3.21, volume24h: 160_000_000, sparkSeed: 83, maxLeverage: 75, fundingRate: 0.00009 },
  { symbol: 'OPUSDT', name: 'Optimism', category: 'Crypto Minor', price: 2.41, changePct24h: -1.94, volume24h: 140_000_000, sparkSeed: 89, maxLeverage: 75, fundingRate: 0.00009 },
  { symbol: 'APTUSDT', name: 'Aptos', category: 'Crypto Minor', price: 11.82, changePct24h: 4.12, volume24h: 130_000_000, sparkSeed: 97, maxLeverage: 75, fundingRate: 0.0001 },
  { symbol: 'INJUSDT', name: 'Injective', category: 'Crypto Minor', price: 28.64, changePct24h: 9.81, volume24h: 95_000_000, sparkSeed: 101, maxLeverage: 75, isNewListing: true, fundingRate: 0.00011 },
  { symbol: 'TRXUSDT', name: 'TRON', category: 'Crypto Minor', price: 0.2341, changePct24h: 0.21, volume24h: 360_000_000, sparkSeed: 103, maxLeverage: 50 },
  { symbol: 'GRTUSDT', name: 'The Graph', category: 'Crypto Minor', price: 0.248, changePct24h: -1.84, volume24h: 120_000_000, sparkSeed: 53, maxLeverage: 50 },
  { symbol: 'MATICUSDT', name: 'Polygon', category: 'Crypto Minor', price: 0.521, changePct24h: 0.41, volume24h: 180_000_000, sparkSeed: 71, maxLeverage: 50 },
  { symbol: 'WBTCUSDT', name: 'Wrapped BTC', category: 'Crypto Minor', price: 96_180.21, changePct24h: 1.39, volume24h: 42_000_000, sparkSeed: 107, maxLeverage: 50 },

  // ─── Metals & Commodities ───
  { symbol: 'XAUUSD', base: 'XAU', name: 'Gold / US Dollar', quote: 'USD', category: 'Metals & Commodities', price: 2654.8, changePct24h: 0.84, volume24h: 4_850_000_000, sparkSeed: 113, tickSize: 0.01, lotSize: 0.01, maxLeverage: 50, fundingRate: 0.00008 },
  { symbol: 'XAGUSD', base: 'XAG', name: 'Silver / US Dollar', quote: 'USD', category: 'Metals & Commodities', price: 31.45, changePct24h: 1.24, volume24h: 920_000_000, sparkSeed: 127, tickSize: 0.001, lotSize: 1, maxLeverage: 30, fundingRate: 0.00008 },
  { symbol: 'XPTUSD', base: 'XPT', name: 'Platinum / US Dollar', quote: 'USD', category: 'Metals & Commodities', price: 968.4, changePct24h: 0.62, volume24h: 340_000_000, sparkSeed: 181, tickSize: 0.01, lotSize: 0.01, maxLeverage: 20, isNewListing: true },
  { symbol: 'WTIUSD', base: 'WTI', name: 'WTI Crude Oil', quote: 'USD', category: 'Metals & Commodities', price: 70.85, changePct24h: -0.68, volume24h: 2_140_000_000, sparkSeed: 131, tickSize: 0.01, lotSize: 1, maxLeverage: 30, fundingRate: 0.0001 },
  { symbol: 'BRENTUSD', base: 'BRENT', name: 'Brent Crude Oil', quote: 'USD', category: 'Metals & Commodities', price: 74.6, changePct24h: -0.52, volume24h: 1_860_000_000, sparkSeed: 137, tickSize: 0.01, lotSize: 1, maxLeverage: 30, fundingRate: 0.0001 },
  { symbol: 'NATGASUSD', base: 'NATGAS', name: 'Natural Gas / US Dollar', quote: 'USD', category: 'Metals & Commodities', price: 3.12, changePct24h: 2.34, volume24h: 780_000_000, sparkSeed: 191, tickSize: 0.001, lotSize: 10, maxLeverage: 20, isNewListing: true },
  { symbol: 'COPPERUSD', base: 'COPPER', name: 'Copper / US Dollar', quote: 'USD', category: 'Metals & Commodities', price: 4.18, changePct24h: 0.96, volume24h: 610_000_000, sparkSeed: 193, tickSize: 0.001, lotSize: 1, maxLeverage: 20, isNewListing: true },

  // ─── Forex ───
  { symbol: 'EURUSD', base: 'EUR', name: 'Euro / US Dollar', quote: 'USD', category: 'Forex', price: 1.0842, changePct24h: 0.18, volume24h: 18_400_000_000, sparkSeed: 139, tickSize: 0.0001, lotSize: 1000, maxLeverage: 50, fundingRate: 0.00004 },
  { symbol: 'GBPUSD', base: 'GBP', name: 'British Pound / US Dollar', quote: 'USD', category: 'Forex', price: 1.2735, changePct24h: 0.24, volume24h: 9_600_000_000, sparkSeed: 149, tickSize: 0.0001, lotSize: 1000, maxLeverage: 50, fundingRate: 0.00004 },
  { symbol: 'USDJPY', base: 'USD', name: 'US Dollar / Japanese Yen', quote: 'JPY', category: 'Forex', price: 149.85, changePct24h: -0.31, volume24h: 14_200_000_000, sparkSeed: 151, tickSize: 0.01, lotSize: 1000, maxLeverage: 50, fundingRate: 0.00005 },
  { symbol: 'USDCHF', base: 'USD', name: 'US Dollar / Swiss Franc', quote: 'CHF', category: 'Forex', price: 0.8845, changePct24h: -0.14, volume24h: 6_200_000_000, sparkSeed: 197, tickSize: 0.0001, lotSize: 1000, maxLeverage: 50 },
  { symbol: 'AUDUSD', base: 'AUD', name: 'Australian Dollar / US Dollar', quote: 'USD', category: 'Forex', price: 0.6542, changePct24h: -0.19, volume24h: 5_400_000_000, sparkSeed: 157, tickSize: 0.0001, lotSize: 1000, maxLeverage: 50 },
  { symbol: 'USDCAD', base: 'USD', name: 'US Dollar / Canadian Dollar', quote: 'CAD', category: 'Forex', price: 1.3965, changePct24h: 0.21, volume24h: 5_900_000_000, sparkSeed: 199, tickSize: 0.0001, lotSize: 1000, maxLeverage: 50 },
  { symbol: 'NZDUSD', base: 'NZD', name: 'New Zealand Dollar / US Dollar', quote: 'USD', category: 'Forex', price: 0.5912, changePct24h: -0.26, volume24h: 2_800_000_000, sparkSeed: 211, tickSize: 0.0001, lotSize: 1000, maxLeverage: 30 },
  { symbol: 'EURGBP', base: 'EUR', name: 'Euro / British Pound', quote: 'GBP', category: 'Forex', price: 0.8514, changePct24h: -0.09, volume24h: 4_100_000_000, sparkSeed: 223, tickSize: 0.0001, lotSize: 1000, maxLeverage: 30 },
  { symbol: 'EURJPY', base: 'EUR', name: 'Euro / Japanese Yen', quote: 'JPY', category: 'Forex', price: 162.45, changePct24h: -0.18, volume24h: 4_700_000_000, sparkSeed: 227, tickSize: 0.01, lotSize: 1000, maxLeverage: 30 },
  { symbol: 'GBPJPY', base: 'GBP', name: 'British Pound / Japanese Yen', quote: 'JPY', category: 'Forex', price: 190.82, changePct24h: -0.12, volume24h: 4_300_000_000, sparkSeed: 229, tickSize: 0.01, lotSize: 1000, maxLeverage: 30 },
  { symbol: 'USDINR', base: 'USD', name: 'US Dollar / Indian Rupee', quote: 'INR', category: 'Forex', price: 84.42, changePct24h: 0.06, volume24h: 3_800_000_000, sparkSeed: 163, tickSize: 0.01, lotSize: 100, maxLeverage: 30, fundingRate: 0.00005 },

  // ─── Futures (Dedicated Commodity/Metal Perpetuals) ───
  { symbol: 'XAU-USDT-SWAP', base: 'XAU', name: 'Gold Perpetual', quote: 'USDT', category: 'Futures', price: 2656.2, changePct24h: 0.87, volume24h: 5_120_000_000, sparkSeed: 167, tickSize: 0.01, lotSize: 0.01, maxLeverage: 50, fundingRate: 0.0001 },
  { symbol: 'XAG-USDT-SWAP', base: 'XAG', name: 'Silver Perpetual', quote: 'USDT', category: 'Futures', price: 31.48, changePct24h: 1.29, volume24h: 980_000_000, sparkSeed: 173, tickSize: 0.001, lotSize: 1, maxLeverage: 30, fundingRate: 0.00008 },
  { symbol: 'XPT-USDT-SWAP', base: 'XPT', name: 'Platinum Perpetual', quote: 'USDT', category: 'Futures', price: 969.1, changePct24h: 0.66, volume24h: 390_000_000, sparkSeed: 233, tickSize: 0.01, lotSize: 0.01, maxLeverage: 20, isNewListing: true, fundingRate: 0.0001 },
  { symbol: 'WTI-USDT-SWAP', base: 'WTI', name: 'WTI Crude Perpetual', quote: 'USDT', category: 'Futures', price: 70.92, changePct24h: -0.64, volume24h: 1_950_000_000, sparkSeed: 179, tickSize: 0.01, lotSize: 1, maxLeverage: 30, fundingRate: 0.00012 },
  { symbol: 'BRENT-USDT-SWAP', base: 'BRENT', name: 'Brent Crude Perpetual', quote: 'USDT', category: 'Futures', price: 74.68, changePct24h: -0.49, volume24h: 1_640_000_000, sparkSeed: 239, tickSize: 0.01, lotSize: 1, maxLeverage: 30, fundingRate: 0.00011 },
  { symbol: 'NATGAS-USDT-SWAP', base: 'NATGAS', name: 'Natural Gas Perpetual', quote: 'USDT', category: 'Futures', price: 3.125, changePct24h: 2.41, volume24h: 820_000_000, sparkSeed: 241, tickSize: 0.001, lotSize: 10, maxLeverage: 20, isNewListing: true, fundingRate: 0.00015 },
  { symbol: 'COPPER-USDT-SWAP', base: 'COPPER', name: 'Copper Perpetual', quote: 'USDT', category: 'Futures', price: 4.184, changePct24h: 1.02, volume24h: 640_000_000, sparkSeed: 251, tickSize: 0.001, lotSize: 1, maxLeverage: 20, isNewListing: true, fundingRate: 0.00009 },
];

export const COINS: Coin[] = SEED.map((s) => {
  const quote = s.quote ?? 'USDT';
  const swapSuffix = `-${quote}-SWAP`;
  const base =
    s.base ??
    (s.symbol.endsWith(swapSuffix)
      ? s.symbol.slice(0, -swapSuffix.length)
      : s.symbol.endsWith(quote)
        ? s.symbol.slice(0, -quote.length)
        : s.symbol);
  const spec = CATEGORY_SPEC_DEFAULTS[s.category];
  const change24h = (s.price * s.changePct24h) / 100;
  const volPad = s.category === 'Forex' ? 0.0015 : s.category === 'Metals & Commodities' ? 0.0025 : 0.004;
  const high24h = s.price * (1 + Math.abs(s.changePct24h) / 100 + volPad);
  const low24h = s.price * (1 - Math.abs(s.changePct24h) / 100 - volPad);
  return {
    symbol: s.symbol,
    base,
    quote,
    name: s.name,
    category: s.category,
    assetClass: spec.assetClass,
    price: s.price,
    change24h,
    changePct24h: s.changePct24h,
    high24h,
    low24h,
    volume24h: s.volume24h,
    sparkSeed: s.sparkSeed,
    tickSize: s.tickSize ?? defaultTickSize(s.price, s.category, quote),
    lotSize: s.lotSize ?? defaultLotSize(s.price, s.category, quote),
    minNotional: s.minNotional ?? spec.minNotional,
    tradingHours: spec.tradingHours,
    maxLeverage: s.maxLeverage ?? spec.maxLeverage,
    makerFee: s.makerFee ?? spec.makerFee,
    takerFee: s.takerFee ?? spec.takerFee,
    ...(s.isNewListing ? { isNewListing: true } : {}),
    ...(s.fundingRate !== undefined ? { fundingRate: s.fundingRate } : {}),
  };
});

export const COIN_BY_SYMBOL: Record<string, Coin> = Object.fromEntries(
  COINS.map((c) => [c.symbol, c]),
);

/** Perpetual futures contracts supported on the Futures terminal. */
export const FUTURES_SYMBOLS = new Set<string>([
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'PEPEUSDT',
  'SUIUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'TAOUSDT',
  'ADAUSDT',
  'WIFUSDT',
  'FETUSDT',
  'RENDERUSDT',
  'DOTUSDT',
  'LTCUSDT',
  'NEARUSDT',
  'ARBUSDT',
  'OPUSDT',
  'APTUSDT',
  'INJUSDT',
  'XAU-USDT-SWAP',
  'XAG-USDT-SWAP',
  'XPT-USDT-SWAP',
  'WTI-USDT-SWAP',
  'BRENT-USDT-SWAP',
  'NATGAS-USDT-SWAP',
  'COPPER-USDT-SWAP',
  'XAUUSD',
  'XAGUSD',
  'WTIUSD',
  'BRENTUSD',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'USDINR',
]);

export const FUTURES_COINS: Coin[] = COINS.filter(
  (c) => c.category === 'Futures' || FUTURES_SYMBOLS.has(c.symbol),
);

export const SPOT_COINS: Coin[] = COINS.filter((c) => c.category !== 'Futures');

/** Map app-specific symbols to Binance Spot proxies for live WS/REST feeds. */
export const BINANCE_SYMBOL_ALIASES: Record<string, string> = {
  XAUUSD: 'PAXGUSDT',
  'XAU-USDT-SWAP': 'PAXGUSDT',
  EURUSD: 'EURUSDT',
  MATICUSDT: 'POLUSDT',
};

export const SIMULATED_ONLY_SYMBOLS = new Set<string>([
  'XAGUSD',
  'XPTUSD',
  'WTIUSD',
  'BRENTUSD',
  'NATGASUSD',
  'COPPERUSD',
  'XAG-USDT-SWAP',
  'XPT-USDT-SWAP',
  'WTI-USDT-SWAP',
  'BRENT-USDT-SWAP',
  'NATGAS-USDT-SWAP',
  'COPPER-USDT-SWAP',
  'GBPUSD',
  'USDJPY',
  'USDCHF',
  'AUDUSD',
  'USDCAD',
  'NZDUSD',
  'EURGBP',
  'EURJPY',
  'GBPJPY',
  'USDINR',
]);

/** Returns true if the symbol has a live Binance Spot/Proxy WS & REST feed. */
export function hasBinanceFeed(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  if (SIMULATED_ONLY_SYMBOLS.has(upper)) return false;
  if (upper in BINANCE_SYMBOL_ALIASES) return true;
  return upper.endsWith('USDT');
}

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

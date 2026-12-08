import { memo, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  Check,
  Clock,
  Globe2,
  Layers,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Coin, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL, COINS } from '@/data/coins';
import { formatPct, formatPrice, roundToLot } from '@/utils/format';
import { useMarketPricesMap } from '@/hooks/useMarketStore';
import { CoinIcon } from '@/components/CoinIcon';

export interface ForexToolsPanelProps {
  selectedSymbol: string;
  onSelectCoin: (coin: Coin) => void;
  onApplyOrderSize?: (amountInBase: number, side: 'buy' | 'sell', leverage: number) => void;
  className?: string;
}

type CategoryFilter = 'all' | 'Forex' | 'Metals & Commodities';

interface ContractSpec {
  unitsPerLot: number;
  unitLabel: string;
  pipSize: number;
  baseSpreadPips: number;
}

interface SessionInfo {
  id: 'tokyo' | 'london' | 'newyork';
  label: string;
  hoursLabel: string;
  active: boolean;
}

const LOT_PRESETS = [0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0] as const;
const LEVERAGE_STOPS = [10, 20, 30, 50, 100, 200] as const;

const FOREX_METALS_COINS: Coin[] = COINS.filter(
  (c) => c.category === 'Forex' || c.category === 'Metals & Commodities',
);

function getContractSpec(coin: Coin): ContractSpec {
  const base = coin.base.toUpperCase();
  const quote = coin.quote.toUpperCase();

  if (coin.category === 'Metals & Commodities') {
    switch (base) {
      case 'XAU':
        return { unitsPerLot: 100, unitLabel: 'oz', pipSize: 0.1, baseSpreadPips: 2.2 };
      case 'XAG':
        return { unitsPerLot: 5000, unitLabel: 'oz', pipSize: 0.001, baseSpreadPips: 1.8 };
      case 'XPT':
        return { unitsPerLot: 100, unitLabel: 'oz', pipSize: 0.1, baseSpreadPips: 3.5 };
      case 'WTI':
      case 'BRENT':
        return { unitsPerLot: 1000, unitLabel: 'bbl', pipSize: 0.01, baseSpreadPips: 2.4 };
      case 'NATGAS':
        return { unitsPerLot: 10000, unitLabel: 'MMBtu', pipSize: 0.001, baseSpreadPips: 2.8 };
      case 'COPPER':
        return { unitsPerLot: 25000, unitLabel: 'lbs', pipSize: 0.001, baseSpreadPips: 2.0 };
      default:
        return { unitsPerLot: 100, unitLabel: 'units', pipSize: coin.tickSize, baseSpreadPips: 2.5 };
    }
  }

  // Standard Forex contract = 100,000 base currency units
  const isJpyOrInr = quote === 'JPY' || quote === 'INR';
  const pipSize = isJpyOrInr ? 0.01 : 0.0001;
  let baseSpreadPips = 1.1;
  if (coin.symbol === 'EURUSD') baseSpreadPips = 0.6;
  else if (coin.symbol === 'USDJPY' || coin.symbol === 'GBPUSD') baseSpreadPips = 0.8;
  else if (coin.symbol === 'USDCHF' || coin.symbol === 'AUDUSD' || coin.symbol === 'USDCAD')
    baseSpreadPips = 1.0;
  else if (coin.symbol === 'USDINR') baseSpreadPips = 1.5;

  return {
    unitsPerLot: 100_000,
    unitLabel: base,
    pipSize,
    baseSpreadPips,
  };
}

function getLiveCoinPrice(coin: Coin, pricesMap: Map<string, TickerPrice>): {
  price: number;
  changePct24h: number;
} {
  const ticker = pricesMap.get(coin.symbol);
  return {
    price: ticker?.price ?? coin.price,
    changePct24h: ticker?.changePct24h ?? coin.changePct24h,
  };
}

function convertQuoteToUsd(
  quoteAmount: number,
  quote: string,
  pricesMap: Map<string, TickerPrice>,
): number {
  const q = quote.toUpperCase();
  if (q === 'USD' || q === 'USDT' || q === 'USDC') return quoteAmount;

  const directSym = `${q}USD`;
  const directCoin = COIN_BY_SYMBOL[directSym];
  if (directCoin) {
    const rate = pricesMap.get(directSym)?.price ?? directCoin.price;
    return quoteAmount * rate;
  }

  const inverseSym = `USD${q}`;
  const inverseCoin = COIN_BY_SYMBOL[inverseSym];
  if (inverseCoin) {
    const rate = pricesMap.get(inverseSym)?.price ?? inverseCoin.price;
    return rate > 0 ? quoteAmount / rate : quoteAmount;
  }

  return quoteAmount;
}

function computeMarketSessions(now = new Date()): {
  sessions: SessionInfo[];
  headline: string;
  isWeekend: boolean;
  utcClock: string;
} {
  const day = now.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
  const hour = now.getUTCHours();
  const min = now.getUTCMinutes();
  const utcClock = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')} UTC`;

  // Global FX market runs Sun 22:00 UTC -> Fri 22:00 UTC
  const isWeekend =
    day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 22);

  const tokyoOpen = !isWeekend && hour >= 0 && hour < 9;
  const londonOpen = !isWeekend && hour >= 8 && hour < 17;
  const nyOpen = !isWeekend && hour >= 13 && hour < 22;

  const sessions: SessionInfo[] = [
    { id: 'tokyo', label: 'Tokyo', hoursLabel: '00–09 UTC', active: tokyoOpen },
    { id: 'london', label: 'London', hoursLabel: '08–17 UTC', active: londonOpen },
    { id: 'newyork', label: 'New York', hoursLabel: '13–22 UTC', active: nyOpen },
  ];

  let headline = 'Off-Peak Transition';
  if (isWeekend) {
    headline = 'Weekend Closed (Opens Sun 22:00 UTC)';
  } else if (londonOpen && nyOpen) {
    headline = 'London • New York Overlap (Peak)';
  } else if (tokyoOpen && londonOpen) {
    headline = 'Tokyo • London Overlap';
  } else if (londonOpen) {
    headline = 'London Session Active';
  } else if (nyOpen) {
    headline = 'New York Session Active';
  } else if (tokyoOpen) {
    headline = 'Tokyo Session Active';
  }

  return { sessions, headline, isWeekend, utcClock };
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (value >= 1000) {
    return `$${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${value.toFixed(2)}`;
}

function formatUnits(units: number): string {
  if (!Number.isFinite(units)) return '0';
  return units.toLocaleString('en-US', {
    maximumFractionDigits: units >= 10 ? 0 : 2,
  });
}

export const ForexToolsPanel = memo(function ForexToolsPanel({
  selectedSymbol,
  onSelectCoin,
  onApplyOrderSize,
  className = '',
}: ForexToolsPanelProps) {
  const marketPrices = useMarketPricesMap();

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lotSize, setLotSize] = useState<number>(0.1);
  const [lotInput, setLotInput] = useState<string>('0.10');
  const [leverage, setLeverage] = useState<number>(50);
  const [slPips, setSlPips] = useState<number>(25);
  const [tpPips, setTpPips] = useState<number>(50);
  const [appliedSide, setAppliedSide] = useState<'buy' | 'sell' | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!appliedSide) return;
    const id = window.setTimeout(() => setAppliedSide(null), 1400);
    return () => window.clearTimeout(id);
  }, [appliedSide]);

  const sessionState = useMemo(() => computeMarketSessions(new Date(nowTick)), [nowTick]);

  const activeCoin = useMemo<Coin>(() => {
    const found = FOREX_METALS_COINS.find(
      (c) => c.symbol.toUpperCase() === selectedSymbol.toUpperCase(),
    );
    return found ?? COIN_BY_SYMBOL.EURUSD ?? FOREX_METALS_COINS[0];
  }, [selectedSymbol]);

  const filteredPairs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FOREX_METALS_COINS.filter((coin) => {
      if (categoryFilter !== 'all' && coin.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        coin.symbol.toLowerCase().includes(q) ||
        coin.base.toLowerCase().includes(q) ||
        coin.name.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const spec = useMemo(() => getContractSpec(activeCoin), [activeCoin]);
  const liveActive = getLiveCoinPrice(activeCoin, marketPrices);

  const metrics = useMemo(() => {
    const safeLots = Number.isFinite(lotSize) && lotSize > 0 ? lotSize : 0;
    const rawUnits = safeLots * spec.unitsPerLot;
    const orderBaseAmount = roundToLot(rawUnits, activeCoin.lotSize);
    const notionalQuote = rawUnits * liveActive.price;
    const notionalUsd = convertQuoteToUsd(notionalQuote, activeCoin.quote, marketPrices);
    const requiredMarginUsd = leverage > 0 ? notionalUsd / leverage : notionalUsd;

    const pipValueQuote = rawUnits * spec.pipSize;
    const pipValueUsd = convertQuoteToUsd(pipValueQuote, activeCoin.quote, marketPrices);

    const safeSl = Number.isFinite(slPips) && slPips > 0 ? slPips : 0;
    const safeTp = Number.isFinite(tpPips) && tpPips > 0 ? tpPips : 0;
    const riskUsd = safeSl * pipValueUsd;
    const rewardUsd = safeTp * pipValueUsd;
    const rrRatio = safeSl > 0 ? safeTp / safeSl : 0;

    return {
      safeLots,
      rawUnits,
      orderBaseAmount,
      notionalUsd,
      requiredMarginUsd,
      pipValueUsd,
      riskUsd,
      rewardUsd,
      rrRatio,
    };
  }, [activeCoin, leverage, liveActive.price, marketPrices, lotSize, slPips, spec, tpPips]);

  const lotTierLabel =
    lotSize >= 1 ? 'Standard Lot' : lotSize >= 0.1 ? 'Mini Lot' : 'Micro Lot';

  const handleLotPreset = (preset: number) => {
    setLotSize(preset);
    setLotInput(preset.toFixed(2));
  };

  const handleLotInputChange = (raw: string) => {
    setLotInput(raw);
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setLotSize(Math.min(parsed, 100));
    } else if (raw === '') {
      setLotSize(0);
    }
  };

  const handleApply = (side: 'buy' | 'sell') => {
    if (metrics.orderBaseAmount <= 0) return;
    onApplyOrderSize?.(metrics.orderBaseAmount, side, leverage);
    setAppliedSide(side);
  };

  const leveragePct = ((leverage - 10) / (200 - 10)) * 100;
  const riskBarTotal = metrics.riskUsd + metrics.rewardUsd;
  const rewardSharePct =
    riskBarTotal > 0 ? Math.min(92, Math.max(8, (metrics.rewardUsd / riskBarTotal) * 100)) : 50;

  return (
    <section
      aria-label="Forex and Metals Trading Tools"
      className={`okx-panel rounded-2xl p-4 sm:p-5 space-y-4 ${className}`}
    >
      {/* Header + Market Session Strip */}
      <div className="flex flex-col gap-3 border-b border-line pb-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#22252C]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-bg-elevate text-[#0A0B0D] dark:border-[#22252C] dark:bg-[#17191E] dark:text-[#B8FF00]">
            <Globe2 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0B0D] dark:text-[#FFFFFF]">
                FX &amp; Metals Desk
              </h2>
              <span className="rounded-md border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted dark:border-[#22252C] dark:bg-[#17191E]">
                {activeCoin.symbol}
              </span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <Clock className="h-3 w-3" />
              <span>{sessionState.headline}</span>
              <span className="opacity-50">•</span>
              <span className="tabular">{sessionState.utcClock}</span>
            </p>
          </div>
        </div>

        {/* Live UTC Sessions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {sessionState.sessions.map((s) => (
            <div
              key={s.id}
              title={`${s.label} (${s.hoursLabel})`}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                s.active
                  ? 'border-bull/35 bg-bull/10 text-bull'
                  : 'border-line bg-bg-elevate/70 text-muted dark:border-[#22252C] dark:bg-[#17191E]/70'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  s.active ? 'bg-bull animate-pulse' : 'bg-muted/40'
                }`}
              />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Split Layout: Pair List + Lot / Leverage / Pip Calculator */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Filterable Forex & Metals Pair List */}
        <div className="flex flex-col rounded-xl border border-line bg-bg-elevate/60 p-3 dark:border-[#22252C] dark:bg-[#0E1014] lg:col-span-5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
              Instruments ({filteredPairs.length})
            </span>
            <div className="flex items-center rounded-lg border border-line bg-bg-card p-0.5 dark:border-[#22252C] dark:bg-[#14161B]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'Forex', label: 'FX' },
                  { id: 'Metals & Commodities', label: 'Metals' },
                ] as const
              ).map((tab) => {
                const isActive = categoryFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`relative rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'text-[#0A0B0D] dark:text-[#FFFFFF]'
                        : 'text-muted hover:text-[#0A0B0D] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="fx-pair-filter-pill"
                        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                        className="absolute inset-0 rounded-md bg-bg-hover shadow-sm dark:bg-[#22252C]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search input */}
          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter EURUSD, XAU, WTI..."
              aria-label="Filter Forex and Metals pairs"
              className="h-9 w-full rounded-xl border border-line bg-bg-card pl-8 pr-3 text-xs text-[#0A0B0D] placeholder:text-muted/70 focus:border-brand/50 focus:outline-none dark:border-[#22252C] dark:bg-[#14161B] dark:text-[#FFFFFF]"
            />
          </div>

          {/* Column headers */}
          <div className="mb-1 grid grid-cols-12 px-2 text-[10px] font-medium uppercase tracking-wider text-muted">
            <span className="col-span-5">Pair</span>
            <span className="col-span-3 text-right">Spread</span>
            <span className="col-span-4 text-right">Price / 24h</span>
          </div>

          {/* Scrollable List */}
          <div className="max-h-[340px] space-y-1 overflow-y-auto pr-0.5 thin-scroll">
            {filteredPairs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted">
                <Activity className="mb-1.5 h-4 w-4 opacity-50" />
                No matching FX or commodity pairs
              </div>
            ) : (
              filteredPairs.map((coin) => {
                const isSelected = coin.symbol === activeCoin.symbol;
                const live = getLiveCoinPrice(coin, marketPrices);
                const pairSpec = getContractSpec(coin);
                const spreadPips = sessionState.isWeekend
                  ? pairSpec.baseSpreadPips * 1.8
                  : pairSpec.baseSpreadPips;
                const isUp = live.changePct24h >= 0;

                return (
                  <motion.button
                    key={coin.symbol}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={() => onSelectCoin(coin)}
                    className={`grid w-full grid-cols-12 items-center rounded-xl border px-2.5 py-2 text-left transition-all ${
                      isSelected
                        ? 'border-[#0A0B0D]/20 bg-white shadow-[0_1px_4px_rgba(10,11,13,0.06)] dark:border-[#B8FF00]/40 dark:bg-[#17191E]'
                        : 'border-transparent hover:border-line/70 hover:bg-bg-hover/60 dark:hover:border-[#22252C] dark:hover:bg-[#14161B]'
                    }`}
                  >
                    <div className="col-span-5 flex items-center gap-2 min-w-0">
                      <CoinIcon base={coin.base} size={26} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                            {coin.base}/{coin.quote}
                          </span>
                        </div>
                        <span className="block truncate text-[10px] text-muted">
                          {coin.category === 'Forex' ? 'FX Spot' : 'Commodity'}
                        </span>
                      </div>
                    </div>

                    <div className="col-span-3 text-right">
                      <span className="inline-flex items-center rounded-md bg-bg-card px-1.5 py-0.5 text-[10px] font-medium tabular text-muted border border-line/70 dark:border-[#22252C] dark:bg-[#121316]">
                        {spreadPips.toFixed(1)}p
                      </span>
                    </div>

                    <div className="col-span-4 text-right">
                      <div className="text-xs font-semibold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                        {formatPrice(live.price, coin.symbol)}
                      </div>
                      <div
                        className={`inline-flex items-center justify-end gap-0.5 text-[10px] font-medium tabular ${
                          isUp ? 'text-bull' : 'text-bear'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUpRight className="h-2.5 w-2.5" />
                        ) : (
                          <ArrowDownRight className="h-2.5 w-2.5" />
                        )}
                        {formatPct(live.changePct24h)}
                      </div>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Lot Size, Leverage Slider, Notional/Margin & Pip Risk/Reward Calculator */}
        <div className="flex flex-col justify-between space-y-3.5 lg:col-span-7">
          {/* Active Pair Summary Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-elevate/70 px-3.5 py-2.5 dark:border-[#22252C] dark:bg-[#14161B]">
            <div className="flex items-center gap-2.5">
              <CoinIcon base={activeCoin.base} size={30} />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                    {activeCoin.base}/{activeCoin.quote}
                  </span>
                  <span className="rounded-md bg-bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted border border-line dark:border-[#22252C] dark:bg-[#1B1D24]">
                    1 Lot = {formatUnits(spec.unitsPerLot)} {spec.unitLabel}
                  </span>
                </div>
                <div className="text-[11px] text-muted">{activeCoin.name}</div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-sm font-bold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                {formatPrice(liveActive.price, activeCoin.symbol)}
              </div>
              <div
                className={`text-[11px] font-medium tabular ${
                  liveActive.changePct24h >= 0 ? 'text-bull' : 'text-bear'
                }`}
              >
                {formatPct(liveActive.changePct24h)} (24h)
              </div>
            </div>
          </div>

          {/* Lot Size Controls */}
          <div className="rounded-xl border border-line bg-bg-elevate/50 p-3.5 space-y-2.5 dark:border-[#22252C] dark:bg-[#14161B]/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                <Layers className="h-3.5 w-3.5 text-muted" />
                <span>Position Lot Size</span>
              </div>
              <span className="rounded-md bg-[#0A0B0D]/[0.06] px-2 py-0.5 text-[10px] font-semibold text-[#0A0B0D] dark:bg-[#B8FF00]/15 dark:text-[#B8FF00]">
                {lotTierLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
              <div className="relative sm:col-span-5">
                <input
                  type="number"
                  min={0.01}
                  max={100}
                  step={0.01}
                  value={lotInput}
                  onChange={(e) => handleLotInputChange(e.target.value)}
                  aria-label="Lot size"
                  className="h-10 w-full rounded-xl border border-line bg-bg-card px-3 pr-14 text-sm font-semibold tabular text-[#0A0B0D] focus:border-brand/50 focus:outline-none dark:border-[#22252C] dark:bg-[#0E1014] dark:text-[#FFFFFF]"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-muted">
                  LOTS
                </span>
              </div>

              <div className="flex flex-wrap gap-1 sm:col-span-7">
                {LOT_PRESETS.map((preset) => {
                  const activePreset = Math.abs(lotSize - preset) < 0.0001;
                  return (
                    <motion.button
                      key={preset}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => handleLotPreset(preset)}
                      className={`min-h-[32px] flex-1 rounded-lg border px-2 py-1 text-[11px] font-semibold tabular transition-colors ${
                        activePreset
                          ? 'border-[#0A0B0D] bg-[#0A0B0D] text-white dark:border-[#B8FF00]/60 dark:bg-[#B8FF00]/15 dark:text-[#B8FF00]'
                          : 'border-line bg-bg-card text-muted hover:text-[#0A0B0D] dark:border-[#22252C] dark:bg-[#0E1014] dark:hover:text-[#FFFFFF]'
                      }`}
                    >
                      {preset.toFixed(2)}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-muted pt-0.5">
              <span>Contract Exposure</span>
              <span className="font-semibold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                {formatUnits(metrics.rawUnits)} {spec.unitLabel}
              </span>
            </div>
          </div>

          {/* Interactive Leverage Slider (10x - 200x) */}
          <div className="rounded-xl border border-line bg-bg-elevate/50 p-3.5 space-y-2.5 dark:border-[#22252C] dark:bg-[#14161B]/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-muted" />
                <span>Leverage</span>
              </div>
              <div className="flex items-center gap-2">
                {leverage > activeCoin.maxLeverage && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">
                    <ShieldAlert className="h-2.5 w-2.5" />
                    Pair std {activeCoin.maxLeverage}x
                  </span>
                )}
                <span className="rounded-lg bg-[#0A0B0D] px-2 py-0.5 text-xs font-bold tabular text-white dark:bg-[#FFFFFF] dark:text-[#0A0B0D]">
                  {leverage}x
                </span>
              </div>
            </div>

            <div className="relative pt-1">
              <div className="relative h-2 w-full rounded-full bg-bg-hover dark:bg-[#22252C]">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#0A0B0D] dark:bg-[#B8FF00]"
                  style={{ width: `${Math.max(0, Math.min(100, leveragePct))}%` }}
                />
              </div>
              <input
                type="range"
                min={10}
                max={200}
                step={1}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                aria-label="Leverage slider"
                className="absolute inset-0 h-4 w-full cursor-pointer opacity-0"
              />
            </div>

            <div className="flex items-center justify-between gap-1">
              {LEVERAGE_STOPS.map((stop) => {
                const isSelected = leverage === stop;
                return (
                  <button
                    key={stop}
                    type="button"
                    onClick={() => setLeverage(stop)}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular transition-colors ${
                      isSelected
                        ? 'bg-[#0A0B0D]/10 text-[#0A0B0D] dark:bg-[#B8FF00]/20 dark:text-[#B8FF00]'
                        : 'text-muted hover:text-[#0A0B0D] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {stop}x
                  </button>
                );
              })}
            </div>

            {/* Notional & Margin Readout */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-lg border border-line bg-bg-card px-3 py-2 dark:border-[#22252C] dark:bg-[#0E1014]">
                <div className="text-[10px] font-medium text-muted">Notional Value</div>
                <div className="mt-0.5 text-sm font-bold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                  {formatUsd(metrics.notionalUsd)}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-bg-card px-3 py-2 dark:border-[#22252C] dark:bg-[#0E1014]">
                <div className="text-[10px] font-medium text-muted">Required Margin</div>
                <div className="mt-0.5 text-sm font-bold tabular text-[#0A0B0D] dark:text-[#B8FF00]">
                  {formatUsd(metrics.requiredMarginUsd)}
                </div>
              </div>
            </div>
          </div>

          {/* Live Pip Value & Risk/Reward Calculator */}
          <div className="rounded-xl border border-line bg-bg-elevate/50 p-3.5 space-y-3 dark:border-[#22252C] dark:bg-[#14161B]/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0B0D] dark:text-[#FFFFFF]">
                <Calculator className="h-3.5 w-3.5 text-muted" />
                <span>Pip Value &amp; Risk / Reward</span>
              </div>
              <span className="text-[11px] font-medium tabular text-muted">
                1 pip = {spec.pipSize} •{' '}
                <strong className="text-[#0A0B0D] dark:text-[#FFFFFF]">
                  {formatUsd(metrics.pipValueUsd)}/pip
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted">
                  Stop-Loss (pips)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={slPips}
                    onChange={(e) => setSlPips(Math.max(0, Number(e.target.value) || 0))}
                    aria-label="Stop-loss pips"
                    className="h-9 w-full rounded-xl border border-line bg-bg-card px-3 pr-12 text-xs font-semibold tabular text-bear focus:border-bear/60 focus:outline-none dark:border-[#22252C] dark:bg-[#0E1014]"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted">
                    pips
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted">
                  Take-Profit (pips)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={tpPips}
                    onChange={(e) => setTpPips(Math.max(0, Number(e.target.value) || 0))}
                    aria-label="Take-profit pips"
                    className="h-9 w-full rounded-xl border border-line bg-bg-card px-3 pr-12 text-xs font-semibold tabular text-bull focus:border-bull/60 focus:outline-none dark:border-[#22252C] dark:bg-[#0E1014]"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted">
                    pips
                  </span>
                </div>
              </div>
            </div>

            {/* Risk vs Reward summary bar */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-bear/25 bg-bear/[0.06] px-2.5 py-1.5">
                  <div className="text-[10px] text-muted">Risk</div>
                  <div className="font-semibold tabular text-bear">
                    -{formatUsd(metrics.riskUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-bull/25 bg-bull/[0.06] px-2.5 py-1.5">
                  <div className="text-[10px] text-muted">Reward</div>
                  <div className="font-semibold tabular text-bull">
                    +{formatUsd(metrics.rewardUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-bg-card px-2.5 py-1.5 dark:border-[#22252C] dark:bg-[#0E1014]">
                  <div className="text-[10px] text-muted">R:R Ratio</div>
                  <div className="font-bold tabular text-[#0A0B0D] dark:text-[#FFFFFF]">
                    1 : {metrics.rrRatio.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-bear/30">
                <div
                  className="h-full bg-bull transition-all duration-200"
                  style={{ width: `${rewardSharePct}%` }}
                />
              </div>
            </div>

            {/* Apply Long / Short CTA Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={metrics.orderBaseAmount <= 0}
                onClick={() => handleApply('buy')}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-bull px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-45"
              >
                {appliedSide === 'buy' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Applied Long</span>
                  </>
                ) : (
                  <>
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Apply Long Lot</span>
                  </>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={metrics.orderBaseAmount <= 0}
                onClick={() => handleApply('sell')}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-bear px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-45"
              >
                {appliedSide === 'sell' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Applied Short</span>
                  </>
                ) : (
                  <>
                    <TrendingDown className="h-3.5 w-3.5" />
                    <span>Apply Short Lot</span>
                  </>
                )}
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

export default ForexToolsPanel;

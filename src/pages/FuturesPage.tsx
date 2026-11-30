import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Coins, TrendingUp, Wallet, Users } from 'lucide-react';
import type { Coin, FuturesTab, TickerPrice, Timeframe } from '@/types';
import { FUTURES_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import { useFutures } from '@/context/FuturesContext';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { FuturesOrderPanel } from '@/components/futures/FuturesOrderPanel';
import { PositionsTable } from '@/components/futures/PositionsTable';
import { CopyTraderGrid } from '@/components/futures/CopyTraderGrid';
import { CopyModal } from '@/components/futures/CopyModal';
import { ActiveCopies } from '@/components/futures/ActiveCopies';
import type { CopyTrader } from '@/types';

interface FuturesPageProps {
  selectedSymbol: string;
  prices: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

const TABS: { id: FuturesTab; label: string; icon: typeof Coins }[] = [
  { id: 'trading', label: 'Trading', icon: TrendingUp },
  { id: 'positions', label: 'Positions', icon: Coins },
  { id: 'copy', label: 'Copy Trading', icon: Users },
];

export function FuturesPage({ selectedSymbol, prices, onSelectCoin }: FuturesPageProps) {
  const coin = FUTURES_COINS.find((c) => c.symbol === selectedSymbol) ?? FUTURES_COINS[0];
  const [tab, setTab] = useState<FuturesTab>('trading');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [copyTarget, setCopyTarget] = useState<CopyTrader | null>(null);

  const tp = prices[coin.symbol];
  const { candles, livePrice: candleLive } = useCandles(coin.symbol, timeframe, tp?.price);
  const livePrice = tp?.price ?? candleLive ?? coin.price;
  const { book, spread, spreadPct } = useOrderBook(coin.symbol, livePrice);

  const {
    futuresBalance,
    availableMargin,
    positions,
    addCopy,
    copies,
  } = useFutures();

  const totalPnl = useMemo(() => {
    return positions.reduce((sum, p) => {
      const tp = prices[p.symbol];
      const mark = tp?.price ?? p.entryPrice;
      const dir = p.side === 'long' ? 1 : -1;
      return sum + (mark - p.entryPrice) * p.qty * dir;
    }, 0);
  }, [positions, prices]);

  const equity = futuresBalance + totalPnl;

  const handlePriceClick = () => {
    // Price click from order book — futures order panel uses live price directly.
  };

  const activeTraderIds = copies.map((c) => c.traderId);

  return (
    <div className="glass-mesh-bg mx-auto max-w-[1600px] px-2 pb-nav pt-2 safe-left safe-right md:px-4 md:pt-4">
      {/* Wallet summary bar */}
      <div className="mb-3 grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3">
        <SummaryCard
          icon={<Wallet className="h-4 w-4" />}
          label="Futures Balance"
          value={`${futuresBalance.toFixed(2)}`}
          suffix="USDT"
        />
        <SummaryCard
          icon={<Coins className="h-4 w-4" />}
          label="Available Margin"
          value={`${availableMargin.toFixed(2)}`}
          suffix="USDT"
        />
        <SummaryCard
          icon={<TrendingUp className="h-4 w-4" />}
          label="Unrealized PnL"
          value={`${totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}`}
          valueClass={totalPnl >= 0 ? 'text-bull' : 'text-bear'}
        />
        <SummaryCard
          icon={<Wallet className="h-4 w-4" />}
          label="Account Equity"
          value={`${equity.toFixed(2)}`}
          suffix="USDT"
          className="hidden md:flex"
        />
      </div>

      {/* Sub-tabs */}
      <div className="mb-3 flex items-center">
        <div className="glass-panel flex items-center gap-1 overflow-x-auto rounded-2xl p-1 no-scrollbar">
          {TABS.map((t) => {
            const active = tab === t.id;
            const Icon = t.icon;
            const count = t.id === 'positions' ? positions.length : t.id === 'copy' ? copies.length : undefined;
            return (
              <button
                type="button"
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active ? 'text-onBrand' : 'text-muted hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="futures-page-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-brand to-brand-400 shadow-glow-brand"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{t.label}</span>
                {count !== undefined && count > 0 && (
                  <span
                    className={`tabular relative z-10 rounded-full px-1.5 text-[10px] font-bold ${
                      active ? 'bg-white/25 text-onBrand' : 'bg-brand/20 text-brand'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
        >
          {tab === 'trading' && (
            <>
              {/* Pair header */}
              <PairSelectorHeader
                current={coin}
                prices={prices}
                onSelect={onSelectCoin}
                coins={FUTURES_COINS}
                marketLabel="USDT-M & Commodity Perps"
              />

              {/* Desktop 3-col */}
              <div className="mt-3 hidden gap-3 lg:grid lg:grid-cols-[1fr_320px_340px]">
                <div className="flex flex-col gap-3">
                  <GlassLayer elevated accent="cyan">
                    <CandleChart candles={candles} timeframe={timeframe} onTimeframeChange={setTimeframe} />
                  </GlassLayer>
                  <GlassLayer>
                    <PositionsTable prices={prices} />
                  </GlassLayer>
                </div>
                <div>
                  <OrderBook
                    book={book}
                    spread={spread}
                    spreadPct={spreadPct}
                    midPrice={livePrice}
                    base={coin.base}
                    quote={coin.quote}
                    onPriceClick={handlePriceClick}
                  />
                </div>
                <div className="sticky top-20 self-start">
                  <FuturesOrderPanel coin={coin} prices={prices} />
                </div>
              </div>

              {/* Tablet 2-col */}
              <div className="mt-3 hidden gap-3 md:grid md:grid-cols-[1fr_340px] lg:hidden">
                <div className="flex flex-col gap-3">
                  <GlassLayer elevated accent="cyan">
                    <CandleChart candles={candles} timeframe={timeframe} onTimeframeChange={setTimeframe} />
                  </GlassLayer>
                  <FuturesOrderPanel coin={coin} prices={prices} />
                </div>
                <div className="flex flex-col gap-3">
                  <OrderBook
                    book={book}
                    spread={spread}
                    spreadPct={spreadPct}
                    midPrice={livePrice}
                    base={coin.base}
                    quote={coin.quote}
                    onPriceClick={handlePriceClick}
                  />
                  <GlassLayer>
                    <PositionsTable prices={prices} />
                  </GlassLayer>
                </div>
              </div>

              {/* Mobile split-view on sm / stacked cards below */}
              <div className="mt-3 flex flex-col gap-3 md:hidden">
                <GlassLayer elevated accent="cyan">
                  <CandleChart candles={candles} timeframe={timeframe} onTimeframeChange={setTimeframe} />
                </GlassLayer>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
                  <GlassLayer className="p-1">
                    <OrderBook
                      book={book}
                      spread={spread}
                      spreadPct={spreadPct}
                      midPrice={livePrice}
                      base={coin.base}
                      quote={coin.quote}
                      onPriceClick={handlePriceClick}
                    />
                  </GlassLayer>
                  <GlassLayer className="p-1">
                    <FuturesOrderPanel coin={coin} prices={prices} />
                  </GlassLayer>
                </div>
                <GlassLayer>
                  <PositionsTable prices={prices} />
                </GlassLayer>
              </div>
            </>
          )}

          {tab === 'positions' && (
            <div className="flex flex-col gap-3">
              <GlassLayer>
                <PositionsTable prices={prices} />
              </GlassLayer>
            </div>
          )}

          {tab === 'copy' && (
            <div className="flex flex-col gap-4">
              <CopyTraderGrid
                available={availableMargin}
                activeTraderIds={activeTraderIds}
                onCopy={(trader) => setCopyTarget(trader)}
              />
              <ActiveCopies />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <CopyModal
        trader={copyTarget}
        available={availableMargin}
        onClose={() => setCopyTarget(null)}
        onConfirm={(amount, stopLossPct) =>
          addCopy({
            traderId: copyTarget!.id,
            traderName: copyTarget!.name,
            amount,
            stopLossPct,
          })
        }
      />
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
  suffix,
  valueClass = 'text-white',
  className = '',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  suffix?: string;
  valueClass?: string;
  className?: string;
}) {
  return (
    <div
      className={`glass-panel relative flex flex-col overflow-hidden rounded-2xl px-3.5 py-2.5 ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35"
      />
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
        <span className="text-brand">{icon}</span>
        <span className="truncate">{label}</span>
      </div>
      <div className={`tabular mt-1 text-sm font-bold tracking-tight md:text-base ${valueClass}`}>
        {value}
        {suffix && <span className="ml-1 text-[10px] font-medium text-muted">{suffix}</span>}
      </div>
    </div>
  );
}

/** Layered translucent glass surface wrapper with a subtle luminous top highlight. */
function GlassLayer({
  elevated = false,
  accent = 'brand',
  className = 'p-1.5',
  children,
}: {
  elevated?: boolean;
  accent?: 'brand' | 'cyan';
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-[22px] ${
        elevated ? 'glass-panel-elevated' : 'glass-panel'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${
          accent === 'cyan' ? 'via-cyan/50' : 'via-brand/45'
        } to-transparent`}
      />
      {children}
    </div>
  );
}

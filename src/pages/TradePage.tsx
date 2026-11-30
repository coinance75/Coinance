import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { Coin, TickerPrice, Timeframe } from '@/types';
import { SPOT_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import { useOrders } from '@/context/OrdersContext';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { OrderPanel } from '@/components/OrderPanel';
import { OrdersHistory } from '@/components/OrdersHistory';

interface TradePageProps {
  selectedSymbol: string;
  prices: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

export function TradePage({ selectedSymbol, prices, onSelectCoin }: TradePageProps) {
  const coin = SPOT_COINS.find((c) => c.symbol === selectedSymbol) ?? SPOT_COINS[0];
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [bookPriceClick, setBookPriceClick] = useState<number | undefined>(undefined);

  const tp = prices[coin.symbol];
  const { candles, livePrice: candleLive } = useCandles(coin.symbol, timeframe, tp?.price);
  const livePrice = tp?.price ?? candleLive ?? coin.price;

  const { book, spread, spreadPct } = useOrderBook(coin.symbol, livePrice);
  const { matchOrders } = useOrders();

  // Simulated matching engine: check open orders against the latest price.
  useEffect(() => {
    matchOrders(coin.symbol, livePrice);
  }, [livePrice, coin.symbol, matchOrders]);

  const handlePriceClick = (price: number) => {
    setBookPriceClick(price);
    // Reset so the same price can be clicked again to re-trigger.
    setTimeout(() => setBookPriceClick(undefined), 50);
  };

  return (
    <div className="glass-mesh-bg mx-auto max-w-[1600px] px-2 pb-nav pt-2 safe-left safe-right md:px-4 md:pt-4">
      {/* Pair selector header */}
      <PairSelectorHeader
        current={coin}
        prices={prices}
        onSelect={onSelectCoin}
        coins={SPOT_COINS}
        marketLabel="USDT Spot"
      />

      {/* Desktop: 3-column pro layout */}
      <div className="mt-3 hidden gap-3 lg:grid lg:grid-cols-[1fr_320px_340px]">
        {/* Col 1: Chart + Orders history */}
        <div className="flex flex-col gap-3">
          <GlassLayer elevated accent="cyan">
            <CandleChart candles={candles} timeframe={timeframe} onTimeframeChange={setTimeframe} />
          </GlassLayer>
          <GlassLayer>
            <OrdersHistory symbol={coin.symbol} />
          </GlassLayer>
        </div>
        {/* Col 2: Order book */}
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
        {/* Col 3: Order panel */}
        <div className="sticky top-20 self-start">
          <OrderPanel coin={coin} prices={prices} externalPrice={bookPriceClick} />
        </div>
      </div>

      {/* Tablet: 2-column */}
      <div className="mt-3 hidden gap-3 md:grid md:grid-cols-[1fr_340px] lg:hidden">
        <div className="flex flex-col gap-3">
          <GlassLayer elevated accent="cyan">
            <CandleChart candles={candles} timeframe={timeframe} onTimeframeChange={setTimeframe} />
          </GlassLayer>
          <GlassLayer>
            <OrdersHistory symbol={coin.symbol} />
          </GlassLayer>
        </div>
        <div className="flex flex-col gap-3">
          <OrderPanel coin={coin} prices={prices} externalPrice={bookPriceClick} />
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
      </div>

      {/* Mobile: split-view on sm / stacked cards below */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="mt-3 flex flex-col gap-3 md:hidden"
      >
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
            <OrderPanel coin={coin} prices={prices} externalPrice={bookPriceClick} />
          </GlassLayer>
        </div>
        <GlassLayer>
          <OrdersHistory symbol={coin.symbol} />
        </GlassLayer>
      </motion.div>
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

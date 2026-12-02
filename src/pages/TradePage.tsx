import { useCallback, useEffect, useRef, useState } from 'react';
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
  const priceResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tp = prices[coin.symbol];
  const { candles, livePrice: candleLive } = useCandles(coin.symbol, timeframe, tp?.price);
  const livePrice = tp?.price ?? candleLive ?? coin.price;

  const { book, spread, spreadPct, trades } = useOrderBook(coin.symbol, livePrice);
  const { matchOrders } = useOrders();

  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;

  // Simulated matching engine: check open orders against the latest price.
  useEffect(() => {
    matchOrders(coin.symbol, livePrice);
  }, [livePrice, coin.symbol, matchOrders]);

  useEffect(() => {
    return () => {
      if (priceResetTimerRef.current) clearTimeout(priceResetTimerRef.current);
    };
  }, []);

  const handlePriceClick = useCallback((price: number) => {
    setBookPriceClick(price);
    if (priceResetTimerRef.current) clearTimeout(priceResetTimerRef.current);
    priceResetTimerRef.current = setTimeout(() => {
      setBookPriceClick(undefined);
      priceResetTimerRef.current = null;
    }, 50);
  }, []);

  const handleTimeframeChange = useCallback((tf: Timeframe) => {
    setTimeframe(tf);
  }, []);

  const handleSelectCoin = useCallback(
    (next: Coin) => {
      onSelectCoin(next);
    },
    [onSelectCoin],
  );

  return (
    <div className="mx-auto max-w-[1600px] px-2 pb-nav pt-2 safe-left safe-right md:px-3 md:pt-3">
      {/* Pair selector header */}
      <PairSelectorHeader
        current={coin}
        prices={prices}
        onSelect={handleSelectCoin}
        coins={SPOT_COINS}
        marketLabel="Spot, Metals & Forex"
      />

      {/* Desktop: dense OKX 3-column layout */}
      <div className="mt-2 hidden gap-2 lg:grid lg:grid-cols-[1fr_310px_320px]">
        <div className="flex min-w-0 flex-col gap-2">
          <CandleChart
            candles={candles}
            timeframe={timeframe}
            onTimeframeChange={handleTimeframeChange}
            symbol={coin.symbol}
          />
          <OrdersHistory symbol={coin.symbol} />
        </div>

        <div className="min-w-0">
          <OrderBook
            book={book}
            spread={spread}
            spreadPct={spreadPct}
            midPrice={livePrice}
            base={coin.base}
            quote={coin.quote}
            symbol={coin.symbol}
            trades={trades}
            onPriceClick={handlePriceClick}
          />
        </div>

        <div className="sticky top-20 self-start">
          <OrderPanel
            coin={coin}
            prices={prices}
            externalPrice={bookPriceClick}
            bestBid={bestBid}
            bestAsk={bestAsk}
          />
        </div>
      </div>

      {/* Tablet: 2-column layout */}
      <div className="mt-2 hidden gap-2 md:grid md:grid-cols-[1fr_320px] lg:hidden">
        <div className="flex min-w-0 flex-col gap-2">
          <CandleChart
            candles={candles}
            timeframe={timeframe}
            onTimeframeChange={handleTimeframeChange}
            symbol={coin.symbol}
          />
          <OrdersHistory symbol={coin.symbol} />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <OrderPanel
            coin={coin}
            prices={prices}
            externalPrice={bookPriceClick}
            bestBid={bestBid}
            bestAsk={bestAsk}
          />
          <OrderBook
            book={book}
            spread={spread}
            spreadPct={spreadPct}
            midPrice={livePrice}
            base={coin.base}
            quote={coin.quote}
            symbol={coin.symbol}
            trades={trades}
            onPriceClick={handlePriceClick}
          />
        </div>
      </div>

      {/* Mobile: stacked high-FPS layout */}
      <div className="mt-2 flex flex-col gap-2 md:hidden">
        <CandleChart
          candles={candles}
          timeframe={timeframe}
          onTimeframeChange={handleTimeframeChange}
          symbol={coin.symbol}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-start">
          <OrderBook
            book={book}
            spread={spread}
            spreadPct={spreadPct}
            midPrice={livePrice}
            base={coin.base}
            quote={coin.quote}
            symbol={coin.symbol}
            trades={trades}
            onPriceClick={handlePriceClick}
          />
          <OrderPanel
            coin={coin}
            prices={prices}
            externalPrice={bookPriceClick}
            bestBid={bestBid}
            bestAsk={bestAsk}
          />
        </div>
        <OrdersHistory symbol={coin.symbol} />
      </div>
    </div>
  );
}

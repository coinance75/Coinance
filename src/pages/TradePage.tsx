import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Coin, TickerPrice, Timeframe } from '@/types';
import type { ChartPriceLineSpec } from '@/realtime/types';
import { SPOT_COINS } from '@/data/coins';
import { useCandles } from '@/hooks/useCandles';
import { useOrderBook } from '@/hooks/useOrderBook';
import { useActiveTopOfBook, useSymbolPrice } from '@/hooks/useMarketStore';
import { useOrders } from '@/context/OrdersContext';
import { PairSelectorHeader } from '@/components/PairSelectorHeader';
import { CandleChart } from '@/components/CandleChart';
import { OrderBook } from '@/components/OrderBook';
import { OrderPanel } from '@/components/OrderPanel';
import { OrdersHistory } from '@/components/OrdersHistory';
import { StreamStatusBadge } from '@/components/StreamStatusBadge';

interface TradePageProps {
  selectedSymbol: string;
  prices?: Record<string, TickerPrice>;
  onSelectCoin: (coin: Coin) => void;
}

export function TradePage({ selectedSymbol, prices, onSelectCoin }: TradePageProps) {
  const coin = SPOT_COINS.find((c) => c.symbol === selectedSymbol) ?? SPOT_COINS[0];
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [bookPriceClick, setBookPriceClick] = useState<number | undefined>(undefined);
  const priceResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const symbolPrice = useSymbolPrice(coin.symbol);
  const topOfBook = useActiveTopOfBook(coin.symbol);
  const fallbackTp = prices?.[coin.symbol];
  const liveTickerPrice =
    topOfBook.price > 0
      ? topOfBook.price
      : (symbolPrice?.price ?? fallbackTp?.price ?? coin.price);

  const {
    candles,
    livePrice: candleLive,
    indicators,
  } = useCandles(coin.symbol, timeframe, liveTickerPrice);

  const livePrice =
    topOfBook.price > 0
      ? topOfBook.price
      : (symbolPrice?.price ?? fallbackTp?.price ?? (candleLive > 0 ? candleLive : coin.price));

  const {
    book,
    spread,
    spreadPct,
    trades,
    seqId,
    syncState,
    gapsDetected,
    resyncCount,
    depthCurve,
    forceResync,
  } = useOrderBook(coin.symbol, livePrice);
  const { orders, matchOrders } = useOrders();

  const bestBid = topOfBook.bestBid > 0 ? topOfBook.bestBid : book.bids[0]?.price;
  const bestAsk = topOfBook.bestAsk > 0 ? topOfBook.bestAsk : book.asks[0]?.price;

  const priceLines = useMemo<ChartPriceLineSpec[]>(() => {
    const lines: ChartPriceLineSpec[] = [];
    for (const order of orders) {
      if (
        order.symbol !== coin.symbol ||
        (order.status !== 'open' && order.status !== 'partial')
      ) {
        continue;
      }
      if (!Number.isFinite(order.price) || order.price <= 0) continue;

      const isBuy = order.side === 'buy';
      lines.push({
        id: `spot-order-${order.id}`,
        price: order.price,
        title: `${isBuy ? 'Limit Buy' : 'Limit Sell'} ${order.amount}`,
        color: isBuy ? '#0ECB81' : '#F6465D',
        lineStyle: 'dashed',
        lineWidth: 1,
        axisLabelVisible: true,
        kind: 'order',
      });
      if (
        order.type === 'stop-limit' &&
        order.stopPrice &&
        Number.isFinite(order.stopPrice) &&
        order.stopPrice > 0 &&
        order.stopPrice !== order.price
      ) {
        lines.push({
          id: `spot-stop-${order.id}`,
          price: order.stopPrice,
          title: `Stop ${isBuy ? 'Buy' : 'Sell'}`,
          color: '#F59E0B',
          lineStyle: 'dotted',
          lineWidth: 1,
          axisLabelVisible: true,
          kind: 'order',
        });
      }
    }
    return lines;
  }, [orders, coin.symbol]);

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
      {/* Mobile terminal telemetry strip */}
      <div className="mb-1.5 flex items-center justify-between px-1 md:hidden">
        <span className="font-display text-xs font-bold uppercase tracking-wider text-muted">
          Spot Terminal
        </span>
        <StreamStatusBadge compact />
      </div>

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
            indicators={indicators}
            depthCurve={depthCurve}
            midPrice={livePrice}
            priceLines={priceLines}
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
            seqId={seqId}
            syncState={syncState}
            gapsDetected={gapsDetected}
            resyncCount={resyncCount}
            onForceResync={forceResync}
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
            indicators={indicators}
            depthCurve={depthCurve}
            midPrice={livePrice}
            priceLines={priceLines}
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
            seqId={seqId}
            syncState={syncState}
            gapsDetected={gapsDetected}
            resyncCount={resyncCount}
            onForceResync={forceResync}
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
          indicators={indicators}
          depthCurve={depthCurve}
          midPrice={livePrice}
          priceLines={priceLines}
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
            seqId={seqId}
            syncState={syncState}
            gapsDetected={gapsDetected}
            resyncCount={resyncCount}
            onForceResync={forceResync}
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

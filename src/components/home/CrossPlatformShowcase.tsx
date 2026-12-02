import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Smartphone, Download, Shield } from 'lucide-react';
import type { Page, TickerPrice } from '@/types';
import { COIN_BY_SYMBOL } from '@/data/coins';
import { formatPct, formatPrice } from '@/utils/format';
import { CoinIcon } from '@/components/CoinIcon';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import Glass3DTilt from '@/components/ui/Glass3DTilt';

interface CrossPlatformShowcaseProps {
  prices: Record<string, TickerPrice>;
  onNavigate: (p: Page) => void;
  onOpenDownload?: () => void;
}

const PREVIEW_SYMS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

export function CrossPlatformShowcase({
  prices,
  onNavigate,
  onOpenDownload,
}: CrossPlatformShowcaseProps) {
  // Hide download marketing inside the native Android/iOS Capacitor app itself.
  if (Capacitor.isNativePlatform()) return null;

  return (
    <section className="glass-panel-elevated glass-mesh-bg relative overflow-hidden rounded-3xl p-5 md:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden rounded-3xl"
      >
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent" />
      </div>
      <div className="relative z-10 grid items-center gap-6 md:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">
            <Smartphone className="h-3.5 w-3.5" /> Multi-Platform Exchange
          </span>
          <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
            Trade Cryptos, Anytime, Anywhere
          </h2>
          <p className="mt-2 text-sm text-muted">
            Consistent spot, perpetual futures, and multi-wallet control synced seamlessly across web, Android, and iOS.
          </p>

          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              'All your Funding, Spot & Futures assets in one unified wallet',
              'Up to 125x perpetual futures & one-tap Copy Trading',
              'Safe-area optimized native Android & iOS mobile experience',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2 text-white">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-bull" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap gap-2.5">
            {onOpenDownload && (
              <button
                type="button"
                onClick={onOpenDownload}
                className="glass-shimmer flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand to-brand-400 px-4 py-2.5 text-xs font-semibold text-onBrand shadow-glow-brand transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <Download className="h-4 w-4" /> Download App (APK / Stores)
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('trade')}
              className="glass-panel glass-shimmer flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-all hover:border-brand/40 active:scale-[0.98]"
            >
              <Smartphone className="h-4 w-4 text-brand" /> Launch Web Terminal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assets')}
              className="glass-panel glass-shimmer flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-all hover:border-brand/40 active:scale-[0.98]"
            >
              <Shield className="h-4 w-4 text-brand" /> Manage Wallets
            </button>
          </div>

          {onOpenDownload && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {[
                { label: 'Android APK', badge: 'Direct' },
                { label: 'Google Play', badge: 'Android' },
                { label: 'App Store', badge: 'iOS' },
              ].map((store) => (
                <button
                  key={store.label}
                  type="button"
                  onClick={onOpenDownload}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line/80 bg-bg-input/70 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:border-brand/50 hover:text-brand"
                >
                  <span>{store.label}</span>
                  <span className="rounded bg-bg-elevate px-1.5 py-0.5 text-[10px] text-muted">
                    {store.badge}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Crisp 3D glass mobile preview frame */}
        <div className="perspective-1200 relative flex justify-center md:justify-end">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-6 top-6 h-48 w-48 rounded-full bg-brand/15 blur-3xl"
          />
          <Glass3DTilt
            maxTilt={6}
            scaleOnHover={1.02}
            glare
            className="w-full max-w-[290px] rounded-[28px]"
            innerClassName="rounded-[28px] preserve-3d"
          >
            <div className="glass-panel-elevated preserve-3d relative w-full rounded-[28px] border-2 border-line/80 p-4 shadow-glass-lg">
              <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-line" />
              <div className="flex items-center justify-between">
                <CoinanceLogo
                  size="sm"
                  wordmarkSuffix="Mobile"
                  markClassName="shadow-sm"
                  wordmarkClassName="text-xs"
                />
                <span className="rounded-full border border-bull/30 bg-bull/10 px-2 py-0.5 text-[10px] font-semibold text-bull">
                  Live
                </span>
              </div>

              <div
                className="glass-panel glass-shimmer mt-3 rounded-xl p-3"
                style={{ transform: 'translateZ(14px)' }}
              >
                <div className="text-[10px] text-muted">Portfolio Snapshot</div>
                <div className="tabular mt-0.5 text-lg font-bold text-white">$70,000.00</div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <span className="rounded-lg bg-bull/15 py-1 text-center text-[10px] font-semibold text-bull">
                    Deposit
                  </span>
                  <span className="rounded-lg bg-brand/15 py-1 text-center text-[10px] font-semibold text-brand">
                    Transfer
                  </span>
                </div>
              </div>

              <div className="preserve-3d mt-3 space-y-1.5" style={{ transform: 'translateZ(10px)' }}>
                {PREVIEW_SYMS.map((sym) => {
                  const coin = COIN_BY_SYMBOL[sym];
                  const tp = prices[sym];
                  if (!coin) return null;
                  const price = tp?.price ?? coin.price;
                  const pct = tp?.changePct24h ?? coin.changePct24h;
                  const up = pct >= 0;
                  return (
                    <div
                      key={sym}
                      className="glass-panel glass-shimmer flex items-center justify-between rounded-xl px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <CoinIcon base={coin.base} size={22} />
                        <span className="text-xs font-semibold text-white">{coin.base}/USDT</span>
                      </div>
                      <div className="text-right">
                        <div className="tabular text-xs font-semibold text-white">${formatPrice(price)}</div>
                        <div className={`tabular text-[10px] font-semibold ${up ? 'text-bull' : 'text-bear'}`}>
                          {formatPct(pct)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Glass3DTilt>
        </div>
      </div>
    </section>
  );
}

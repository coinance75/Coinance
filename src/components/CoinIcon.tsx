import { memo } from 'react';

interface CoinIconProps {
  base: string;
  size?: number;
  className?: string;
}

const PALETTE: Record<string, string> = {
  BTC: '#F7931A',
  ETH: '#627EEA',
  SOL: '#14F195',
  BNB: '#F3BA2F',
  XRP: '#23292F',
  ADA: '#0033AD',
  DOGE: '#C2A633',
  PEPE: '#4CA64C',
  SHIB: '#F00500',
  WIF: '#9C7A54',
  FET: '#1E1E1E',
  RENDER: '#C83838',
  TAO: '#1E1E1E',
  GRT: '#0052FF',
  AVAX: '#E84142',
  LINK: '#2A5ADA',
  DOT: '#552BBF',
  MATIC: '#8247E5',
  LTC: '#345D9D',
  NEAR: '#00C08B',
  ARB: '#28A0F0',
  OP: '#C83838',
  APT: '#1E1E1E',
  INJ: '#00D2FF',
  TRX: '#FF060A',
  WBTC: '#F7931A',
  SUI: '#4DA2FF',
  XAU: '#D97706',
  XAG: '#64748B',
  XPT: '#475569',
  WTI: '#334155',
  BRENT: '#1E293B',
  NATGAS: '#0369A1',
  COPPER: '#B45309',
  EUR: '#1D4ED8',
  GBP: '#4F46E5',
  USD: '#059669',
  CHF: '#B91C1C',
  CAD: '#C81E1E',
  AUD: '#0D9488',
  NZD: '#0284C7',
  JPY: '#DC2626',
  INR: '#EA580C',
  USDT: '#26A17B',
  USDC: '#2775CA',
};

function hashColor(base: string): string {
  let h = 0;
  for (let i = 0; i < base.length; i++) h = (h * 31 + base.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue}, 45%, 32%)`;
}

export const CoinIcon = memo(function CoinIcon({ base, size = 32, className }: CoinIconProps) {
  const bg = PALETTE[base] ?? hashColor(base);
  const label = base.length <= 4 ? base : base.slice(0, 4);
  return (
    <div
      data-force-white="true"
      className={`flex items-center justify-center rounded-full font-semibold text-white shrink-0 ${className ?? ''}`}
      style={{ width: size, height: size, backgroundColor: bg, fontSize: size * 0.34 }}
    >
      <span style={{ letterSpacing: '-0.02em', textShadow: '0 1px 2px rgba(10,11,13,0.45)' }}>{label}</span>
    </div>
  );
});

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  DollarSign,
  TrendingUp,
  Coins,
  Receipt,
  Clock,
  Users as UsersIcon,
  AlertTriangle,
  Activity,
} from 'lucide-react';
import { useAdmin } from '@/context/AdminContext';
import { formatCompact } from '@/utils/format';

interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  icon: typeof DollarSign;
  accent: string;
  glow?: string;
}

function KpiCard({ label, value, sublabel, icon: Icon, accent, glow }: KpiCardProps) {
  return (
    <motion.div
      whileHover={{ y: -2, transition: { duration: 0.15 } }}
      className={`glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl transition-shadow hover:shadow-lg ${glow ?? ''}`}
    >
      {/* Subtle hairline top accent */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">{label}</span>
        <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="tabular tabular-nums mt-2 font-display text-2xl font-bold">{value}</div>
      {sublabel && <div className="mt-1 text-[11px] text-muted">{sublabel}</div>}
    </motion.div>
  );
}

function TrendChart({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const w = 100;
  const h = 100;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x},${y}`;
    })
    .join(' ');

  const areaPoints = `0,${h} ${points} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full">
      <defs>
        <linearGradient id={`area-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#area-${color.replace('#', '')})`} />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AdminOverview() {
  const { stats, trendHistory, actions, loading } = useAdmin();
  const [trendRange, setTrendRange] = useState<'7D' | '30D'>('7D');

  const trendData = useMemo(() => {
    const sliceCount = trendRange === '7D' ? 7 : 30;
    const windowRows = trendHistory.slice(-sliceCount);
    const revenue = windowRows.map((d) => d.revenue);
    const volume = windowRows.map((d) => d.volume);
    return {
      revenue,
      volume,
      revenueSum: revenue.reduce((s, v) => s + v, 0),
      volumeSum: volume.reduce((s, v) => s + v, 0),
    };
  }, [trendRange, trendHistory]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-sm text-muted">Loading platform data…</div>
      </div>
    );
  }

  const recentAlerts = actions.slice(0, 8);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-xl font-bold tracking-tight">Executive Overview</h1>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Platform TVL"
          value={`$${formatCompact(stats.totalTvl)}`}
          sublabel="Total locked value"
          icon={DollarSign}
          accent="bg-brand/15 text-brand"
          glow="hover:shadow-brand/10"
        />
        <KpiCard
          label="Spot Vol 24h"
          value={`$${formatCompact(stats.spotVolume24h)}`}
          sublabel="24h spot trading"
          icon={TrendingUp}
          accent="bg-bull/15 text-bull"
        />
        <KpiCard
          label="Futures Vol 24h"
          value={`$${formatCompact(stats.futuresVolume24h)}`}
          sublabel="24h futures trading"
          icon={Coins}
          accent="bg-bull/15 text-bull"
        />
        <KpiCard
          label="Fee Revenue"
          value={`$${formatCompact(stats.totalFeeRevenue)}`}
          sublabel="Total collected fees"
          icon={Receipt}
          accent="bg-brand/15 text-brand"
          glow="hover:shadow-brand/10"
        />
        <KpiCard
          label="Pending Withdrawals"
          value={String(stats.pendingWithdrawalsCount)}
          sublabel="Awaiting approval"
          icon={Clock}
          accent={stats.pendingWithdrawalsCount > 0 ? 'bg-bear/15 text-bear' : 'bg-bg-input text-muted'}
        />
        <KpiCard
          label="Active Users"
          value={String(stats.activeUsers)}
          sublabel={`of ${stats.totalUsers} total`}
          icon={UsersIcon}
          accent="bg-brand/15 text-brand"
        />
      </div>

      {/* Revenue & Volume trend */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold tracking-tight">Revenue & Volume Trend</h2>
          <div className="flex gap-1 rounded-lg border border-line/60 bg-bg-input/60 p-0.5">
            {(['7D', '30D'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setTrendRange(r)}
                data-force-white={trendRange === r ? 'true' : undefined}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-all ${
                  trendRange === r
                    ? 'bg-brand text-white shadow-[0_0_8px_rgba(251,85,119,0.4)]'
                    : 'text-muted hover:text-brand'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-brand shadow-[0_0_6px_rgba(251,85,119,0.6)]" />
                <span className="text-xs text-muted">Fee Revenue ({trendRange})</span>
              </div>
              <span className="tabular tabular-nums text-xs font-semibold text-brand">${formatCompact(trendData.revenueSum)}</span>
            </div>
            <div className="h-32 overflow-hidden rounded-xl border border-line/40 bg-bg-input/40 p-2">
              <TrendChart data={trendData.revenue} color="#FB5577" />
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-bull" />
                <span className="text-xs text-muted">Trading Volume ({trendRange})</span>
              </div>
              <span className="tabular tabular-nums text-xs font-semibold text-bull">${formatCompact(trendData.volumeSum)}</span>
            </div>
            <div className="h-32 overflow-hidden rounded-xl border border-line/40 bg-bg-input/40 p-2">
              <TrendChart data={trendData.volume} color="#0ECB81" />
            </div>
          </div>
        </div>
      </div>

      {/* Recent system alerts / admin actions */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
        <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-semibold tracking-tight">
          <AlertTriangle className="h-4 w-4 text-brand" />
          Recent System Activity
        </h2>
        {recentAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-muted">
            <Activity className="mb-2 h-6 w-6" />
            <span className="text-xs">No admin actions recorded yet</span>
          </div>
        ) : (
          <div className="space-y-2">
            {recentAlerts.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-line/40 bg-bg-input/30 px-3 py-2.5 transition-colors hover:bg-bg-hover/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded-md bg-brand/15 px-2 py-0.5 text-[10px] font-semibold text-brand">
                      {a.action}
                    </span>
                    <span className="truncate text-xs">{a.reason}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted">
                    {new Date(a.createdAt).toLocaleString()}
                    {a.amount != null && ` · $${formatCompact(a.amount)}`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

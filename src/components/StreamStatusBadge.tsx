import { memo, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import { useForceBookResync, useStreamTelemetry } from '@/hooks/useMarketStore';
import type { BookSyncState, FeedSourceMode, StreamStatus } from '@/realtime/types';
import { formatPrice } from '@/utils/format';

export interface StreamStatusBadgeProps {
  className?: string;
  compact?: boolean;
}

function getStatusMeta(status: StreamStatus, sourceMode: FeedSourceMode) {
  const modeLabel =
    sourceMode === 'ws-live'
      ? 'Live WS'
      : sourceMode === 'hybrid'
        ? 'Hybrid'
        : 'Worker Sim';

  if (status === 'reconnecting') {
    return {
      label: 'Reconnecting',
      dotClass: 'bg-rose-500',
      pingClass: 'bg-rose-400',
      textClass: 'text-rose-400',
      pillClass: 'border-rose-500/35 bg-rose-500/10',
    };
  }
  if (status === 'delayed') {
    return {
      label: modeLabel,
      dotClass: 'bg-amber-400',
      pingClass: 'bg-amber-400',
      textClass: 'text-amber-400',
      pillClass: 'border-amber-400/35 bg-amber-400/10',
    };
  }
  return {
    label: modeLabel,
    dotClass: 'bg-emerald-500',
    pingClass: 'bg-emerald-400',
    textClass: 'text-emerald-500 dark:text-emerald-400',
    pillClass: 'border-emerald-500/30 bg-emerald-500/10',
  };
}

function getBookSyncStyle(syncState: BookSyncState): {
  label: string;
  cls: string;
} {
  switch (syncState) {
    case 'synced':
      return {
        label: 'Synced',
        cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400',
      };
    case 'syncing':
    case 'resyncing':
      return {
        label: syncState === 'resyncing' ? 'Resyncing' : 'Syncing',
        cls: 'border-amber-400/35 bg-amber-400/10 text-amber-400',
      };
    case 'simulated':
      return {
        label: 'Simulated',
        cls: 'border-cyan/30 bg-cyan/10 text-cyan-500 dark:text-cyan-300',
      };
    default:
      return {
        label: 'Idle',
        cls: 'border-line bg-bg-elevate text-muted',
      };
  }
}

/**
 * Compact OKX-style stream telemetry badge showing connection health,
 * latency, clock offset, upstream price integrity, and order book sequence sync.
 */
export const StreamStatusBadge = memo(function StreamStatusBadge({
  className,
  compact = false,
}: StreamStatusBadgeProps) {
  const telemetry = useStreamTelemetry();
  const forceBookResync = useForceBookResync();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const meta = getStatusMeta(telemetry.status, telemetry.sourceMode);
  const syncBadge = getBookSyncStyle(telemetry.bookSyncState);
  const latencyText =
    telemetry.latencyMs > 0 ? `${Math.round(telemetry.latencyMs)}ms` : '—';
  const isResyncing =
    telemetry.bookSyncState === 'syncing' ||
    telemetry.bookSyncState === 'resyncing';

  return (
    <div ref={rootRef} className={`relative inline-flex ${className ?? ''}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Stream telemetry and sequence sync details"
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors hover:brightness-110 ${meta.pillClass}`}
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${meta.pingClass}`}
          />
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${meta.dotClass}`}
          />
        </span>

        <span className={meta.textClass}>{meta.label}</span>

        {!compact && (
          <span className="tabular tabular-nums text-muted">{latencyText}</span>
        )}

        <ChevronDown
          className={`h-3 w-3 text-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="okx-panel-elevated absolute right-0 top-full z-50 mt-1.5 w-72 rounded-xl p-3 text-[11px]">
          {/* Header */}
          <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2">
            <div className="flex items-center gap-1.5">
              <Activity className={`h-3.5 w-3.5 ${meta.textClass}`} />
              <span className="font-display text-xs font-bold text-white">
                Stream Telemetry
              </span>
            </div>
            <span className="tabular tabular-nums rounded border border-line bg-bg-elevate px-1.5 py-0.5 text-[10px] font-semibold text-muted">
              {telemetry.activeSymbol || '—'}
            </span>
          </div>

          {/* Connection & Worker rows */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-muted">Feed Mode</span>
              <span className={`font-semibold ${meta.textClass}`}>
                {meta.label}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Latency / Clock Offset</span>
              <span className="tabular tabular-nums font-medium text-white">
                {latencyText} ·{' '}
                {telemetry.clockOffsetMs >= 0 ? '+' : ''}
                {Math.round(telemetry.clockOffsetMs)}ms
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Worker Thread</span>
              <span
                className={`font-semibold ${
                  telemetry.workerActive
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {telemetry.workerActive ? 'Web Worker Active' : 'Main Fallback'}
              </span>
            </div>
            {telemetry.reconnectCount > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-muted">Reconnects</span>
                <span className="tabular tabular-nums font-medium text-amber-400">
                  {telemetry.reconnectCount}
                </span>
              </div>
            )}
          </div>

          {/* Upstream integrity */}
          <div className="my-2.5 rounded-lg border border-line/80 bg-bg-elevate/60 p-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Price Integrity
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                  telemetry.integrityOk
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : 'text-amber-400'
                }`}
              >
                {telemetry.integrityOk ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" /> Drift Alert
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Upstream</span>
              <span className="tabular tabular-nums font-medium text-white">
                {telemetry.upstreamPrice > 0
                  ? formatPrice(telemetry.upstreamPrice, telemetry.activeSymbol)
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Displayed</span>
              <span className="tabular tabular-nums font-medium text-white">
                {telemetry.displayedPrice > 0
                  ? formatPrice(telemetry.displayedPrice, telemetry.activeSymbol)
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Drift</span>
              <span
                className={`tabular tabular-nums font-semibold ${
                  telemetry.integrityOk ? 'text-muted' : 'text-amber-400'
                }`}
              >
                {telemetry.upstreamDriftPct.toFixed(4)}%
              </span>
            </div>
          </div>

          {/* Order book sequence sync */}
          <div className="space-y-1.5 border-t border-line pt-2">
            <div className="flex items-center justify-between">
              <span className="text-muted">Book Sync</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${syncBadge.cls}`}
              >
                {syncBadge.label}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Sequence ID</span>
              <span className="tabular tabular-nums font-medium text-white">
                {telemetry.bookSeqId > 0
                  ? `#${telemetry.bookSeqId.toLocaleString('en-US')}`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Gaps / Resyncs</span>
              <span className="tabular tabular-nums font-medium text-white">
                <span
                  className={
                    telemetry.gapsDetected > 0 ? 'text-amber-400' : 'text-white'
                  }
                >
                  {telemetry.gapsDetected}
                </span>{' '}
                / {telemetry.resyncCount}
              </span>
            </div>
          </div>

          {/* Force Resync trigger */}
          <button
            type="button"
            onClick={() => forceBookResync(telemetry.activeSymbol || undefined)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-bg-elevate px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-brand/50 hover:bg-bg-hover"
          >
            <RefreshCw
              className={`h-3 w-3 ${isResyncing ? 'animate-spin text-amber-400' : ''}`}
            />
            Force Resync
          </button>
        </div>
      )}
    </div>
  );
});

import { useMemo, useState } from 'react';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Search,
  Scale,
  TrendingUp,
  Receipt,
  ArrowUpRight,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { LedgerAccountHead, LedgerEntry, LedgerEventType } from '@/types';
import { useAdmin } from '@/context/AdminContext';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import { formatCompact } from '@/utils/format';

const ACCOUNT_LABELS: Record<LedgerAccountHead, string> = {
  user_liability: 'User Liabilities',
  fee_revenue: 'Fee Revenue',
  hot_wallet: 'Hot Wallet Reserves',
  cold_wallet: 'Cold Wallet Reserves',
  tds_payable: 'TDS Payable',
  tax_gst_payable: 'Tax/GST Payable',
  insurance_fund: 'Insurance Fund',
  withdrawal_fee: 'Withdrawal Fee',
};

const ACCOUNT_BADGES: Record<LedgerAccountHead, string> = {
  user_liability: 'bg-bg-input text-muted border border-line/60',
  fee_revenue: 'bg-bull/12 text-bull border border-bull/25',
  hot_wallet: 'bg-cyan/12 text-cyan-500 dark:text-cyan border border-cyan/25',
  cold_wallet: 'bg-cyan/15 text-cyan-500 dark:text-cyan border border-cyan/35',
  tds_payable: 'bg-brand/12 text-brand border border-brand/25',
  tax_gst_payable: 'bg-brand/15 text-brand border border-brand/35',
  insurance_fund: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25',
  withdrawal_fee: 'bg-bull/10 text-bull border border-bull/20',
};

const EVENT_LABELS: Record<LedgerEventType, string> = {
  spot_trade_fee: 'Spot Trade Fee',
  futures_funding_fee: 'Futures Funding Fee',
  futures_fee: 'Futures Fee',
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  withdrawal_fee: 'Withdrawal Fee',
  manual_adjustment: 'Manual Adjustment',
  liquidation: 'Liquidation',
  transfer: 'Transfer',
  tds_deduction: 'TDS Deduction',
  tax_gst_accrual: 'Tax/GST Accrual',
  cold_wallet_sweep: 'Cold Wallet Sweep',
  p2p_fee: 'P2P Escrow Fee',
  card_onramp_fee: 'Card On-Ramp Fee',
};

function csvEscape(val: string | number | null): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function xmlEscape(val: string | number | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportCsv(entries: LedgerEntry[]): void {
  const headers = [
    'Entry ID',
    'Date',
    'User Email',
    'Account Head',
    'Event Type',
    'Symbol',
    'Debit',
    'Credit',
    'Running Balance',
  ];
  const rows = entries.map((e) => [
    e.entryId,
    new Date(e.createdAt).toISOString(),
    e.userEmail ?? '',
    ACCOUNT_LABELS[e.accountHead],
    EVENT_LABELS[e.eventType],
    e.symbol ?? '',
    e.debit.toFixed(2),
    e.credit.toFixed(2),
    (e.runningBalance ?? 0).toFixed(2),
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `coinance-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

function exportExcel(entries: LedgerEntry[]): void {
  const headerCells = [
    'Entry ID',
    'Timestamp (UTC)',
    'User Email',
    'Account Head',
    'Event Type',
    'Pair / Asset',
    'Debit (USD)',
    'Credit (USD)',
    'Running Balance (USD)',
  ]
    .map((h) => `<th style="background:#181A20;color:#FFFFFF;font-weight:bold;padding:6px 10px;">${xmlEscape(h)}</th>`)
    .join('');

  const bodyRows = entries
    .map(
      (e) =>
        `<tr>` +
        `<td>${xmlEscape(e.entryId)}</td>` +
        `<td>${xmlEscape(new Date(e.createdAt).toISOString())}</td>` +
        `<td>${xmlEscape(e.userEmail ?? 'System Treasury')}</td>` +
        `<td>${xmlEscape(ACCOUNT_LABELS[e.accountHead])}</td>` +
        `<td>${xmlEscape(EVENT_LABELS[e.eventType])}</td>` +
        `<td>${xmlEscape(e.symbol ?? '—')}</td>` +
        `<td style="mso-number-format:'0.00'">${e.debit.toFixed(2)}</td>` +
        `<td style="mso-number-format:'0.00'">${e.credit.toFixed(2)}</td>` +
        `<td style="mso-number-format:'0.00'">${(e.runningBalance ?? 0).toFixed(2)}</td>` +
        `</tr>`,
    )
    .join('');

  const html =
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">` +
    `<head><meta charset="utf-8" /></head>` +
    `<body><table border="1"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></body></html>`;

  triggerDownload(
    new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    `coinance-ledger-${new Date().toISOString().slice(0, 10)}.xls`,
  );
}

function exportJson(entries: LedgerEntry[]): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    platform: 'Coinance Exchange Treasury',
    entryCount: entries.length,
    entries: entries.map((e) => ({
      ...e,
      accountLabel: ACCOUNT_LABELS[e.accountHead],
      eventLabel: EVENT_LABELS[e.eventType],
    })),
  };
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
    `coinance-ledger-${new Date().toISOString().slice(0, 10)}.json`,
  );
}

export interface AdminAccountingProps {
  onNavigateToTaxSuite?: (subTab?: 'tds' | 'tax' | 'invoices') => void;
}

export function AdminAccounting({ onNavigateToTaxSuite }: AdminAccountingProps) {
  const { ledger, balanceSheet, feeBreakdown, loading } = useAdmin();
  const [search, setSearch] = useState('');
  const [headFilter, setHeadFilter] = useState<'all' | LedgerAccountHead>('all');
  const [eventFilter, setEventFilter] = useState<'all' | LedgerEventType>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filtered = useMemo(() => {
    return ledger.filter((e) => {
      if (headFilter !== 'all' && e.accountHead !== headFilter) return false;
      if (eventFilter !== 'all' && e.eventType !== eventFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !e.userEmail?.toLowerCase().includes(q) &&
          !e.entryId.toLowerCase().includes(q) &&
          !e.symbol?.toLowerCase().includes(q) &&
          !ACCOUNT_LABELS[e.accountHead].toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (dateFrom && new Date(e.createdAt) < new Date(dateFrom)) return false;
      if (dateTo && new Date(e.createdAt) > new Date(dateTo + 'T23:59:59')) return false;
      return true;
    });
  }, [ledger, headFilter, eventFilter, search, dateFrom, dateTo]);

  // Compute per-account running balance (prefer DB trigger runningBalance; fallback per accountHead)
  const withRunning = useMemo(() => {
    const runningByHead = new Map<LedgerAccountHead, number>();
    return [...filtered]
      .reverse()
      .map((e) => {
        const isAssetHead = e.accountHead === 'hot_wallet' || e.accountHead === 'cold_wallet';
        const delta = isAssetHead ? e.debit - e.credit : e.credit - e.debit;
        const next = (runningByHead.get(e.accountHead) ?? 0) + delta;
        runningByHead.set(e.accountHead, next);
        return { ...e, runningBalance: e.runningBalance ?? next };
      })
      .reverse();
  }, [filtered]);

  const filteredTotals = useMemo(() => {
    return withRunning.reduce(
      (acc, e) => ({
        debit: acc.debit + e.debit,
        credit: acc.credit + e.credit,
      }),
      { debit: 0, credit: 0 },
    );
  }, [withRunning]);

  const hasActiveFilters = Boolean(
    search || headFilter !== 'all' || eventFilter !== 'all' || dateFrom || dateTo,
  );

  const resetFilters = () => {
    setSearch('');
    setHeadFilter('all');
    setEventFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">Loading accounting data…</div>
    );
  }

  const absDiscrepancy = Math.abs(balanceSheet.discrepancy);
  const discrepancyClass =
    absDiscrepancy < 0.01 ? 'text-bull' : absDiscrepancy < 100 ? 'text-brand' : 'text-bear';
  const reconciled = absDiscrepancy < 0.01;
  const hotWalletReserves = balanceSheet.hotWalletReserves ?? balanceSheet.platformReserves;
  const coldWalletReserves = balanceSheet.coldWalletReserves ?? 0;
  const tdsPayableTotal = balanceSheet.tdsPayableTotal ?? 0;
  const taxGstPayableTotal = balanceSheet.taxGstPayableTotal ?? 0;
  const insuranceFundTotal = balanceSheet.insuranceFundTotal ?? 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Header + quick Tax & Invoicing suite jump links */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">Accounting & Double-Entry Ledger</h1>
          <p className="mt-0.5 text-xs text-muted">
            Real-time multi-head trial balance, custody reserve split, and tax liability reconciliation
          </p>
        </div>

        {onNavigateToTaxSuite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateToTaxSuite('tds')}
              className="glass-panel flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-brand transition-all hover:border-brand/40 hover:shadow-glow-brand"
            >
              <span>TDS 194S Ledger</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTaxSuite('tax')}
              className="glass-panel flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-cyan-500 dark:text-cyan transition-all hover:border-cyan/40 hover:shadow-glow-cyan"
            >
              <span>GST / Tax Summary</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTaxSuite('invoices')}
              data-force-white="true"
              className="flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-glow-brand transition-all hover:bg-brand-400"
            >
              <span>Invoice Generator</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Balance sheet / reconciliation — 3 institutional 3D glass cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Balance Sheet & Reserves */}
        <Glass3DTilt maxTilt={4} scaleOnHover={1.01} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative h-full overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-brand" />
                <h2 className="font-display text-sm font-semibold tracking-tight">Balance Sheet & Reserves</h2>
              </div>
              <span className="rounded-full bg-bull/15 px-2 py-0.5 text-[10px] font-semibold text-bull">
                Proof of Reserves
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted">User Liabilities</span>
                <span className="tabular tabular-nums font-semibold">${formatCompact(balanceSheet.userLiabilities)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Hot Wallet Reserves</span>
                <span className="tabular tabular-nums font-semibold text-cyan-500 dark:text-cyan">
                  ${formatCompact(hotWalletReserves)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Cold Wallet Reserves</span>
                <span className="tabular tabular-nums font-semibold text-cyan-500 dark:text-cyan">
                  ${formatCompact(coldWalletReserves)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-line/60 pt-2">
                <span className="text-muted">Total Platform Reserves</span>
                <span className="tabular tabular-nums font-bold">${formatCompact(balanceSheet.platformReserves)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Trial Balance Discrepancy</span>
                <span className={`tabular tabular-nums font-bold ${discrepancyClass}`}>
                  ${absDiscrepancy.toFixed(2)}
                </span>
              </div>
            </div>
            {/* Trial balance reconciliation banner */}
            <div
              className={`mt-4 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-semibold ${
                reconciled
                  ? 'bg-bull/15 text-bull ring-1 ring-bull/25'
                  : 'bg-bear/15 text-bear ring-1 ring-bear/25'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {reconciled ? 'Reconciled — 0.00 discrepancy' : 'Discrepancy detected'}
            </div>
          </div>
        </Glass3DTilt>

        {/* Fee Revenue & Statutory Tax Liabilities */}
        <Glass3DTilt maxTilt={4} scaleOnHover={1.01} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative h-full overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-brand" />
                <h2 className="font-display text-sm font-semibold tracking-tight">Revenue & Statutory Payables</h2>
              </div>
              <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-semibold text-brand">
                8 Heads
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted">Trading Fee Revenue</span>
                <span className="tabular tabular-nums font-semibold">${formatCompact(balanceSheet.feeRevenueTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Withdrawal Fees</span>
                <span className="tabular tabular-nums font-semibold">${formatCompact(balanceSheet.withdrawalFeeTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">TDS Payable (u/s 194S/J)</span>
                <span className="tabular tabular-nums font-semibold text-brand">${formatCompact(tdsPayableTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Tax / GST Payable</span>
                <span className="tabular tabular-nums font-semibold text-brand">${formatCompact(taxGstPayableTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Insurance Fund Reserve</span>
                <span className="tabular tabular-nums font-semibold">${formatCompact(insuranceFundTotal)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-line/60 pt-2">
                <span className="text-muted">Gross Fee Revenue</span>
                <span className="tabular tabular-nums font-bold text-brand">
                  ${formatCompact(balanceSheet.feeRevenueTotal + balanceSheet.withdrawalFeeTotal)}
                </span>
              </div>
            </div>
          </div>
        </Glass3DTilt>

        {/* Fee breakdown by pair */}
        <Glass3DTilt maxTilt={4} scaleOnHover={1.01} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative h-full overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan/40 to-brand/35" />
            <div className="mb-4 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-brand" />
              <h2 className="font-display text-sm font-semibold tracking-tight">Fee Breakdown by Pair</h2>
            </div>
            {feeBreakdown.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-muted">No fee data yet</div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {feeBreakdown.slice(0, 6).map((f) => (
                  <div key={f.label} className="flex items-center justify-between gap-3">
                    <span className="w-20 shrink-0 font-medium text-muted">{f.label}</span>
                    <div className="flex flex-1 items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-input">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand to-cyan transition-all"
                          style={{
                            width: `${Math.min(100, (f.amount / (feeBreakdown[0]?.amount || 1)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="tabular tabular-nums w-16 shrink-0 text-right font-semibold">
                        ${formatCompact(f.amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Glass3DTilt>
      </div>

      {/* General Ledger table */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-cyan/35" />

        {/* Ledger header + CSV / Excel (.xls) / JSON exports */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold tracking-tight">Double-Entry General Ledger</h2>
            <span className="tabular tabular-nums rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-semibold text-brand">
              {withRunning.length} entries
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => exportCsv(withRunning)}
              disabled={withRunning.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-brand/40 hover:bg-bg-hover hover:text-brand disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => exportExcel(withRunning)}
              disabled={withRunning.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-bull/40 hover:bg-bull/10 hover:text-bull disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel (.xls)
            </button>
            <button
              type="button"
              onClick={() => exportJson(withRunning)}
              disabled={withRunning.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-cyan/40 hover:bg-cyan/10 hover:text-cyan-500 dark:hover:text-cyan disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/40 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email, entry ID, pair…"
                className="h-8 w-48 rounded-xl border border-line/60 bg-bg-input/80 pl-8 pr-3 text-xs placeholder:text-muted focus:border-brand/60 focus:outline-none"
              />
            </div>
            <select
              value={headFilter}
              onChange={(e) => setHeadFilter(e.target.value as 'all' | LedgerAccountHead)}
              className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
            >
              <option value="all">All 8 Account Heads</option>
              {(Object.keys(ACCOUNT_LABELS) as LedgerAccountHead[]).map((h) => (
                <option key={h} value={h}>
                  {ACCOUNT_LABELS[h]}
                </option>
              ))}
            </select>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as 'all' | LedgerEventType)}
              className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
            >
              <option value="all">All Event Types</option>
              {(Object.keys(EVENT_LABELS) as LedgerEventType[]).map((ev) => (
                <option key={ev} value={ev}>
                  {EVENT_LABELS[ev]}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2 text-xs focus:border-brand/60 focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2 text-xs focus:border-brand/60 focus:outline-none"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="flex h-8 items-center gap-1 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs font-medium text-muted transition-colors hover:border-brand/40 hover:text-brand"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-muted">
              Filtered Debits:{' '}
              <strong className="tabular tabular-nums text-bear">${formatCompact(filteredTotals.debit)}</strong>
            </span>
            <span className="text-muted">
              Filtered Credits:{' '}
              <strong className="tabular tabular-nums text-bull">${formatCompact(filteredTotals.credit)}</strong>
            </span>
          </div>
        </div>

        <div className="thin-scroll max-h-[520px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-line/60 bg-bg-card/95 backdrop-blur-xl text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Entry ID</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Date</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Counterparty</th>
                <th className="px-4 py-2.5 font-medium">Account Head</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Event</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Pair</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-bear">Debit</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-bull">Credit</th>
                <th className="tabular tabular-nums hidden px-4 py-2.5 text-right font-medium lg:table-cell">
                  Running Bal
                </th>
              </tr>
            </thead>
            <tbody>
              {withRunning.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted">
                    No ledger entries match the current filters
                  </td>
                </tr>
              ) : (
                withRunning.map((e) => (
                  <tr key={e.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/35">
                    <td className="px-4 py-2.5 font-mono text-[10px] font-medium text-muted">
                      {e.entryId.slice(0, 16)}
                    </td>
                    <td className="tabular tabular-nums hidden px-4 py-2.5 text-muted md:table-cell">
                      {new Date(e.createdAt).toLocaleDateString()}
                    </td>
                    <td className="hidden px-4 py-2.5 lg:table-cell">
                      {e.userEmail ?? <span className="text-muted">Coinance Treasury</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${ACCOUNT_BADGES[e.accountHead]}`}
                      >
                        {ACCOUNT_LABELS[e.accountHead]}
                      </span>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted md:table-cell">
                      {EVENT_LABELS[e.eventType]}
                    </td>
                    <td className="hidden px-4 py-2.5 font-medium text-muted lg:table-cell">
                      {e.symbol ?? '—'}
                    </td>
                    <td className="tabular tabular-nums px-4 py-2.5 text-right">
                      {e.debit > 0 ? (
                        <span className="rounded-md bg-bear/12 px-1.5 py-0.5 font-semibold text-bear">
                          ${formatCompact(e.debit)}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="tabular tabular-nums px-4 py-2.5 text-right">
                      {e.credit > 0 ? (
                        <span className="rounded-md bg-bull/12 px-1.5 py-0.5 font-semibold text-bull">
                          ${formatCompact(e.credit)}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="tabular tabular-nums hidden px-4 py-2.5 text-right font-semibold lg:table-cell">
                      ${formatCompact(e.runningBalance ?? 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

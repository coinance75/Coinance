import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  Landmark,
  ReceiptText,
  Download,
  FileJson,
  Printer,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  X,
  ShieldCheck,
  Building2,
  Percent,
} from 'lucide-react';
import type {
  AdminInvoice,
  InvoiceLineItem,
  InvoiceStatus,
  InvoiceType,
  TaxJurisdictionMode,
  TaxPeriodFilter,
  TdsCategory,
  TdsFilingStatus,
  TdsRecord,
} from '@/types';
import { useAdmin } from '@/context/AdminContext';
import { CoinanceLogo } from '@/components/CoinanceLogo';
import Glass3DTilt from '@/components/ui/Glass3DTilt';
import { formatCompact } from '@/utils/format';

export type TaxSuiteSubTab = 'tds' | 'tax' | 'invoices';

const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  tax_invoice: 'Tax Invoice',
  fee_invoice: 'Fee Invoice',
  settlement_note: 'Settlement Note',
  commission_bill: 'Commission Bill',
};

const INVOICE_STATUS_PILLS: Record<InvoiceStatus, string> = {
  paid: 'bg-bull/15 text-bull border border-bull/25',
  pending: 'bg-brand/15 text-brand border border-brand/25',
  issued: 'bg-cyan/15 text-cyan-500 dark:text-cyan border border-cyan/25',
};

const TDS_STATUS_PILLS: Record<TdsFilingStatus, string> = {
  filed: 'bg-bull/15 text-bull border border-bull/25',
  deposited: 'bg-cyan/15 text-cyan-500 dark:text-cyan border border-cyan/25',
  pending: 'bg-brand/15 text-brand border border-brand/25',
};

const TDS_CATEGORY_LABELS: Record<TdsCategory, string> = {
  vda_194s: 'VDA Transfer (u/s 194S)',
  vendor_194j: 'Tech / Audit Vendor (u/s 194J)',
  affiliate_194h: 'Affiliate / Broker (u/s 194H)',
};

const PERIOD_LABELS: Record<TaxPeriodFilter, string> = {
  this_month: 'This Month (Nov 2026)',
  last_quarter: 'Last Quarter (Q3 2026)',
  fy_2026_27: 'FY 2026-27',
  all: 'All Periods',
};

function csvEscape(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(headers: string[], rows: (string | number | null | undefined)[][], filename: string): void {
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}

function downloadJson(data: unknown, filename: string): void {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
}

function formatMoney(amount: number, currency: 'USD' | 'INR' | 'USDT' = 'USD'): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (currency === 'INR') return `₹${formatted}`;
  if (currency === 'USDT') return `${formatted} USDT`;
  return `$${formatted}`;
}

/* ───────────── Challan Update Modal ───────────── */

function ChallanModal({
  record,
  onClose,
  onSave,
}: {
  record: TdsRecord | null;
  onClose: () => void;
  onSave: (id: string, status: TdsFilingStatus, challanRef: string | null, bsrCode: string | null) => void;
}) {
  const [status, setStatus] = useState<TdsFilingStatus>('deposited');
  const [challanRef, setChallanRef] = useState('');
  const [bsrCode, setBsrCode] = useState('');

  useEffect(() => {
    if (record) {
      setStatus(record.filingStatus === 'pending' ? 'deposited' : record.filingStatus);
      setChallanRef(record.challanRef ?? `CHL-281-2026-${Math.floor(10000 + Math.random() * 89999)}`);
      setBsrCode(record.bsrCode ?? '0210492');
    }
  }, [record]);

  if (!record) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 print:hidden">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          className="glass-panel-elevated relative w-full max-w-md overflow-hidden rounded-2xl backdrop-blur-2xl"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-cyan/40" />
          <div className="flex items-center justify-between border-b border-line/60 px-5 py-4">
            <h3 className="font-display text-sm font-semibold tracking-tight">
              TDS Challan & Filing Tracker — {record.certificateNo}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-muted transition-colors hover:bg-bg-hover hover:text-brand"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-4 p-5 text-xs">
            <div className="rounded-xl border border-line/50 bg-bg-input/60 p-3 space-y-1">
              <div className="flex justify-between">
                <span className="text-muted">Deductee</span>
                <span className="font-semibold">{record.deducteeName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">PAN / Tax ID</span>
                <span className="font-mono font-semibold">{record.panOrTaxId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Section</span>
                <span className="font-semibold text-brand">u/s {record.sectionCode}</span>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-muted">Filing Stage</label>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line/60 bg-bg-input/60 p-1">
                {(['pending', 'deposited', 'filed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    data-force-white={status === st ? 'true' : undefined}
                    className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition-all ${
                      status === st ? 'bg-brand text-white shadow-glow-brand' : 'text-muted hover:text-brand'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-muted">Challan No. (ITNS 281)</label>
                <input
                  value={challanRef}
                  onChange={(e) => setChallanRef(e.target.value)}
                  placeholder="CHL-281-2026-..."
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input px-3 font-mono text-xs focus:border-brand/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted">BSR Code</label>
                <input
                  value={bsrCode}
                  onChange={(e) => setBsrCode(e.target.value)}
                  placeholder="0210492"
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input px-3 font-mono text-xs focus:border-brand/60 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              data-force-white="true"
              onClick={() => {
                onSave(record.id, status, status === 'pending' ? null : challanRef.trim() || null, bsrCode.trim() || null);
                onClose();
              }}
              className="w-full rounded-xl bg-brand py-2.5 text-xs font-semibold text-white shadow-glow-brand transition-all hover:bg-brand-400"
            >
              Save Filing Status
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

/* ───────────── TDS Certificate / Statement Modal ───────────── */

function TdsCertificateModal({
  record,
  effectiveRatePct,
  fxInr,
  onClose,
}: {
  record: TdsRecord | null;
  effectiveRatePct: number;
  fxInr: number;
  onClose: () => void;
}) {
  if (!record) return null;

  const grossInr = Math.round(record.grossAmountUsd * fxInr);
  const tdsUsd = (record.grossAmountUsd * effectiveRatePct) / 100;
  const tdsInr = Math.round(tdsUsd * fxInr);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm print:hidden"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          className="glass-panel-elevated relative w-full max-w-2xl overflow-hidden rounded-2xl backdrop-blur-2xl print:max-w-none print:border print:border-slate-300 print:bg-white print:text-slate-900 print:shadow-none"
        >
          <div className="flex items-center justify-between border-b border-line/60 px-6 py-4 print:hidden">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand" />
              <h3 className="font-display text-sm font-semibold">TDS Deduction Statement & Certificate (Form 16A / 26QE)</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-force-white="true"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-glow-brand hover:bg-brand-400"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-muted hover:bg-bg-hover hover:text-brand"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-5 p-6 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line/60 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <CoinanceLogo size="sm" showWordmark={false} />
                  <span className="font-display text-base font-bold">Coinance Digital Technologies Pvt. Ltd.</span>
                </div>
                <p className="mt-1 text-muted">TAN: MUMD94821G · GSTIN: 27AAACN8821K1Z4</p>
                <p className="text-muted">Bandra Kurla Complex, Mumbai 400051, India</p>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold text-brand">{record.certificateNo}</div>
                <div className="mt-0.5 text-muted">Assessment Period: {record.period}</div>
                <div className="mt-1 inline-flex rounded-full bg-brand/12 px-2.5 py-0.5 text-[10px] font-semibold text-brand">
                  Section {record.sectionCode} · Income Tax Act, 1961
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-line/60 bg-bg-input/50 p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Deductee Details</div>
                <div className="text-sm font-semibold">{record.deducteeName}</div>
                <div className="text-muted">{record.deducteeEmail}</div>
                <div className="font-mono">PAN / Tax ID: {record.panOrTaxId}</div>
              </div>
              <div className="rounded-xl border border-line/60 bg-bg-input/50 p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Challan & Deposit Status</div>
                <div className="font-semibold capitalize">Status: {record.filingStatus}</div>
                <div className="font-mono text-muted">Challan: {record.challanRef ?? 'Awaiting Deposit'}</div>
                <div className="font-mono text-muted">BSR Code: {record.bsrCode ?? '—'}</div>
              </div>
            </div>

            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line/60 text-muted">
                  <th className="py-2 font-medium">Nature of Payment</th>
                  <th className="py-2 font-medium">Asset / Pair</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">Gross Value (USD)</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">Gross Value (INR)</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">TDS Rate</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">TDS Deducted (INR)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line/40">
                  <td className="py-2.5 font-medium">{TDS_CATEGORY_LABELS[record.category]}</td>
                  <td className="py-2.5">{record.symbol}</td>
                  <td className="tabular tabular-nums py-2.5 text-right">{formatMoney(record.grossAmountUsd, 'USD')}</td>
                  <td className="tabular tabular-nums py-2.5 text-right">{formatMoney(grossInr, 'INR')}</td>
                  <td className="tabular tabular-nums py-2.5 text-right">{effectiveRatePct.toFixed(2)}%</td>
                  <td className="tabular tabular-nums py-2.5 text-right font-bold text-brand">
                    {formatMoney(tdsInr, 'INR')}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="flex items-center justify-between border-t border-line/60 pt-3 text-[11px] text-muted">
              <span>Computed at reference FX 1 USD = ₹{fxInr.toFixed(2)}</span>
              <span>Authorized Signatory — Coinance Tax Compliance Desk</span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

/* ───────────── Sub-Tab 1: TDS Ledger ───────────── */

function TdsLedgerTab() {
  const { tdsRecords, updateTdsRecordStatus } = useAdmin();
  const [rate194S, setRate194S] = useState(1.0);
  const [rate194J, setRate194J] = useState(10.0);
  const [rate194H, setRate194H] = useState(5.0);
  const [fxInr, setFxInr] = useState(84.5);
  const [thresholdMode, setThresholdMode] = useState<10000 | 50000>(10000);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TdsCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TdsFilingStatus>('all');
  const [challanTarget, setChallanTarget] = useState<TdsRecord | null>(null);
  const [certTarget, setCertTarget] = useState<TdsRecord | null>(null);

  const computedRecords = useMemo(() => {
    const resolveRate = (cat: TdsCategory): number => {
      if (cat === 'vda_194s') return rate194S;
      if (cat === 'vendor_194j') return rate194J;
      return rate194H;
    };

    return tdsRecords.map((r) => {
      const rate = resolveRate(r.category);
      const grossInr = r.grossAmountUsd * fxInr;
      const tdsUsd = (r.grossAmountUsd * rate) / 100;
      const tdsInr = grossInr * (rate / 100);
      const effectiveThreshold = r.category === 'vda_194s' ? thresholdMode : r.thresholdInr;
      return {
        ...r,
        effectiveRate: rate,
        effectiveGrossInr: grossInr,
        effectiveTdsUsd: tdsUsd,
        effectiveTdsInr: tdsInr,
        effectiveThresholdInr: effectiveThreshold,
        effectiveThresholdMet: grossInr >= effectiveThreshold,
      };
    });
  }, [tdsRecords, rate194S, rate194J, rate194H, fxInr, thresholdMode]);

  const filtered = useMemo(() => {
    return computedRecords.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && r.filingStatus !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !r.deducteeName.toLowerCase().includes(q) &&
          !r.deducteeEmail.toLowerCase().includes(q) &&
          !r.panOrTaxId.toLowerCase().includes(q) &&
          !r.certificateNo.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [computedRecords, categoryFilter, statusFilter, search]);

  const deducteeSummary = useMemo(() => {
    const map = new Map<
      string,
      { name: string; email: string; pan: string; period: string; grossUsd: number; tdsUsd: number; tdsInr: number }
    >();
    for (const r of filtered) {
      const key = `${r.panOrTaxId}-${r.period}`;
      const prev = map.get(key) ?? {
        name: r.deducteeName,
        email: r.deducteeEmail,
        pan: r.panOrTaxId,
        period: r.period,
        grossUsd: 0,
        tdsUsd: 0,
        tdsInr: 0,
      };
      prev.grossUsd += r.grossAmountUsd;
      prev.tdsUsd += r.effectiveTdsUsd;
      prev.tdsInr += r.effectiveTdsInr;
      map.set(key, prev);
    }
    return Array.from(map.values());
  }, [filtered]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => ({
        tdsUsd: acc.tdsUsd + r.effectiveTdsUsd,
        tdsInr: acc.tdsInr + r.effectiveTdsInr,
        pendingUsd: acc.pendingUsd + (r.filingStatus === 'pending' ? r.effectiveTdsUsd : 0),
        filedCount: acc.filedCount + (r.filingStatus === 'filed' ? 1 : 0),
        thresholdMetCount: acc.thresholdMetCount + (r.effectiveThresholdMet ? 1 : 0),
      }),
      { tdsUsd: 0, tdsInr: 0, pendingUsd: 0, filedCount: 0, thresholdMetCount: 0 },
    );
  }, [filtered]);

  const handleExportCsv = () => {
    downloadCsv(
      [
        'Certificate No',
        'Deductee',
        'Email',
        'PAN/Tax ID',
        'Section',
        'Symbol',
        'Period',
        'Gross (USD)',
        'Gross (INR)',
        'Rate (%)',
        'TDS (USD)',
        'TDS (INR)',
        'Threshold Met',
        'Filing Status',
        'Challan Ref',
      ],
      filtered.map((r) => [
        r.certificateNo,
        r.deducteeName,
        r.deducteeEmail,
        r.panOrTaxId,
        r.sectionCode,
        r.symbol,
        r.period,
        r.grossAmountUsd.toFixed(2),
        r.effectiveGrossInr.toFixed(2),
        r.effectiveRate.toFixed(2),
        r.effectiveTdsUsd.toFixed(2),
        r.effectiveTdsInr.toFixed(2),
        r.effectiveThresholdMet ? 'Yes' : 'No',
        r.filingStatus,
        r.challanRef ?? '',
      ]),
      `coinance-tds-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Configurable TDS Rates & Threshold Tracker */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl lg:col-span-7">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
          <div className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Percent className="h-4 w-4 text-brand" />
              <h3 className="font-display text-sm font-semibold tracking-tight">
                Configurable TDS Statutory Rates & FX Desk
              </h3>
            </div>
            <span className="rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-semibold text-brand">
              Live Simulation
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="rounded-xl border border-line/60 bg-bg-input/60 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                VDA u/s 194S (%)
              </span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="30"
                value={rate194S}
                onChange={(e) => setRate194S(Math.max(0, parseFloat(e.target.value) || 0))}
                className="tabular tabular-nums mt-1.5 h-8 w-full rounded-lg border border-line/60 bg-bg-base px-2.5 text-sm font-semibold focus:border-brand/60 focus:outline-none"
              />
            </label>
            <label className="rounded-xl border border-line/60 bg-bg-input/60 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                Vendor u/s 194J (%)
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="30"
                value={rate194J}
                onChange={(e) => setRate194J(Math.max(0, parseFloat(e.target.value) || 0))}
                className="tabular tabular-nums mt-1.5 h-8 w-full rounded-lg border border-line/60 bg-bg-base px-2.5 text-sm font-semibold focus:border-brand/60 focus:outline-none"
              />
            </label>
            <label className="rounded-xl border border-line/60 bg-bg-input/60 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                Affiliate u/s 194H (%)
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="30"
                value={rate194H}
                onChange={(e) => setRate194H(Math.max(0, parseFloat(e.target.value) || 0))}
                className="tabular tabular-nums mt-1.5 h-8 w-full rounded-lg border border-line/60 bg-bg-base px-2.5 text-sm font-semibold focus:border-brand/60 focus:outline-none"
              />
            </label>
            <label className="rounded-xl border border-line/60 bg-bg-input/60 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">
                USD / INR Ref Rate
              </span>
              <input
                type="number"
                step="0.1"
                min="1"
                value={fxInr}
                onChange={(e) => setFxInr(Math.max(1, parseFloat(e.target.value) || 84.5))}
                className="tabular tabular-nums mt-1.5 h-8 w-full rounded-lg border border-line/60 bg-bg-base px-2.5 text-sm font-semibold focus:border-brand/60 focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl lg:col-span-5">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan/45 to-brand/35" />
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold tracking-tight">194S Threshold Tracker</h3>
            <div className="flex rounded-lg border border-line/60 bg-bg-input/60 p-0.5 text-[11px]">
              {([10000, 50000] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  data-force-white={thresholdMode === th ? 'true' : undefined}
                  onClick={() => setThresholdMode(th)}
                  className={`tabular tabular-nums rounded-md px-2.5 py-1 font-semibold transition-all ${
                    thresholdMode === th ? 'bg-brand text-white shadow-glow-brand' : 'text-muted hover:text-brand'
                  }`}
                >
                  ₹{th.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted">Active Statutory Limit</span>
              <span className="tabular tabular-nums font-semibold">
                ₹{thresholdMode.toLocaleString('en-IN')} (~${(thresholdMode / fxInr).toFixed(2)} USD)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Deductees Crossing Threshold</span>
              <span className="tabular tabular-nums font-semibold text-bull">
                {totals.thresholdMetCount} / {filtered.length}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Pending Challan Remittance</span>
              <span className="tabular tabular-nums font-bold text-brand">
                ${totals.pendingUsd.toFixed(2)} ({formatMoney(totals.pendingUsd * fxInr, 'INR')})
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line/50 pt-2">
              <span className="text-muted">Total Deducted (Filtered)</span>
              <span className="tabular tabular-nums font-bold">
                ${totals.tdsUsd.toFixed(2)} · {formatMoney(totals.tdsInr, 'INR')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Per-user & Per-period Summary Cards */}
      {deducteeSummary.length > 0 && (
        <div className="glass-panel rounded-2xl p-4 backdrop-blur-2xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-muted">
              Per-Deductee & Period TDS Summary
            </h3>
            <span className="text-[11px] text-muted">{deducteeSummary.length} deductee-period groups</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {deducteeSummary.map((d) => (
              <div
                key={`${d.pan}-${d.period}`}
                className="rounded-xl border border-line/60 bg-bg-input/50 p-3 text-xs transition-colors hover:border-brand/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{d.name}</span>
                  <span className="shrink-0 rounded-md bg-brand/12 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                    {d.period}
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-muted">{d.pan} · {d.email}</div>
                <div className="mt-2 flex items-center justify-between border-t border-line/40 pt-2">
                  <span className="text-muted">TDS Deducted</span>
                  <span className="tabular tabular-nums font-bold text-brand">
                    ${d.tdsUsd.toFixed(2)} / {formatMoney(d.tdsInr, 'INR')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TDS Ledger Table */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-semibold tracking-tight">TDS Deduction & Challan Ledger</h3>
            <span className="tabular tabular-nums rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-semibold text-brand">
              {filtered.length} records
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-brand/40 hover:text-brand disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJson(
                  { exportedAt: new Date().toISOString(), fxInr, records: filtered },
                  `coinance-tds-ledger-${new Date().toISOString().slice(0, 10)}.json`,
                )
              }
              disabled={filtered.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-cyan/40 hover:text-cyan-500 dark:hover:text-cyan disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line/40 px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deductee, PAN, cert…"
              className="h-8 w-52 rounded-xl border border-line/60 bg-bg-input/80 pl-8 pr-3 text-xs placeholder:text-muted focus:border-brand/60 focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | TdsCategory)}
            className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
          >
            <option value="all">All Sections (194S / 194J / 194H)</option>
            <option value="vda_194s">VDA u/s 194S</option>
            <option value="vendor_194j">Vendor u/s 194J</option>
            <option value="affiliate_194h">Affiliate u/s 194H</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TdsFilingStatus)}
            className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
          >
            <option value="all">All Filing Status</option>
            <option value="pending">Pending</option>
            <option value="deposited">Deposited</option>
            <option value="filed">Filed</option>
          </select>
        </div>

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line/60 text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Certificate / Deductee</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Section</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Threshold</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium">Gross (USD / INR)</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium">TDS Deducted</th>
                <th className="px-4 py-2.5 font-medium">Challan / Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted">
                    No TDS records available
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const pct = Math.min(100, Math.round((r.effectiveGrossInr / r.effectiveThresholdInr) * 100));
                  return (
                    <tr key={r.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/35">
                      <td className="px-4 py-3">
                        <div className="font-semibold">{r.deducteeName}</div>
                        <div className="font-mono text-[10px] text-muted">
                          {r.certificateNo} · PAN {r.panOrTaxId}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <span className="rounded-md bg-brand/12 px-2 py-0.5 text-[10px] font-semibold text-brand">
                          u/s {r.sectionCode} ({r.effectiveRate.toFixed(1)}%)
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div className="w-28">
                          <div className="mb-1 flex items-center justify-between text-[10px]">
                            <span className={r.effectiveThresholdMet ? 'font-semibold text-bull' : 'text-muted'}>
                              {r.effectiveThresholdMet ? 'Met' : 'Below'}
                            </span>
                            <span className="tabular tabular-nums text-muted">{pct}%</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-bg-input">
                            <div
                              className={`h-full rounded-full ${r.effectiveThresholdMet ? 'bg-bull' : 'bg-brand'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="tabular tabular-nums px-4 py-3 text-right">
                        <div className="font-medium">${formatCompact(r.grossAmountUsd)}</div>
                        <div className="text-[10px] text-muted">{formatMoney(r.effectiveGrossInr, 'INR')}</div>
                      </td>
                      <td className="tabular tabular-nums px-4 py-3 text-right">
                        <div className="font-bold text-brand">${r.effectiveTdsUsd.toFixed(2)}</div>
                        <div className="text-[10px] text-muted">{formatMoney(r.effectiveTdsInr, 'INR')}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${TDS_STATUS_PILLS[r.filingStatus]}`}
                        >
                          {r.filingStatus === 'filed' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : r.filingStatus === 'deposited' ? (
                            <Clock className="h-3 w-3" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {r.filingStatus}
                        </span>
                        {r.challanRef && (
                          <div className="mt-0.5 font-mono text-[10px] text-muted">{r.challanRef}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setChallanTarget(r)}
                            className="rounded-lg border border-line/60 bg-bg-input px-2 py-1 text-[10px] font-semibold text-muted transition-colors hover:border-brand/40 hover:text-brand"
                          >
                            Challan
                          </button>
                          <button
                            type="button"
                            onClick={() => setCertTarget(r)}
                            className="rounded-lg bg-brand/12 px-2 py-1 text-[10px] font-semibold text-brand transition-colors hover:bg-brand/20"
                          >
                            Statement
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ChallanModal
        record={challanTarget}
        onClose={() => setChallanTarget(null)}
        onSave={(id, status, challanRef, bsrCode) => updateTdsRecordStatus(id, status, challanRef, bsrCode)}
      />

      <TdsCertificateModal
        record={certTarget}
        effectiveRatePct={
          certTarget
            ? certTarget.category === 'vda_194s'
              ? rate194S
              : certTarget.category === 'vendor_194j'
                ? rate194J
                : rate194H
            : 1.0
        }
        fxInr={fxInr}
        onClose={() => setCertTarget(null)}
      />
    </div>
  );
}

/* ───────────── Sub-Tab 2: Tax / GST & Fee Summary ───────────── */

function TaxGstSummaryTab() {
  const { taxFeeStreams } = useAdmin();
  const [taxMode, setTaxMode] = useState<TaxJurisdictionMode>('cgst_sgst');
  const [globalVatRate, setGlobalVatRate] = useState(15);
  const [periodFilter, setPeriodFilter] = useState<TaxPeriodFilter>('this_month');

  const effectiveTaxPct = taxMode === 'global_vat' ? globalVatRate : 18;

  const filteredStreams = useMemo(() => {
    const byPeriod = taxFeeStreams.filter((row) => {
      if (periodFilter === 'all') return true;
      if (periodFilter === 'fy_2026_27') return true;
      return row.period === periodFilter;
    });

    // Aggregate by stream label when viewing FY 2026-27 or All
    const grouped = new Map<
      string,
      {
        id: string;
        label: string;
        sacCode: string;
        txCount: number;
        grossRevenue: number;
        taxableValue: number;
        cgst: number;
        sgst: number;
        igst: number;
        vat: number;
        totalTax: number;
        netRevenue: number;
      }
    >();

    for (const r of byPeriod) {
      const prev = grouped.get(r.stream) ?? {
        id: r.id,
        label: r.label,
        sacCode: r.sacCode,
        txCount: 0,
        grossRevenue: 0,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        vat: 0,
        totalTax: 0,
        netRevenue: 0,
      };
      prev.txCount += r.txCount;
      prev.grossRevenue += r.grossRevenue;
      grouped.set(r.stream, prev);
    }

    return Array.from(grouped.values()).map((row) => {
      // Fee revenue is tax-inclusive or base fee; calculate tax extracted cleanly using standard inclusive formula or net base
      const taxFactor = effectiveTaxPct / 100;
      const taxableValue = row.grossRevenue / (1 + taxFactor);
      const totalTax = row.grossRevenue - taxableValue;
      const cgst = taxMode === 'cgst_sgst' ? totalTax / 2 : 0;
      const sgst = taxMode === 'cgst_sgst' ? totalTax / 2 : 0;
      const igst = taxMode === 'igst' ? totalTax : 0;
      const vat = taxMode === 'global_vat' ? totalTax : 0;
      return {
        ...row,
        taxableValue,
        cgst,
        sgst,
        igst,
        vat,
        totalTax,
        netRevenue: taxableValue,
      };
    });
  }, [taxFeeStreams, periodFilter, taxMode, effectiveTaxPct]);

  const totals = useMemo(() => {
    return filteredStreams.reduce(
      (acc, r) => ({
        txCount: acc.txCount + r.txCount,
        gross: acc.gross + r.grossRevenue,
        tax: acc.tax + r.totalTax,
        net: acc.net + r.netRevenue,
        cgst: acc.cgst + r.cgst,
        sgst: acc.sgst + r.sgst,
        igst: acc.igst + r.igst,
        vat: acc.vat + r.vat,
      }),
      { txCount: 0, gross: 0, tax: 0, net: 0, cgst: 0, sgst: 0, igst: 0, vat: 0 },
    );
  }, [filteredStreams]);

  const maxGross = Math.max(...filteredStreams.map((r) => r.grossRevenue), 1);

  const exportTaxCsv = () => {
    downloadCsv(
      ['Fee Stream', 'SAC Code', 'Tx Count', 'Gross Revenue', 'Taxable Base', 'CGST', 'SGST', 'IGST', 'VAT', 'Total Tax', 'Net Revenue'],
      filteredStreams.map((r) => [
        r.label,
        r.sacCode,
        r.txCount,
        r.grossRevenue.toFixed(2),
        r.taxableValue.toFixed(2),
        r.cgst.toFixed(2),
        r.sgst.toFixed(2),
        r.igst.toFixed(2),
        r.vat.toFixed(2),
        r.totalTax.toFixed(2),
        r.netRevenue.toFixed(2),
      ]),
      `coinance-gst-tax-summary-${periodFilter}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Controls Bar: Jurisdiction Selector & Period Filter */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted">Tax Regime:</span>
            {(
              [
                { id: 'cgst_sgst', label: 'CGST 9% + SGST 9%' },
                { id: 'igst', label: 'IGST 18%' },
                { id: 'global_vat', label: 'Global VAT / Service Tax' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-force-white={taxMode === opt.id ? 'true' : undefined}
                onClick={() => setTaxMode(opt.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  taxMode === opt.id
                    ? 'bg-brand text-white shadow-glow-brand'
                    : 'border border-line/60 bg-bg-input/70 text-muted hover:text-brand'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {taxMode === 'global_vat' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-line/60 bg-bg-input/70 px-2.5 py-1">
                <span className="text-[11px] text-muted">Rate</span>
                <input
                  type="number"
                  min="0"
                  max="35"
                  step="0.5"
                  value={globalVatRate}
                  onChange={(e) => setGlobalVatRate(Math.max(0, Math.min(35, parseFloat(e.target.value) || 0)))}
                  className="tabular tabular-nums w-14 bg-transparent text-right text-xs font-semibold focus:outline-none"
                />
                <span className="text-[11px] text-muted">%</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line/60 bg-bg-input/60 p-1">
            {(['this_month', 'last_quarter', 'fy_2026_27', 'all'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodFilter(p)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  periodFilter === p
                    ? 'bg-cyan/18 text-cyan-500 dark:text-cyan ring-1 ring-cyan/30'
                    : 'text-muted hover:text-brand'
                }`}
              >
                {p === 'this_month'
                  ? 'This Month'
                  : p === 'last_quarter'
                    ? 'Last Quarter'
                    : p === 'fy_2026_27'
                      ? 'FY 2026-27'
                      : 'All'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Net vs Gross Revenue KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent" />
            <div className="text-xs font-medium text-muted">Gross Fee Revenue</div>
            <div className="tabular tabular-nums mt-2 font-display text-2xl font-bold">
              ${formatCompact(totals.gross)}
            </div>
            <div className="mt-1 text-[11px] text-muted">{PERIOD_LABELS[periodFilter]}</div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent" />
            <div className="text-xs font-medium text-muted">Output GST / Tax Payable</div>
            <div className="tabular tabular-nums mt-2 font-display text-2xl font-bold text-brand">
              ${formatCompact(totals.tax)}
            </div>
            <div className="mt-1 text-[11px] text-muted">
              {taxMode === 'cgst_sgst'
                ? `CGST $${totals.cgst.toFixed(0)} + SGST $${totals.sgst.toFixed(0)}`
                : taxMode === 'igst'
                  ? `IGST 18% ($${totals.igst.toFixed(2)})`
                  : `VAT ${effectiveTaxPct}%`}
            </div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan/40 to-transparent" />
            <div className="text-xs font-medium text-muted">Net Post-Tax Revenue</div>
            <div className="tabular tabular-nums mt-2 font-display text-2xl font-bold text-bull">
              ${formatCompact(totals.net)}
            </div>
            <div className="mt-1 text-[11px] text-muted">Recognized platform net yield</div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan/40 to-transparent" />
            <div className="text-xs font-medium text-muted">Taxable Events</div>
            <div className="tabular tabular-nums mt-2 font-display text-2xl font-bold text-cyan-500 dark:text-cyan">
              {totals.txCount.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-muted">Effective rate: {effectiveTaxPct.toFixed(1)}%</div>
          </div>
        </Glass3DTilt>
      </div>

      {/* Fee Streams Tax Table */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl backdrop-blur-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 px-4 py-3.5">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-tight">
              Fee Stream Tax Breakdown (Spot, Futures, Withdrawal, P2P & Card On-Ramp)
            </h3>
            <p className="text-[11px] text-muted">SAC 997152 (Trading Execution) & SAC 997159 (Custody / Payment Rails)</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={exportTaxCsv}
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-brand/40 hover:text-brand"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJson(
                  { period: periodFilter, taxMode, effectiveTaxPct, totals, streams: filteredStreams },
                  `coinance-gst-summary-${periodFilter}.json`,
                )
              }
              className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all hover:border-cyan/40 hover:text-cyan-500 dark:hover:text-cyan"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </button>
          </div>
        </div>

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line/60 text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Fee Stream</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">SAC</th>
                <th className="tabular tabular-nums hidden px-4 py-2.5 text-right font-medium lg:table-cell">Tx Count</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium">Gross Fee</th>
                <th className="tabular tabular-nums hidden px-4 py-2.5 text-right font-medium md:table-cell">Taxable Base</th>
                {taxMode === 'cgst_sgst' ? (
                  <>
                    <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-brand">CGST 9%</th>
                    <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-brand">SGST 9%</th>
                  </>
                ) : (
                  <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-brand">
                    {taxMode === 'igst' ? 'IGST 18%' : `VAT ${effectiveTaxPct}%`}
                  </th>
                )}
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium text-bull">Net Revenue</th>
              </tr>
            </thead>
            <tbody>
              {filteredStreams.map((row) => (
                <tr key={row.id} className="border-b border-line/40 transition-colors hover:bg-bg-hover/35">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{row.label}</div>
                    <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-bg-input">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand to-cyan"
                        style={{ width: `${Math.round((row.grossRevenue / maxGross) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 font-mono text-[11px] text-muted md:table-cell">{row.sacCode}</td>
                  <td className="tabular tabular-nums hidden px-4 py-3 text-right text-muted lg:table-cell">
                    {row.txCount.toLocaleString()}
                  </td>
                  <td className="tabular tabular-nums px-4 py-3 text-right font-semibold">
                    ${row.grossRevenue.toFixed(2)}
                  </td>
                  <td className="tabular tabular-nums hidden px-4 py-3 text-right text-muted md:table-cell">
                    ${row.taxableValue.toFixed(2)}
                  </td>
                  {taxMode === 'cgst_sgst' ? (
                    <>
                      <td className="tabular tabular-nums px-4 py-3 text-right text-brand">
                        ${row.cgst.toFixed(2)}
                      </td>
                      <td className="tabular tabular-nums px-4 py-3 text-right text-brand">
                        ${row.sgst.toFixed(2)}
                      </td>
                    </>
                  ) : (
                    <td className="tabular tabular-nums px-4 py-3 text-right text-brand">
                      ${row.totalTax.toFixed(2)}
                    </td>
                  )}
                  <td className="tabular tabular-nums px-4 py-3 text-right font-bold text-bull">
                    ${row.netRevenue.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Sub-Tab 3: Invoices & Billing Generator ───────────── */

function InvoicesBillingTab() {
  const { invoices, createInvoice, updateInvoiceStatus } = useAdmin();

  const [invoiceType, setInvoiceType] = useState<InvoiceType>('tax_invoice');
  const [invoiceNumber, setInvoiceNumber] = useState(`CNC-INV-2026-0${104 + invoices.length}`);
  const [status, setStatus] = useState<InvoiceStatus>('issued');
  const [issueDate, setIssueDate] = useState('2026-11-30');
  const [dueDate, setDueDate] = useState('2026-12-15');
  const [recipientName, setRecipientName] = useState('Apex Institutional Liquidity Desk');
  const [recipientEmail, setRecipientEmail] = useState('finance@apexliquidity.io');
  const [taxIdOrGstin, setTaxIdOrGstin] = useState('27AAECA9182D1Z2');
  const [jurisdiction, setJurisdiction] = useState('India - Intra-State (MH)');
  const [taxMode, setTaxMode] = useState<TaxJurisdictionMode>('cgst_sgst');
  const [taxRatePct, setTaxRatePct] = useState(18);
  const [tdsRatePct, setTdsRatePct] = useState(1);
  const [currency, setCurrency] = useState<'USD' | 'INR' | 'USDT'>('USD');
  const [notes, setNotes] = useState('Payable within 15 days via Coinance Treasury Settlement Desk.');
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([
    {
      id: 'li-init-1',
      description: 'Institutional Market-Maker Execution Fee',
      sacHsnCode: '997152',
      quantity: 1,
      unitPrice: 3200,
    },
    {
      id: 'li-init-2',
      description: 'Dedicated Custody & Settlement Rail Maintenance',
      sacHsnCode: '997159',
      quantity: 1,
      unitPrice: 800,
    },
  ]);

  const [selectedPreviewId, setSelectedPreviewId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState<'all' | InvoiceStatus>('all');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const draftCalculations = useMemo(() => {
    const subtotal = lineItems.reduce((s, li) => s + li.quantity * li.unitPrice, 0);
    const taxAmount = (subtotal * taxRatePct) / 100;
    const tdsAmount = (subtotal * tdsRatePct) / 100;
    const totalPayable = subtotal + taxAmount - tdsAmount;
    return { subtotal, taxAmount, tdsAmount, totalPayable };
  }, [lineItems, taxRatePct, tdsRatePct]);

  const activePreview: AdminInvoice = useMemo(() => {
    if (selectedPreviewId) {
      const found = invoices.find((inv) => inv.id === selectedPreviewId);
      if (found) return found;
    }
    return {
      id: 'draft-preview',
      invoiceNumber,
      type: invoiceType,
      status,
      issueDate,
      dueDate,
      recipientName,
      recipientEmail,
      taxIdOrGstin,
      jurisdiction,
      taxMode,
      taxRatePct,
      tdsRatePct,
      currency,
      lineItems,
      ...draftCalculations,
      notes,
      createdAt: new Date().toISOString(),
    };
  }, [
    selectedPreviewId,
    invoices,
    invoiceNumber,
    invoiceType,
    status,
    issueDate,
    dueDate,
    recipientName,
    recipientEmail,
    taxIdOrGstin,
    jurisdiction,
    taxMode,
    taxRatePct,
    tdsRatePct,
    currency,
    lineItems,
    draftCalculations,
    notes,
  ]);

  const addLineItem = () => {
    setSelectedPreviewId(null);
    setLineItems((prev) => [
      ...prev,
      {
        id: `li-${Date.now()}`,
        description: 'Platform Clearing / Advisory Fee',
        sacHsnCode: '997152',
        quantity: 1,
        unitPrice: 500,
      },
    ]);
  };

  const updateLineItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    setSelectedPreviewId(null);
    setLineItems((prev) => prev.map((li) => (li.id === id ? { ...li, ...patch } : li)));
  };

  const removeLineItem = (id: string) => {
    if (lineItems.length <= 1) return;
    setSelectedPreviewId(null);
    setLineItems((prev) => prev.filter((li) => li.id !== id));
  };

  const handleIssueInvoice = () => {
    if (!recipientName.trim() || lineItems.length === 0) return;
    const created: AdminInvoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: invoiceNumber.trim() || `CNC-INV-2026-0${104 + invoices.length}`,
      type: invoiceType,
      status,
      issueDate,
      dueDate,
      recipientName: recipientName.trim(),
      recipientEmail: recipientEmail.trim(),
      taxIdOrGstin: taxIdOrGstin.trim(),
      jurisdiction: jurisdiction.trim(),
      taxMode,
      taxRatePct,
      tdsRatePct,
      currency,
      lineItems,
      ...draftCalculations,
      notes,
      createdAt: new Date().toISOString(),
    };
    createInvoice(created);
    setSelectedPreviewId(created.id);
    setInvoiceNumber(`CNC-INV-2026-0${105 + invoices.length}`);
    setSaveFeedback(`Issued ${created.invoiceNumber}`);
    setTimeout(() => setSaveFeedback(null), 2600);
  };

  const filteredHistory = useMemo(() => {
    return invoices.filter((inv) => {
      if (historyStatus !== 'all' && inv.status !== historyStatus) return false;
      if (historySearch) {
        const q = historySearch.toLowerCase();
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.recipientName.toLowerCase().includes(q) ||
          inv.taxIdOrGstin.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [invoices, historySearch, historyStatus]);

  const exportInvoicesCsv = (rows: AdminInvoice[]) => {
    downloadCsv(
      ['Invoice #', 'Type', 'Status', 'Issue Date', 'Recipient', 'Email', 'GSTIN/Tax ID', 'Currency', 'Subtotal', 'Tax', 'TDS', 'Total Payable'],
      rows.map((inv) => [
        inv.invoiceNumber,
        INVOICE_TYPE_LABELS[inv.type],
        inv.status,
        inv.issueDate,
        inv.recipientName,
        inv.recipientEmail,
        inv.taxIdOrGstin,
        inv.currency,
        inv.subtotal.toFixed(2),
        inv.taxAmount.toFixed(2),
        inv.tdsAmount.toFixed(2),
        inv.totalPayable.toFixed(2),
      ]),
      `coinance-invoices-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Interactive Builder Form */}
        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl xl:col-span-5 print:hidden">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-cyan/35" />
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ReceiptText className="h-4 w-4 text-brand" />
              <h3 className="font-display text-sm font-semibold tracking-tight">Invoice & Billing Builder</h3>
            </div>
            {selectedPreviewId && (
              <button
                type="button"
                onClick={() => setSelectedPreviewId(null)}
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                Switch to Draft
              </button>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-[11px] text-muted">Document Type</span>
                <select
                  value={invoiceType}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setInvoiceType(e.target.value as InvoiceType);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
                >
                  {(Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[]).map((t) => (
                    <option key={t} value={t}>
                      {INVOICE_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Invoice Number</span>
                <input
                  value={invoiceNumber}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setInvoiceNumber(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 font-mono text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <label>
                <span className="mb-1 block text-[11px] text-muted">Issue Date</span>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setIssueDate(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Due Date</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setDueDate(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Status</span>
                <select
                  value={status}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setStatus(e.target.value as InvoiceStatus);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
                >
                  <option value="issued">Issued</option>
                  <option value="pending">Pending</option>
                  <option value="paid">Paid</option>
                </select>
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-[11px] text-muted">Billing Name / Entity</span>
                <input
                  value={recipientName}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setRecipientName(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Billing Email</span>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setRecipientEmail(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-[11px] text-muted">GSTIN / Tax ID</span>
                <input
                  value={taxIdOrGstin}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setTaxIdOrGstin(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 font-mono text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Jurisdiction</span>
                <input
                  value={jurisdiction}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setJurisdiction(e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <label className="sm:col-span-2">
                <span className="mb-1 block text-[11px] text-muted">Tax Mode</span>
                <select
                  value={taxMode}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    const nextMode = e.target.value as TaxJurisdictionMode;
                    setTaxMode(nextMode);
                    if (nextMode !== 'global_vat') setTaxRatePct(18);
                  }}
                  className="h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
                >
                  <option value="cgst_sgst">CGST 9% + SGST 9%</option>
                  <option value="igst">IGST 18%</option>
                  <option value="global_vat">Global VAT / Export</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">Tax %</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="35"
                  value={taxRatePct}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setTaxRatePct(Math.max(0, parseFloat(e.target.value) || 0));
                  }}
                  className="tabular tabular-nums h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-right text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
              <label>
                <span className="mb-1 block text-[11px] text-muted">TDS %</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="30"
                  value={tdsRatePct}
                  onChange={(e) => {
                    setSelectedPreviewId(null);
                    setTdsRatePct(Math.max(0, parseFloat(e.target.value) || 0));
                  }}
                  className="tabular tabular-nums h-9 w-full rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-right text-xs focus:border-brand/60 focus:outline-none"
                />
              </label>
            </div>

            {/* Line Items */}
            <div className="space-y-2 rounded-xl border border-line/60 bg-bg-input/40 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Line Items ({currency})
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={currency}
                    onChange={(e) => {
                      setSelectedPreviewId(null);
                      setCurrency(e.target.value as 'USD' | 'INR' | 'USDT');
                    }}
                    className="h-7 rounded-lg border border-line/60 bg-bg-base px-2 text-[11px]"
                  >
                    <option value="USD">USD</option>
                    <option value="USDT">USDT</option>
                    <option value="INR">INR</option>
                  </select>
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="flex items-center gap-1 rounded-lg bg-brand/15 px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand/25"
                  >
                    <Plus className="h-3 w-3" />
                    Add Item
                  </button>
                </div>
              </div>

              {lineItems.map((li) => (
                <div key={li.id} className="grid grid-cols-12 items-center gap-1.5">
                  <input
                    value={li.description}
                    onChange={(e) => updateLineItem(li.id, { description: e.target.value })}
                    placeholder="Service description"
                    className="col-span-5 h-8 rounded-lg border border-line/60 bg-bg-base px-2 text-[11px] focus:border-brand/60 focus:outline-none"
                  />
                  <input
                    value={li.sacHsnCode}
                    onChange={(e) => updateLineItem(li.id, { sacHsnCode: e.target.value })}
                    placeholder="SAC"
                    className="col-span-2 h-8 rounded-lg border border-line/60 bg-bg-base px-2 font-mono text-[11px] focus:border-brand/60 focus:outline-none"
                  />
                  <input
                    type="number"
                    min="1"
                    value={li.quantity}
                    onChange={(e) => updateLineItem(li.id, { quantity: Math.max(1, parseFloat(e.target.value) || 1) })}
                    className="tabular tabular-nums col-span-2 h-8 rounded-lg border border-line/60 bg-bg-base px-2 text-right text-[11px] focus:border-brand/60 focus:outline-none"
                  />
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={li.unitPrice}
                    onChange={(e) => updateLineItem(li.id, { unitPrice: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="tabular tabular-nums col-span-2 h-8 rounded-lg border border-line/60 bg-bg-base px-2 text-right text-[11px] focus:border-brand/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeLineItem(li.id)}
                    disabled={lineItems.length <= 1}
                    aria-label="Remove line item"
                    className="col-span-1 flex h-8 items-center justify-center rounded-lg text-muted hover:bg-bear/15 hover:text-bear disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <textarea
              value={notes}
              onChange={(e) => {
                setSelectedPreviewId(null);
                setNotes(e.target.value);
              }}
              rows={2}
              placeholder="Invoice notes / settlement details…"
              className="w-full rounded-xl border border-line/60 bg-bg-input/80 px-3 py-2 text-xs placeholder:text-muted focus:border-brand/60 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-force-white="true"
                onClick={handleIssueInvoice}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-glow-brand transition-all hover:bg-brand-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Save & Issue Invoice
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-2.5 text-xs font-semibold text-muted hover:border-brand/40 hover:text-brand"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadJson(activePreview, `${activePreview.invoiceNumber.toLowerCase()}.json`)
                }
                className="flex items-center gap-1.5 rounded-xl border border-line/70 bg-bg-input/80 px-3 py-2.5 text-xs font-semibold text-muted hover:border-cyan/40 hover:text-cyan-500 dark:hover:text-cyan"
              >
                <FileJson className="h-3.5 w-3.5" />
                JSON
              </button>
            </div>

            {saveFeedback && (
              <div className="flex items-center gap-1.5 rounded-xl bg-bull/15 px-3 py-2 text-xs font-semibold text-bull">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {saveFeedback}
              </div>
            )}
          </div>
        </div>

        {/* Live Branded Invoice Preview (Printable) */}
        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-6 backdrop-blur-2xl xl:col-span-7 print:border print:border-slate-300 print:bg-white print:text-slate-900 print:shadow-none">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand via-brand-400 to-cyan" />

          <div className="mb-4 flex items-center justify-between border-b border-line/50 pb-3 print:hidden">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Live Branded Preview — {selectedPreviewId ? 'Saved Document' : 'Draft'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportInvoicesCsv([activePreview])}
                className="flex items-center gap-1 rounded-lg border border-line/60 bg-bg-input px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-brand"
              >
                <Download className="h-3 w-3" />
                CSV
              </button>
              <button
                type="button"
                data-force-white="true"
                onClick={() => window.print()}
                className="flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-400"
              >
                <Printer className="h-3 w-3" />
                Print / PDF
              </button>
            </div>
          </div>

          <div className="space-y-5 text-xs">
            {/* Brand Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line/60 pb-4">
              <div>
                <CoinanceLogo
                  size={36}
                  wordmarkSuffix="Exchange"
                  subtitle="Institutional Treasury & Clearing Division"
                  wordmarkClassName="print:!text-slate-900"
                />
                <div className="mt-2.5 space-y-0.5 text-[11px] text-muted">
                  <div>GSTIN: 27AAACN8821K1Z4 · PAN: AAACN8821K</div>
                  <div>BKC Financial District, Mumbai 400051</div>
                </div>
              </div>

              <div className="text-right">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand">
                  {INVOICE_TYPE_LABELS[activePreview.type]}
                </div>
                <div className="mt-1.5 font-mono text-base font-bold">{activePreview.invoiceNumber}</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-muted">
                  <div>Issued: {activePreview.issueDate}</div>
                  <div>Due: {activePreview.dueDate}</div>
                </div>
                <span
                  className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${INVOICE_STATUS_PILLS[activePreview.status]}`}
                >
                  {activePreview.status}
                </span>
              </div>
            </div>

            {/* Billed To */}
            <div className="grid gap-4 rounded-xl border border-line/60 bg-bg-input/45 p-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <Building2 className="h-3 w-3 text-brand" />
                  Billed To
                </div>
                <div className="mt-1 text-sm font-semibold">{activePreview.recipientName}</div>
                <div className="text-muted">{activePreview.recipientEmail}</div>
              </div>
              <div className="sm:text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Tax & Jurisdiction</div>
                <div className="mt-1 font-mono font-semibold">{activePreview.taxIdOrGstin || 'Unregistered'}</div>
                <div className="text-muted">{activePreview.jurisdiction}</div>
              </div>
            </div>

            {/* Line Items Table */}
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line/60 text-muted">
                  <th className="py-2 font-medium">Description</th>
                  <th className="py-2 font-medium">HSN / SAC</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">Qty</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">Unit Price</th>
                  <th className="tabular tabular-nums py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {activePreview.lineItems.map((li) => (
                  <tr key={li.id} className="border-b border-line/40">
                    <td className="py-2.5 font-medium">{li.description}</td>
                    <td className="py-2.5 font-mono text-[11px] text-muted">{li.sacHsnCode}</td>
                    <td className="tabular tabular-nums py-2.5 text-right">{li.quantity}</td>
                    <td className="tabular tabular-nums py-2.5 text-right">
                      {formatMoney(li.unitPrice, activePreview.currency)}
                    </td>
                    <td className="tabular tabular-nums py-2.5 text-right font-semibold">
                      {formatMoney(li.quantity * li.unitPrice, activePreview.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Breakdown */}
            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-1.5 rounded-xl border border-line/60 bg-bg-input/50 p-4">
                <div className="flex justify-between">
                  <span className="text-muted">Subtotal</span>
                  <span className="tabular tabular-nums font-semibold">
                    {formatMoney(activePreview.subtotal, activePreview.currency)}
                  </span>
                </div>
                {activePreview.taxMode === 'cgst_sgst' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted">CGST ({(activePreview.taxRatePct / 2).toFixed(1)}%)</span>
                      <span className="tabular tabular-nums font-semibold">
                        {formatMoney(activePreview.taxAmount / 2, activePreview.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">SGST ({(activePreview.taxRatePct / 2).toFixed(1)}%)</span>
                      <span className="tabular tabular-nums font-semibold">
                        {formatMoney(activePreview.taxAmount / 2, activePreview.currency)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted">
                      {activePreview.taxMode === 'igst' ? 'IGST' : 'VAT / Service Tax'} ({activePreview.taxRatePct}%)
                    </span>
                    <span className="tabular tabular-nums font-semibold">
                      {formatMoney(activePreview.taxAmount, activePreview.currency)}
                    </span>
                  </div>
                )}
                {activePreview.tdsAmount > 0 && (
                  <div className="flex justify-between text-brand">
                    <span>Less: TDS ({activePreview.tdsRatePct}%)</span>
                    <span className="tabular tabular-nums font-semibold">
                      -{formatMoney(activePreview.tdsAmount, activePreview.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-line/60 pt-2 text-sm font-bold">
                  <span>Total Payable</span>
                  <span className="tabular tabular-nums text-brand">
                    {formatMoney(activePreview.totalPayable, activePreview.currency)}
                  </span>
                </div>
              </div>
            </div>

            {activePreview.notes && (
              <div className="rounded-xl border border-line/40 bg-bg-input/35 px-3.5 py-2.5 text-[11px] text-muted">
                <strong className="text-inherit">Notes:</strong> {activePreview.notes}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Invoice History List */}
      <div className="glass-panel-elevated relative overflow-hidden rounded-2xl backdrop-blur-2xl print:hidden">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-cyan/35" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-semibold tracking-tight">Issued Invoice History</h3>
            <span className="tabular tabular-nums rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-semibold text-brand">
              {filteredHistory.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search invoice, client…"
                className="h-8 w-44 rounded-xl border border-line/60 bg-bg-input/80 pl-8 pr-3 text-xs placeholder:text-muted focus:border-brand/60 focus:outline-none"
              />
            </div>
            <select
              value={historyStatus}
              onChange={(e) => setHistoryStatus(e.target.value as 'all' | InvoiceStatus)}
              className="h-8 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs focus:border-brand/60 focus:outline-none"
            >
              <option value="all">All Status</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="issued">Issued</option>
            </select>
            <button
              type="button"
              onClick={() => exportInvoicesCsv(filteredHistory)}
              className="flex h-8 items-center gap-1 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs font-semibold text-muted hover:text-brand"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJson(filteredHistory, `coinance-invoices-${new Date().toISOString().slice(0, 10)}.json`)
              }
              className="flex h-8 items-center gap-1 rounded-xl border border-line/60 bg-bg-input/80 px-2.5 text-xs font-semibold text-muted hover:text-cyan-500 dark:hover:text-cyan"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </button>
          </div>
        </div>

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line/60 text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Invoice #</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Recipient</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Date</th>
                <th className="tabular tabular-nums px-4 py-2.5 text-right font-medium">Total Payable</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-muted">
                    No invoices found
                  </td>
                </tr>
              ) : (
                filteredHistory.map((inv) => {
                  const nextStatus: InvoiceStatus =
                    inv.status === 'issued' ? 'pending' : inv.status === 'pending' ? 'paid' : 'issued';
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => setSelectedPreviewId(inv.id)}
                      className={`cursor-pointer border-b border-line/40 transition-colors hover:bg-bg-hover/35 ${
                        selectedPreviewId === inv.id ? 'bg-brand/5' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-brand">{inv.invoiceNumber}</td>
                      <td className="px-4 py-3">{INVOICE_TYPE_LABELS[inv.type]}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{inv.recipientName}</div>
                        <div className="font-mono text-[10px] text-muted">{inv.taxIdOrGstin}</div>
                      </td>
                      <td className="tabular tabular-nums hidden px-4 py-3 text-muted md:table-cell">{inv.issueDate}</td>
                      <td className="tabular tabular-nums px-4 py-3 text-right font-bold">
                        {formatMoney(inv.totalPayable, inv.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${INVOICE_STATUS_PILLS[inv.status]}`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedPreviewId(inv.id)}
                            className="rounded-lg border border-line/60 bg-bg-input px-2 py-1 text-[10px] font-semibold text-muted hover:text-brand"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => updateInvoiceStatus(inv.id, nextStatus)}
                            className="rounded-lg bg-brand/12 px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand/20"
                          >
                            Mark {nextStatus}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Main Exported Component ───────────── */

export function AdminInvoicesTax({ initialSubTab = 'tds' }: { initialSubTab?: TaxSuiteSubTab }) {
  const { tdsRecords, taxFeeStreams, invoices, balanceSheet, loading } = useAdmin();
  const [subTab, setSubTab] = useState<TaxSuiteSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const kpiSummary = useMemo(() => {
    const tdsTotal = tdsRecords.reduce((s, r) => s + r.tdsAmountUsd, 0);
    const grossStreams = taxFeeStreams.reduce((s, r) => s + r.grossRevenue, 0);
    const gstTaxEst = balanceSheet.taxGstPayableTotal ?? grossStreams * 0.1525;
    const paidInvoices = invoices.filter((i) => i.status === 'paid').length;
    return { tdsTotal, gstTaxEst, grossStreams, paidInvoices };
  }, [tdsRecords, taxFeeStreams, invoices, balanceSheet.taxGstPayableTotal]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        Loading tax, TDS & invoicing suite…
      </div>
    );
  }

  const tabs: { id: TaxSuiteSubTab; label: string; icon: typeof Landmark }[] = [
    { id: 'tds', label: 'TDS Ledger (194S)', icon: Landmark },
    { id: 'tax', label: 'Tax / GST & Fee Summary', icon: Percent },
    { id: 'invoices', label: 'Invoices & Billing', icon: FileText },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">Invoices, TDS & Tax Compliance Suite</h1>
          <p className="mt-0.5 text-xs text-muted">
            India VDA u/s 194S TDS tracking, GST/IGST/VAT fee tax breakdown, and branded invoice generator
          </p>
        </div>

        {/* Sub-tab pill rail */}
        <div className="glass-panel flex flex-wrap items-center gap-1 rounded-2xl p-1 backdrop-blur-2xl">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-force-white={active ? 'true' : undefined}
                onClick={() => setSubTab(t.id)}
                className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                  active ? 'bg-brand text-white shadow-glow-brand' : 'text-muted hover:text-brand'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top KPI strip */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 print:hidden">
        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent" />
            <div className="text-xs font-medium text-muted">TDS Deducted (Ledger)</div>
            <div className="tabular tabular-nums mt-1.5 font-display text-2xl font-bold text-brand">
              ${formatCompact(kpiSummary.tdsTotal)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">{tdsRecords.length} statutory entries</div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan/45 to-transparent" />
            <div className="text-xs font-medium text-muted">GST / Output Tax Accrued</div>
            <div className="tabular tabular-nums mt-1.5 font-display text-2xl font-bold text-cyan-500 dark:text-cyan">
              ${formatCompact(kpiSummary.gstTaxEst)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">CGST/SGST · IGST · Global VAT</div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-bull/45 to-transparent" />
            <div className="text-xs font-medium text-muted">Cumulative Fee Streams</div>
            <div className="tabular tabular-nums mt-1.5 font-display text-2xl font-bold text-bull">
              ${formatCompact(kpiSummary.grossStreams)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">Spot, Futures, P2P, Card & WD</div>
          </div>
        </Glass3DTilt>

        <Glass3DTilt maxTilt={5} scaleOnHover={1.015} glare className="rounded-2xl">
          <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-4 backdrop-blur-2xl">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/45 to-transparent" />
            <div className="text-xs font-medium text-muted">Invoices Issued</div>
            <div className="tabular tabular-nums mt-1.5 font-display text-2xl font-bold">
              {invoices.length}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">{kpiSummary.paidInvoices} settled / paid</div>
          </div>
        </Glass3DTilt>
      </div>

      {subTab === 'tds' && <TdsLedgerTab />}
      {subTab === 'tax' && <TaxGstSummaryTab />}
      {subTab === 'invoices' && <InvoicesBillingTab />}
    </div>
  );
}

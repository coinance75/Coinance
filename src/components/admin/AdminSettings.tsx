import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings as SettingsIcon, Save, Loader2, Check, AlertCircle, Pause, Play } from 'lucide-react';
import type { SystemSettings } from '@/types';
import { useAdmin } from '@/context/AdminContext';

function pctFromDecimal(d: number): string {
  return (d * 100).toFixed(3);
}

function decimalFromPct(s: string): number {
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return n / 100;
}

function FeeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-line/60 bg-bg-input/60 px-3 py-2.5 transition-colors hover:border-brand/30">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          step="0.001"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="tabular tabular-nums w-20 rounded-lg border border-line/60 bg-bg-base px-2 py-1 text-right text-sm focus:border-brand/60 focus:outline-none focus:ring-1 focus:ring-brand/20"
        />
        <span className="text-xs text-muted">%</span>
      </div>
    </div>
  );
}

export function AdminSettings() {
  const { settings, updateSettings, togglePairPause } = useAdmin();
  const [form, setForm] = useState<SystemSettings | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [busyPair, setBusyPair] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setForm({
        spotMakerFee: settings.spotMakerFee,
        spotTakerFee: settings.spotTakerFee,
        futuresMakerFee: settings.futuresMakerFee,
        futuresTakerFee: settings.futuresTakerFee,
        withdrawalFeeUsdt: settings.withdrawalFeeUsdt,
        pausedPairs: settings.pausedPairs,
      });
    }
  }, [settings]);

  if (!form || !settings) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">Loading settings…</div>
    );
  }

  const showToast = (kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSave = async () => {
    if (reason.trim().length < 3) {
      showToast('err', 'Audit reason is required');
      return;
    }
    setSaving(true);
    const res = await updateSettings(form, reason.trim());
    setSaving(false);
    if (res.ok) {
      showToast('ok', 'Settings updated successfully');
      setReason('');
    } else {
      showToast('err', res.error ?? 'Failed to update settings');
    }
  };

  const handleTogglePair = async (symbol: string) => {
    setBusyPair(symbol);
    const r = reason.trim() || 'Admin toggle';
    const res = await togglePairPause(symbol, r);
    setBusyPair(null);
    if (!res.ok) showToast('err', res.error ?? 'Failed to toggle pair');
  };

  const commonPairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'];
  const paused = settings.pausedPairs;

  const hasChanges =
    form.spotMakerFee !== settings.spotMakerFee ||
    form.spotTakerFee !== settings.spotTakerFee ||
    form.futuresMakerFee !== settings.futuresMakerFee ||
    form.futuresTakerFee !== settings.futuresTakerFee ||
    form.withdrawalFeeUsdt !== settings.withdrawalFeeUsdt;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-xl font-bold tracking-tight">System Settings</h1>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Fee Configuration */}
        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
          <div className="mb-5 flex items-center gap-2">
            <SettingsIcon className="h-4 w-4 text-brand" />
            <h2 className="font-display text-sm font-semibold tracking-tight">Trading Fee Configuration</h2>
          </div>

          <div className="space-y-2.5">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-muted">Spot Fees</div>
            <FeeField
              label="Maker Fee"
              value={pctFromDecimal(form.spotMakerFee)}
              onChange={(v) => setForm({ ...form, spotMakerFee: decimalFromPct(v) })}
            />
            <FeeField
              label="Taker Fee"
              value={pctFromDecimal(form.spotTakerFee)}
              onChange={(v) => setForm({ ...form, spotTakerFee: decimalFromPct(v) })}
            />

            <div className="mb-1 mt-4 text-[10px] font-bold uppercase tracking-widest text-muted">Futures Fees</div>
            <FeeField
              label="Maker Fee"
              value={pctFromDecimal(form.futuresMakerFee)}
              onChange={(v) => setForm({ ...form, futuresMakerFee: decimalFromPct(v) })}
            />
            <FeeField
              label="Taker Fee"
              value={pctFromDecimal(form.futuresTakerFee)}
              onChange={(v) => setForm({ ...form, futuresTakerFee: decimalFromPct(v) })}
            />

            <div className="mb-1 mt-4 text-[10px] font-bold uppercase tracking-widest text-muted">Withdrawal</div>
            <div className="flex items-center justify-between rounded-xl border border-line/60 bg-bg-input/60 px-3 py-2.5 transition-colors hover:border-brand/30">
              <span className="text-xs text-muted">USDT Flat Fee</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  value={form.withdrawalFeeUsdt}
                  onChange={(e) => setForm({ ...form, withdrawalFeeUsdt: parseFloat(e.target.value) || 0 })}
                  className="tabular tabular-nums w-20 rounded-lg border border-line/60 bg-bg-base px-2 py-1 text-right text-sm focus:border-brand/60 focus:outline-none"
                />
                <span className="text-xs text-muted">USDT</span>
              </div>
            </div>
          </div>

          <div className="mt-5">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Audit reason for settings change (required)"
              rows={2}
              className="mb-2 w-full rounded-xl border border-line/60 bg-bg-input px-3 py-2 text-sm placeholder:text-muted focus:border-brand/60 focus:outline-none"
            />
            <button
              onClick={handleSave}
              disabled={!hasChanges || saving || reason.trim().length < 3}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white shadow-[0_0_12px_rgba(251,85,119,0.3)] transition-all hover:bg-brand/90 disabled:opacity-40 disabled:shadow-none"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Settings
            </button>
            {hasChanges && (
              <p className="mt-1.5 text-center text-[10px] text-brand">Unsaved changes — enter reason and save</p>
            )}
          </div>
        </div>

        {/* Trading pair pause / resume */}
        <div className="glass-panel-elevated relative overflow-hidden rounded-2xl p-5 backdrop-blur-2xl">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/35 to-cyan/25" />
          <div className="mb-4 flex items-center gap-2">
            <Pause className="h-4 w-4 text-brand" />
            <h2 className="font-display text-sm font-semibold tracking-tight">Trading Pair Pause / Resume</h2>
          </div>
          <p className="mb-4 text-xs leading-relaxed text-muted">
            Pause trading on specific pairs to halt new orders. Existing open orders remain but new
            orders will be rejected. Use the audit reason field when toggling.
          </p>
          <div className="space-y-2">
            {commonPairs.map((sym) => {
              const isPaused = paused.includes(sym);
              return (
                <div
                  key={sym}
                  className="flex items-center justify-between rounded-xl border border-line/60 bg-bg-input/40 px-3 py-2.5 transition-colors hover:border-brand/20"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{sym}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isPaused ? 'bg-bear/15 text-bear' : 'bg-bull/15 text-bull'
                      }`}
                    >
                      {isPaused ? 'Paused' : 'Active'}
                    </span>
                  </div>
                  <button
                    onClick={() => handleTogglePair(sym)}
                    disabled={busyPair === sym}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 ${
                      isPaused
                        ? 'bg-bull/15 text-bull hover:bg-bull/25'
                        : 'bg-bear/15 text-bear hover:bg-bear/25'
                    }`}
                  >
                    {busyPair === sym ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isPaused ? (
                      <Play className="h-3 w-3" />
                    ) : (
                      <Pause className="h-3 w-3" />
                    )}
                    {isPaused ? 'Resume' : 'Pause'}
                  </button>
                </div>
              );
            })}
          </div>

          {paused.length > 0 && (
            <div className="mt-4 rounded-xl bg-bear/10 px-3 py-2.5 text-[11px] font-medium text-bear ring-1 ring-bear/20">
              {paused.length} pair{paused.length > 1 ? 's' : ''} currently paused: {paused.join(', ')}
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur-xl ${
              toast.kind === 'ok'
                ? 'border-bull/30 bg-bull/15 text-bull'
                : 'border-bear/30 bg-bear/15 text-bear'
            }`}
          >
            {toast.kind === 'ok' ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Landmark, Copy, Check, AlertCircle, Loader2, Clock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useWallet } from '@/context/WalletContext';

interface BankTransferModalProps {
  open: boolean;
  onClose: () => void;
}

type BankFiat = 'INR' | 'USD';

const BANK_CONFIG: Record<
  BankFiat,
  {
    symbol: string;
    perUsd: number;
    rails: string[];
    accountName: string;
    accountNumber: string;
    routingLabel: string;
    routingCode: string;
    bankName: string;
  }
> = {
  INR: {
    symbol: '₹',
    perUsd: 83.5,
    rails: ['IMPS', 'NEFT', 'RTGS'],
    accountName: 'Coinance Digital Technologies Pvt Ltd',
    accountNumber: '50200084910277',
    routingLabel: 'IFSC Code',
    routingCode: 'HDFC0000240',
    bankName: 'HDFC Bank · Mumbai Fort',
  },
  USD: {
    symbol: '$',
    perUsd: 1,
    rails: ['Wire', 'SEPA'],
    accountName: 'Coinance Global Treasury LLC',
    accountNumber: 'US89 0210 0002 8841 9920',
    routingLabel: 'SWIFT / BIC',
    routingCode: 'CHASUS33XXX',
    bankName: 'JPMorgan Chase · New York',
  },
};

export function BankTransferModal({ open, onClose }: BankTransferModalProps) {
  const { user, profile } = useAuth();
  const { recordPendingDeposit } = useWallet();

  const [fiat, setFiat] = useState<BankFiat>('INR');
  const [rail, setRail] = useState('IMPS');
  const [amountInput, setAmountInput] = useState('25000');
  const [utrRef, setUtrRef] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submittedTx, setSubmittedTx] = useState<{ usdtAmt: number; refCode: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refCode = useMemo(() => {
    const uid = (user?.id ?? 'DEMO').slice(0, 6).toUpperCase();
    return `CN-${fiat}-${uid}-${Math.floor(1000 + Math.random() * 9000)}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fiat, user?.id]);

  useEffect(() => {
    if (open) {
      setError(null);
      setSubmittedTx(null);
      setUtrRef('');
    }
  }, [open]);

  const bank = BANK_CONFIG[fiat];
  const fiatAmount = parseFloat(amountInput) || 0;
  const usdtCredit = fiatAmount > 0 ? Number((fiatAmount / bank.perUsd).toFixed(2)) : 0;

  const copyValue = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleConfirm = async () => {
    setError(null);
    if (profile?.frozen) {
      setError('Account is frozen. Contact support.');
      return;
    }
    if (fiatAmount <= 0 || usdtCredit <= 0) {
      setError('Enter a valid deposit amount.');
      return;
    }

    setLoading(true);
    const referenceDetails = `${fiat} ${fiatAmount.toLocaleString()} · Ref ${refCode}${
      utrRef.trim() ? ` · UTR ${utrRef.trim()}` : ''
    }`;
    const res = await recordPendingDeposit('USDT', `BANK:${rail}`, usdtCredit, referenceDetails);
    setLoading(false);

    if (res.ok) {
      setSubmittedTx({ usdtAmt: usdtCredit, refCode });
    } else {
      setError(res.error ?? 'Could not submit bank transfer');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4 safe-top"
          role="dialog"
          aria-modal="true"
          aria-label="Fiat bank transfer"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="relative flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line/80 bg-bg-card/95 shadow-2xl backdrop-blur-xl sm:max-h-[90vh] sm:rounded-2xl"
          >
            {/* Subtle top coral hairline glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/55 to-transparent"
            />
            {/* Mobile sheet handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/10 text-brand">
                  <Landmark className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                    Fiat Bank Transfer
                  </h3>
                  <p className="text-[11px] text-muted">IMPS / NEFT / RTGS / Wire · Verified via Admin Queue</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close bank transfer modal"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg-hover hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="thin-scroll ios-scroll flex-1 space-y-4 overflow-y-auto p-5 safe-bottom">
              {!user && (
                <div className="rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-xs font-medium text-brand">
                  Demo Mode active — creates a simulated pending deposit. Sign in so Super Admins can approve it.
                </div>
              )}

              {submittedTx ? (
                <div className="space-y-4 py-4 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-brand/30 bg-brand/10 text-brand">
                    <Clock className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-white">
                      Deposit Submitted (Pending Review)
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Your <span className="tabular font-semibold text-white">{submittedTx.usdtAmt} USDT</span> bank
                      deposit is queued in Super Admin verification and will credit your Funding Wallet once approved.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-line/80 bg-bg-input/80 p-3.5 text-left text-xs">
                    <div className="flex justify-between py-1">
                      <span className="text-muted">Payment Rail</span>
                      <span className="font-semibold text-white">
                        {fiat} · {rail}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted">Reference Code</span>
                      <span className="tabular font-mono font-semibold text-brand">{submittedTx.refCode}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted">Status</span>
                      <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
                        Pending Verification
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-xl bg-gradient-to-r from-brand to-brand-400 py-2.5 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  {/* Currency + Rail */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {(['INR', 'USD'] as BankFiat[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => {
                            setFiat(f);
                            setRail(BANK_CONFIG[f].rails[0]);
                            setAmountInput(f === 'INR' ? '25000' : '500');
                          }}
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                            fiat === f
                              ? 'bg-brand text-onBrand shadow-glow'
                              : 'border border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {bank.rails.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRail(r)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                            rail === r
                              ? 'border-brand/50 bg-brand/15 text-brand'
                              : 'border-line/80 bg-bg-input text-muted hover:border-brand/40 hover:text-white'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Deposit Amount */}
                  <div className="rounded-xl border border-line bg-bg-input p-3.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                    <div className="flex justify-between gap-2 text-[11px] text-muted">
                      <span className="font-medium">Transfer Amount ({fiat})</span>
                      <span className="tabular">
                        Est. Credit: <strong className="text-white">{usdtCredit.toFixed(2)} USDT</strong>
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="tabular text-lg font-bold text-muted">{bank.symbol}</span>
                      <input
                        type="number"
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="tabular w-full bg-transparent text-xl font-bold text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Beneficiary Details */}
                  <div className="space-y-2 rounded-2xl border border-line/80 bg-bg-input/60 p-3.5 text-xs">
                    <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                      Coinance Official Beneficiary Details
                    </div>
                    {[
                      { key: 'accName', label: 'Beneficiary Name', value: bank.accountName },
                      { key: 'accNum', label: 'Account / IBAN', value: bank.accountNumber },
                      { key: 'routing', label: bank.routingLabel, value: bank.routingCode },
                      { key: 'bank', label: 'Bank & Branch', value: bank.bankName },
                      { key: 'ref', label: 'Unique Reference Code (Mandatory)', value: refCode, highlight: true },
                    ].map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between gap-2 border-t border-line/60 pt-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] text-muted">{row.label}</div>
                          <div
                            className={`tabular truncate font-mono text-xs font-medium ${
                              row.highlight ? 'font-bold text-brand' : 'text-white'
                            }`}
                          >
                            {row.value}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(row.key, row.value)}
                          className="flex shrink-0 items-center gap-1 rounded-lg border border-line/80 bg-bg-card px-2.5 py-1 text-[10px] font-semibold text-muted transition-colors hover:border-brand/50 hover:text-white"
                        >
                          {copiedKey === row.key ? (
                            <>
                              <Check className="h-3 w-3 text-bull" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Optional UTR */}
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Bank UTR / Transaction Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={utrRef}
                      onChange={(e) => setUtrRef(e.target.value)}
                      placeholder="Enter UTR / wire confirmation number"
                      className="mt-1.5 h-10 w-full rounded-xl border border-line bg-bg-input px-3.5 text-xs text-white placeholder:text-muted transition-all focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 rounded-xl border border-bear/30 bg-bear/15 px-3.5 py-2.5 text-xs font-medium text-bear">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={loading}
                    className="tabular flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand to-brand-400 py-3 text-sm font-semibold text-onBrand shadow-glow transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    I Have Transferred {bank.symbol}
                    {fiatAmount.toLocaleString()}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

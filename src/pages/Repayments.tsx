import React, { useState, useEffect } from 'react';
import {
  ArrowDownLeft,
  Receipt,
  AlertTriangle,
  CheckCircle,
  CreditCard,
  Building2,
  ShieldCheck,
  ArrowLeft,
  ChevronRight
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Loan, ReceiptData } from '../types.ts';
import { ReceiptModal } from '../components/ReceiptModal.tsx';

interface RepaymentsProps {
  initialLoanId?: string | null;
}

export const Repayments: React.FC<RepaymentsProps> = ({ initialLoanId }) => {
  const { currentBranchId, setCurrentBranchId, branches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(true);
  const [selectedLoanId, setSelectedLoanId] = useState(initialLoanId || '');
  const [amountInput, setAmountInput] = useState('');
  const [transactionType, setTransactionType] = useState<'REJESHO' | 'FAINI'>('REJESHO');
  const [paymentMethod, setPaymentMethod] = useState('M-PESA');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Duplicate Warning Dialog state
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [allowDuplicateOverride, setAllowDuplicateOverride] = useState(false);

  // Completed Receipt state
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  const fetchActiveLoans = async () => {
    if (!currentBranchId) {
      setLoans([]);
      setLoadingLoans(false);
      return;
    }
    setLoadingLoans(true);
    try {
      const res = await api.getLoans({
        branchId: currentBranchId,
        status: 'ACTIVE'
      });
      setLoans(res);
      if (!selectedLoanId && res.length > 0) {
        setSelectedLoanId(res[0].id);
      } else if (res.length > 0 && !res.some((l: Loan) => l.id === selectedLoanId)) {
        setSelectedLoanId(res[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLoans(false);
    }
  };

  useEffect(() => {
    fetchActiveLoans();
  }, [currentBranchId]);

  useEffect(() => {
    if (initialLoanId) setSelectedLoanId(initialLoanId);
  }, [initialLoanId]);

  const selectedLoan = loans.find(l => l.id === selectedLoanId);

  const handlePaymentSubmit = async (e?: React.FormEvent, forceDuplicate = false) => {
    if (e) e.preventDefault();
    const amt = Number(amountInput);
    if (!selectedLoanId || isNaN(amt) || amt <= 0) {
      setError('Tafadhali weka kiasi sahihi cha malipo.');
      return;
    }

    setSubmitting(true);
    setError(null);

    // Generate unique client idempotency key
    const idempotencyKey = `pay_${selectedLoanId}_${amt}_${Date.now()}`;

    try {
      const res = await api.recordRepayment({
        loan_id: selectedLoanId,
        amount: amt,
        transaction_type: transactionType,
        payment_method: paymentMethod,
        details,
        idempotency_key: idempotencyKey,
        allow_same_day_duplicate: forceDuplicate || allowDuplicateOverride
      });

      if (res.duplicateWarning) {
        setDuplicateWarning(res.message || 'Tahadhari: Malipo yanayofanana yamepatikana leo.');
        setSubmitting(false);
        return;
      }

      // Success
      setActiveReceipt(res.receipt || null);
      setSuccessMessage(`Malipo ya TZS ${amt.toLocaleString()} yamehifadhiwa kikamilifu kwenye database! Stakabadhi Na: ${res.receipt?.receiptNo || res.receipt_no || 'STK'}`);
      setAmountInput('');
      setDetails('');
      setDuplicateWarning(null);
      setAllowDuplicateOverride(false);
      fetchActiveLoans();
    } catch (err: any) {
      if (err.message && err.message.includes('Tahadhari')) {
        setDuplicateWarning(err.message);
      } else {
        setError(err.message || 'Kurekodi malipo kumeshindikana.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ArrowDownLeft className="h-6 w-6 text-purple-700" />
            Kupokea Marejesho & Faini
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kurekodi malipo ya mkopo, ukokotoaji wa salio papo hapo na stakabadhi rasmi
          </p>
        </div>
      </div>

      {!currentBranchId || !currentBranch ? (
        <div className="bg-white p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-purple-900">
            <Building2 className="h-5 w-5 text-purple-700" />
            <h3 className="font-extrabold text-sm sm:text-base">Chagua Tawi la Kuingia Ndani Yake</h3>
          </div>
          <p className="text-xs text-slate-500">
            Kwa usalama wa kutochanganya marejesho kati ya matawi, tafadhali ingia ndani ya chumba cha tawi husika kwanza:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
            {availableBranches.map((b) => (
              <button
                key={b.id}
                onClick={() => setCurrentBranchId(b.id)}
                className="flex items-center justify-between p-3 rounded-xl border border-purple-200 bg-purple-50/50 hover:bg-purple-100/80 transition text-left cursor-pointer active:scale-98"
              >
                <div>
                  <div className="font-bold text-xs text-purple-950">{b.name}</div>
                  <div className="text-[11px] text-purple-700 font-semibold">{b.region}, {b.district}</div>
                </div>
                <ChevronRight className="h-4 w-4 text-purple-600 shrink-0 ml-2" />
              </button>
            ))}
          </div>
        </div>
      ) : (
      <>
      <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-purple-100 shadow-2xs text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold shrink-0">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <span className="font-extrabold text-slate-900 text-sm truncate block">{currentBranch.name}</span>
            <span className="text-[11px] text-slate-500">Unapokea marejesho ya wateja wa tawi hili pekee</span>
          </div>
        </div>
        {availableBranches.length > 1 && (
          <button
            onClick={() => setCurrentBranchId('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition text-xs cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Toka Tawi (Rudi Nje)</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Payment Entry Form */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-purple-100 shadow-xs">
          <h2 className="font-bold text-base text-slate-900 mb-4 flex items-center gap-2">
            <Receipt className="h-5 w-5 text-purple-700" />
            Fomu ya Malipo ya Mteja
          </h2>

          {successMessage && (
            <div className="mb-4 rounded-xl bg-emerald-50 p-3.5 text-xs font-bold text-emerald-800 border border-emerald-300 flex items-center gap-2 animate-in fade-in">
              <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 p-3.5 text-xs font-semibold text-red-700 border border-red-200">
              {error}
            </div>
          )}

          {duplicateWarning && (
            <div className="mb-5 rounded-xl bg-amber-50 p-4 border border-amber-300 text-amber-900 text-xs space-y-3 animate-in fade-in">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <p className="font-semibold">{duplicateWarning}</p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-amber-200">
                <button
                  type="button"
                  onClick={() => setDuplicateWarning(null)}
                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Ghairi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllowDuplicateOverride(true);
                    handlePaymentSubmit(undefined, true);
                  }}
                  className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800"
                >
                  Ndio, Pokea Tena (Ruhusu)
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            {/* Select Loan */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Chagua Mkopo / Mteja Wenye Deni *
              </label>
              {loadingLoans ? (
                <div className="text-xs text-slate-400">Inapakia mikopo hai...</div>
              ) : (
                <select
                  required
                  value={selectedLoanId}
                  onChange={(e) => setSelectedLoanId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm font-semibold text-slate-900 focus:border-purple-600 focus:outline-hidden"
                >
                  {loans.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.reference_no} — {l.first_name} {l.last_name} ({l.phone}) | Baki: TZS {Number(l.remaining_balance).toLocaleString()}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Transaction Type & Payment Method */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Aina ya Muamala (Transaction Type) *
                </label>
                <select
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-bold text-purple-900 focus:border-purple-600"
                >
                  <option value="REJESHO">REJESHO (Loan Repayment)</option>
                  <option value="FAINI">FAINI (Penalty / Fine)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Njia ya Malipo ya Tawi *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-bold text-slate-800 focus:border-purple-600 bg-white"
                >
                  {/* Dynamic Branch Methods */}
                  {(() => {
                    const branchMethods = currentBranch?.payment_methods && currentBranch.payment_methods.length > 0
                      ? currentBranch.payment_methods.map(m => m.replace(/_/g, ' '))
                      : ['M-PESA', 'TIGO PESA', 'AIRTEL MONEY', 'HALOPESA', 'TPESA', 'CASH', 'NMB', 'CRDB'];

                    // Also check custom channels
                    const customChans = currentBranch?.payment_details?.CUSTOM_CHANNELS || [];
                    const allOpts = [...branchMethods];
                    customChans.forEach((c: any) => {
                      if (c.name && !allOpts.includes(c.name)) allOpts.push(c.name);
                    });

                    return allOpts.map(m => (
                      <option key={m} value={m}>
                        {m === 'CASH' ? 'CASH (Fedha Taslimu Kaunta)' : m}
                      </option>
                    ));
                  })()}
                </select>
              </div>
            </div>

            {/* Branch Payment Details helper banner */}
            {(() => {
              const pKey = paymentMethod.replace(/ /g, '_');
              const dt = currentBranch?.payment_details?.[pKey] || currentBranch?.payment_details?.[paymentMethod];
              const num = dt?.till_number || dt?.phone || dt?.account_number;
              const name = dt?.account_name;

              if (paymentMethod === 'CASH') {
                return (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-[11px] font-semibold text-emerald-800 flex items-center justify-between">
                    <span>💵 Malipo ya Fedha Taslimu (Kaunta / Ofisini)</span>
                    <span className="text-[10px] text-emerald-600 font-normal">{dt?.instructions || 'Mpe mteja risiti papo hapo'}</span>
                  </div>
                );
              }

              if (num || name) {
                return (
                  <div className="rounded-xl bg-purple-50 border border-purple-200 p-2.5 text-xs text-purple-950 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-purple-700">Taarifa ya Akaunti ya Tawi:</span>
                      {num && <span className="font-mono font-black text-slate-900 bg-white px-2 py-0.5 rounded border border-purple-200">{num}</span>}
                      {name && <span className="font-semibold text-slate-700">({name})</span>}
                    </div>
                    <span className="text-[10px] text-purple-700 italic">Hakikisha mteja amelipa kwenye namba hii</span>
                  </div>
                );
              }
              return null;
            })()}

            {/* Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Kiasi Kilichopokelewa (TZS) *
              </label>
              <input
                type="number"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Mfano: 25000"
                className="w-full rounded-xl border border-slate-300 p-3 text-base font-mono font-bold text-purple-950 focus:border-purple-600 focus:outline-hidden"
              />
            </div>

            {/* Details */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Maelezo / Namba ya Muamala wa Simu (Kumbukumbu)
              </label>
              <input
                type="text"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Mfano: MPESA Ref QA789123XZ au maelezo ya rejesho"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm focus:border-purple-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || loans.length === 0}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-700 py-3.5 px-4 text-sm font-bold text-white shadow-lg shadow-purple-200 hover:bg-purple-800 focus:outline-hidden active:scale-98 transition disabled:opacity-50 mt-4"
            >
              {submitting ? 'Inarekodi na Kutoa Stakabadhi...' : 'Thibitisha na Toa Stakabadhi'}
            </button>
          </form>
        </div>

        {/* Live Loan Calculation Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-purple-900 text-white p-6 rounded-2xl shadow-md border border-purple-800">
            <h3 className="font-extrabold text-sm uppercase tracking-wider text-purple-200 mb-4 flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              Taarifa za Mkopo Uliochaguliwa
            </h3>

            {selectedLoan ? (
              <div className="space-y-4 text-xs">
                <div>
                  <span className="text-purple-300">Namba ya Kumbukumbu:</span>
                  <p className="font-mono font-extrabold text-base text-white">{selectedLoan.reference_no}</p>
                </div>

                <div>
                  <span className="text-purple-300">Jina la Mteja:</span>
                  <p className="font-bold text-sm text-white">{selectedLoan.first_name} {selectedLoan.last_name}</p>
                  <p className="font-mono text-purple-300">{selectedLoan.phone}</p>
                </div>

                <div className="pt-3 border-t border-purple-800 grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-purple-300">Jumla ya Mkopo:</span>
                    <p className="font-mono font-bold text-sm">TZS {Number(selectedLoan.total_payable).toLocaleString()}</p>
                  </div>
                  <div>
                    <span className="text-purple-300">Kiasi Kilicholipwa:</span>
                    <p className="font-mono font-bold text-sm text-emerald-300">TZS {Number(selectedLoan.paid_amount).toLocaleString()}</p>
                  </div>
                </div>

                {/* Calculation preview */}
                <div className="p-4 rounded-xl bg-purple-950/60 border border-purple-800 space-y-2 mt-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-purple-300">Deni Kabla ya Kulipa:</span>
                    <span className="font-mono font-bold text-white">
                      TZS {Number(selectedLoan.remaining_balance).toLocaleString()}
                    </span>
                  </div>

                  {amountInput && Number(amountInput) > 0 && (
                    <>
                      <div className="flex justify-between items-center text-xs text-emerald-300">
                        <span>Malipo ya Sasa:</span>
                        <span className="font-mono font-bold">
                          - TZS {Number(amountInput).toLocaleString()}
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-sm font-bold pt-2 border-t border-purple-800 text-white">
                        <span>Deni Baada ya Malipo:</span>
                        <span className="font-mono text-base font-extrabold text-amber-300">
                          TZS {Math.max(0, Number(selectedLoan.remaining_balance) - Number(amountInput)).toLocaleString()}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-purple-300 italic">
                Tafadhali chagua mkopo kwenye fomu ili kuona mahesabu.
              </p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-white border border-purple-100 text-xs text-slate-600 space-y-2">
            <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Uthibitisho wa Kifedha
            </h4>
            <p>
              Kila muamala unaopelekwa unarekodiwa katika ledger ya BakiKuu ya tawi na huwezi kurekebishwa bila mchakato rasmi wa ukaguzi (Marekebisho).
            </p>
          </div>
        </div>
      </div>
      </>
      )}

      {/* Official Receipt Modal */}
      <ReceiptModal
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};

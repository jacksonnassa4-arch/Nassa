import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Search,
  Filter,
  Calendar,
  AlertOctagon,
  Eye,
  CheckCircle,
  X
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Repayment, ReceiptData } from '../types.ts';
import { ReceiptModal } from '../components/ReceiptModal.tsx';

export const Transactions: React.FC = () => {
  const { currentBranchId } = useAuth();
  const [transactions, setTransactions] = useState<Repayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [todayOnly, setTodayOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Selected receipt modal
  const [viewReceipt, setViewReceipt] = useState<ReceiptData | null>(null);

  // Correction request modal
  const [correctionTarget, setCorrectionTarget] = useState<Repayment | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [submittingCorr, setSubmittingCorr] = useState(false);
  const [corrSuccess, setCorrSuccess] = useState(false);

  const fetchTransactions = async () => {
    setLoading(true);
    try {
      const res = await api.getTransactions({
        branchId: currentBranchId || undefined,
        todayOnly: todayOnly ? 'true' : undefined,
        type: typeFilter || undefined,
        method: methodFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setTransactions(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [currentBranchId, todayOnly, typeFilter, methodFilter, startDate, endDate]);

  const openReceiptFromTx = (tx: Repayment) => {
    setViewReceipt({
      receiptNo: tx.receipt_no,
      date: tx.created_at,
      customerName: `${tx.first_name || ''} ${tx.last_name || ''}`,
      customerPhone: tx.phone || '',
      loanReference: tx.loan_reference || '',
      branchName: tx.branch_name || '',
      companyName: tx.company_name || 'Microfinance',
      transactionType: tx.transaction_type,
      paymentMethod: tx.payment_method,
      amountReceived: tx.amount,
      debtBefore: tx.debt_before,
      debtAfter: tx.debt_after,
      receivedBy: tx.recorded_by_name || 'Afisa wa Tawi',
      details: tx.details
    });
  };

  const handleRequestCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionTarget || !correctionReason.trim()) return;

    setSubmittingCorr(true);
    try {
      await api.requestCorrection({
        transaction_id: correctionTarget.id,
        transaction_type: 'REPAYMENT',
        reason: correctionReason
      });
      setCorrSuccess(true);
      setTimeout(() => {
        setCorrectionTarget(null);
        setCorrectionReason('');
        setCorrSuccess(false);
      }, 1500);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSubmittingCorr(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="h-6 w-6 text-purple-700" />
            Miamala ya Wateja (Transaction History)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kumbukumbu zote za marejesho, faini na stakabadhi za fedha
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Kipindi</label>
          <button
            onClick={() => setTodayOnly(!todayOnly)}
            className={`w-full rounded-xl py-2 px-3 text-xs font-bold transition border ${
              todayOnly
                ? 'bg-purple-700 text-white border-purple-700'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {todayOnly ? '✓ Ya Leo Pekee' : 'Miamala Yote'}
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Aina ya Muamala</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-2 text-xs font-semibold"
          >
            <option value="">Zote (REJESHO & FAINI)</option>
            <option value="REJESHO">REJESHO</option>
            <option value="FAINI">FAINI</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Njia ya Malipo</label>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-2 text-xs font-semibold"
          >
            <option value="">Njia Zote</option>
            <option value="M-PESA">M-PESA</option>
            <option value="TIGO PESA">TIGO PESA</option>
            <option value="AIRTEL MONEY">AIRTEL MONEY</option>
            <option value="HALOPESA">HALOPESA</option>
            <option value="TPESA">TPESA</option>
            <option value="CASH">CASH</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Kuanzia Tarehe</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-1.5 text-xs font-semibold"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Hadi Tarehe</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-1.5 text-xs font-semibold"
          />
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 font-semibold text-sm">
            Inapakia miamala...
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Receipt className="mx-auto h-12 w-12 text-slate-300 mb-2" />
            <p className="font-semibold text-sm text-slate-600">Hakuna miamala iliyopatikana.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                <tr>
                  <th className="py-3.5 px-4">Stakabadhi / Mkopo</th>
                  <th className="py-3.5 px-4">Mteja</th>
                  <th className="py-3.5 px-4">Aina</th>
                  <th className="py-3.5 px-4">Njia</th>
                  <th className="py-3.5 px-4 text-right">Kiasi</th>
                  <th className="py-3.5 px-4 text-right">Kabla</th>
                  <th className="py-3.5 px-4 text-right">Baada</th>
                  <th className="py-3.5 px-4">Tarehe & Saa</th>
                  <th className="py-3.5 px-4">Mhudumu</th>
                  <th className="py-3.5 px-4 text-center">Vitendo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`hover:bg-purple-50/40 transition cursor-pointer ${
                      tx.is_reversed ? 'bg-rose-50/60 line-through opacity-75' : ''
                    }`}
                    onClick={() => openReceiptFromTx(tx)}
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-purple-950">
                      <div>{tx.receipt_no}</div>
                      <span className="text-[10px] text-slate-400 font-mono">{tx.loan_reference}</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold text-slate-900">
                      {tx.first_name} {tx.last_name}
                      <span className="block text-[11px] font-mono text-slate-400">{tx.phone}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                        tx.transaction_type === 'REJESHO' ? 'bg-purple-100 text-purple-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-slate-700">
                      {tx.payment_method}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-extrabold text-xs text-emerald-800">
                      TZS {Number(tx.amount).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-500">
                      TZS {Number(tx.debt_before).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-bold text-purple-950">
                      TZS {Number(tx.debt_after).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 font-mono whitespace-nowrap">
                      {new Date(tx.created_at).toLocaleString('sw-TZ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {tx.recorded_by_name || 'Afisa'}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => openReceiptFromTx(tx)}
                          title="Fungua Stakabadhi"
                          className="rounded-lg p-1.5 text-purple-700 hover:bg-purple-100 transition"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {!tx.is_reversed && (
                          <button
                            onClick={() => {
                              setCorrectionTarget(tx);
                              setCorrectionReason('');
                            }}
                            title="Omba Kufuta / Kurekebisha"
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100 transition"
                          >
                            <AlertOctagon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: CORRECTION REQUEST */}
      {correctionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-rose-100 text-rose-800 mb-4">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <AlertOctagon className="h-5 w-5 text-rose-600" />
                Ombi la Kufuta / Kurekebisha Muamala
              </h3>
              <button onClick={() => setCorrectionTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {corrSuccess ? (
              <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold text-center">
                Ombi limewasilishwa kwa Msimamizi wa Kampuni!
              </div>
            ) : (
              <form onSubmit={handleRequestCorrectionSubmit} className="space-y-4">
                <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-700 space-y-1">
                  <p><strong>Stakabadhi:</strong> {correctionTarget.receipt_no}</p>
                  <p><strong>Mteja:</strong> {correctionTarget.first_name} {correctionTarget.last_name}</p>
                  <p><strong>Kiasi:</strong> TZS {Number(correctionTarget.amount).toLocaleString()}</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Sababu ya Kuomba Marekebisho *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Eleza kwanini muamala huu unapaswa kurekebishwa au kufutwa..."
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                  <p className="text-[11px] text-slate-400 mt-1 italic">
                    Kumbuka: Muamala hautafutwa moja kwa moja bila idhini ya Msimamizi (Company Admin).
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCorrectionTarget(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCorr}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {submittingCorr ? 'Inatuma...' : 'Tuma Ombi la Marekebisho'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        receipt={viewReceipt}
        onClose={() => setViewReceipt(null)}
      />
    </div>
  );
};

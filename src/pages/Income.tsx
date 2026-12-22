import React, { useState, useEffect } from 'react';
import { TrendingUp, Plus, X, CheckCircle, Building2, ArrowLeft, ChevronRight, Lock } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export const Income: React.FC = () => {
  const { currentBranchId, setCurrentBranchId, branches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);

  const [incomes, setIncomes] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchIncomeData = async () => {
    if (!currentBranchId) {
      setIncomes([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [incRes, catRes] = await Promise.all([
        api.getIncome({ branchId: currentBranchId }),
        api.getCategories()
      ]);
      setIncomes(incRes);
      const incCats = catRes.filter((c: any) => c.type === 'INCOME');
      setCategories(incCats);
      if (incCats.length > 0 && !category) setCategory(incCats[0].name);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncomeData();
  }, [currentBranchId]);

  const totalIncome = incomes.reduce((acc, cur) => acc + Number(cur.amount), 0);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0 || !category) {
      setError('Tafadhali jaza kiasi na kitengo.');
      return;
    }

    if (!currentBranchId) {
      setError('Tafadhali ingia ndani ya tawi husika kwanza.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.addIncome({
        branch_id: currentBranchId,
        amount: Number(amount),
        category,
        payment_method: paymentMethod,
        details
      });
      setIsAddOpen(false);
      setSuccessMessage(`Mapato ya TZS ${Number(amount).toLocaleString()} (${category}) yamehifadhiwa kikamilifu kwenye database!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      setAmount('');
      setDetails('');
      fetchIncomeData();
    } catch (err: any) {
      setError(err.message || 'Kuhifadhi mapato kumeshindikana.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Prominent Success Notification */}
      {successMessage && (
        <div className="rounded-2xl bg-emerald-500/15 border-2 border-emerald-500/40 p-4 text-emerald-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
              <CheckCircle className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{successMessage}</p>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-800 hover:text-emerald-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-emerald-600" />
            Mapato Mengineyo (Income)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ada za fomu, usajili na mapato yasiyohusika moja kwa moja na marejesho ya mikopo
          </p>
        </div>
        {currentBranchId && (
          <button
            onClick={() => {
              setError(null);
              setIsAddOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-purple-200 hover:bg-purple-800 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Rekodi Mapato Mpya
          </button>
        )}
      </div>

      {/* Branch Room Guard / Active Branch Banner */}
      {!currentBranchId || !currentBranch ? (
        <div className="bg-white p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-purple-900">
            <Building2 className="h-5 w-5 text-purple-700" />
            <h3 className="font-extrabold text-sm sm:text-base">Chagua Tawi la Kuingia Ndani Yake</h3>
          </div>
          <p className="text-xs text-slate-500">
            Ili kuzuia kuchanganya mapato kati ya matawi, tafadhali ingia ndani ya chumba cha tawi husika kwanza:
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
              <span className="text-[11px] text-slate-500">Mapato yanarekodiwa kwa tawi hili pekee</span>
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

      {/* Summary Card */}
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex items-center justify-between">
        <div>
          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider block">
            Jumla ya Mapato Yaliyorekodiwa
          </span>
          <p className="text-2xl sm:text-3xl font-extrabold font-mono text-emerald-950 mt-1">
            TZS {totalIncome.toLocaleString()}
          </p>
        </div>
        <span className="text-xs font-semibold text-emerald-800 bg-white/70 px-3 py-1.5 rounded-xl border border-emerald-200">
          Miamala {incomes.length}
        </span>
      </div>

      {/* Income Table */}
      <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm font-semibold">Inapakia mapato...</div>
        ) : incomes.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <TrendingUp className="mx-auto h-12 w-12 text-slate-300 mb-2" />
            <p className="font-semibold text-sm text-slate-600">Hakuna mapato yaliyorekodiwa.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                <tr>
                  <th className="py-3.5 px-4">Tarehe & Saa</th>
                  <th className="py-3.5 px-4">Kitengo (Category)</th>
                  <th className="py-3.5 px-4">Njia ya Malipo</th>
                  <th className="py-3.5 px-4">Tawi</th>
                  <th className="py-3.5 px-4">Maelezo</th>
                  <th className="py-3.5 px-4 text-right">Kiasi</th>
                  <th className="py-3.5 px-4">Mhudumu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incomes.map((inc) => (
                  <tr key={inc.id} className="hover:bg-purple-50/40 transition">
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                      {new Date(inc.created_at).toLocaleString('sw-TZ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold text-slate-900">
                      {inc.category}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-slate-700">
                      {inc.payment_method}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {inc.branch_name}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {inc.details || '-'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-extrabold text-xs text-emerald-800">
                      TZS {Number(inc.amount).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {inc.recorded_by_name || 'Afisa'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}

      {/* MODAL: ADD INCOME */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100 mb-4">
              <h3 className="font-bold text-base text-slate-900">Rekodi Mapato Mpya</h3>
              <button onClick={() => setIsAddOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-xl bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
                {error}
              </div>
            )}

            <form onSubmit={handleAddSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kitengo cha Mapato *</label>
                <select
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600"
                >
                  {categories.map((c: any) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  <option value="Mapato Mengineyo">Mapato Mengineyo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kiasi (TZS) *</label>
                <input
                  type="number"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Mfano: 15000"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-mono font-bold focus:border-purple-600"
                />
              </div>

              {/* Locked Active Branch Indicator */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="h-4 w-4 text-purple-700 shrink-0" />
                  <span className="text-xs font-bold text-purple-950 truncate">Tawi: {currentBranch?.name}</span>
                </div>
                <span className="text-[10px] font-bold text-purple-800 bg-purple-200/70 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0">
                  <Lock className="h-3 w-3" /> Tawi Hili
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Njia ya Malipo ya Tawi</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 bg-white"
                >
                  {(() => {
                    const curB = currentBranch;
                    const branchMethods = curB?.payment_methods && curB.payment_methods.length > 0
                      ? curB.payment_methods.map(m => m.replace(/_/g, ' '))
                      : ['CASH', 'M-PESA', 'TIGO PESA', 'AIRTEL MONEY', 'NMB', 'CRDB'];

                    const customChans = curB?.payment_details?.CUSTOM_CHANNELS || [];
                    const allOpts = [...branchMethods];
                    customChans.forEach((c: any) => {
                      if (c.name && !allOpts.includes(c.name)) allOpts.push(c.name);
                    });

                    return allOpts.map(m => (
                      <option key={m} value={m}>
                        {m === 'CASH' ? 'CASH (Fedha Taslimu)' : m}
                      </option>
                    ));
                  })()}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Maelezo</label>
                <input
                  type="text"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Maelezo ya ziada..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  {submitting ? 'Inahifadhi...' : 'Hifadhi Mapato'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

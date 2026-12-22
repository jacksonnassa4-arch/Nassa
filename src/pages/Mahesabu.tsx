import React, { useState, useEffect } from 'react';
import { BarChart3, Building2, ArrowLeft, Lock } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export const Mahesabu: React.FC = () => {
  const { branches, currentBranchId, setCurrentBranchId, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);

  const [branchFilter, setBranchFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchMahesabu = async () => {
    setLoading(true);
    try {
      const effectiveBranchId = currentBranchId || branchFilter || undefined;
      const res = await api.getMahesabu({
        branchId: effectiveBranchId,
        startDate: startDate || undefined,
        endDate: endDate || undefined
      });
      setSummary(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMahesabu();
  }, [currentBranchId, branchFilter, startDate, endDate]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-purple-700" />
            {currentBranchId && currentBranch ? `Mahesabu ya ${currentBranch.name}` : 'Mahesabu ya Kampuni (Financial Statement)'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {currentBranchId && currentBranch
              ? `Muhtasari wa kifedha wa tawi la ${currentBranch.name} pekee`
              : 'Muhtasari wa juu wa kifedha wa kampuni kwa ujumla, tofauti na BakiKuu ya tawi moja'}
          </p>
        </div>
        {currentBranchId && availableBranches.length > 1 && (
          <button
            onClick={() => setCurrentBranchId('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition text-xs cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Toka Tawi (Rudi Nje)</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
        {currentBranchId && currentBranch ? (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Tawi (Linalofanyiwa Kazi)</label>
            <div className="w-full rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs font-bold text-purple-950 flex items-center justify-between">
              <span className="flex items-center gap-1.5 truncate">
                <Building2 className="h-3.5 w-3.5 text-purple-700 shrink-0" />
                <span className="truncate">{currentBranch.name}</span>
              </span>
              <Lock className="h-3 w-3 text-purple-700 shrink-0" />
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Chuja Tawi</label>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2 text-xs font-semibold"
            >
              <option value="">Matawi Yote (Company-wide)</option>
              {availableBranches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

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

      {loading && !summary ? (
        <div className="p-12 text-center text-slate-400 font-semibold text-sm">Inakusanya mahesabu...</div>
      ) : summary && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white p-5 border border-purple-100 shadow-2xs">
            <span className="text-xs font-bold text-slate-400 uppercase">Mikopo Iliyotolewa</span>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
              TZS {Number(summary.mikopoIliyotolewa || 0).toLocaleString()}
            </p>
            <span className="text-xs text-slate-500 mt-1 block">Jumla ya mtaji uliotolewa</span>
          </div>

          <div className="rounded-2xl bg-white p-5 border border-purple-100 shadow-2xs">
            <span className="text-xs font-bold text-purple-700 uppercase">Tarajio la Faida (Riba)</span>
            <p className="text-2xl font-extrabold font-mono text-purple-950 mt-1">
              TZS {Number(summary.tarajioFaidaMikopo || 0).toLocaleString()}
            </p>
            <span className="text-xs text-purple-700 mt-1 block">Riba inayotarajiwa kutoka mikopo</span>
          </div>

          <div className="rounded-2xl bg-white p-5 border border-purple-100 shadow-2xs">
            <span className="text-xs font-bold text-rose-700 uppercase">Madeni Yaliyobaki Mitaani</span>
            <p className="text-2xl font-extrabold font-mono text-rose-900 mt-1">
              TZS {Number(summary.jumlaMadeniYaliyobaki || 0).toLocaleString()}
            </p>
            <span className="text-xs text-rose-600 mt-1 block">Mtaji + Riba inayodaiwa</span>
          </div>

          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5">
            <span className="text-xs font-bold text-emerald-800 uppercase">Marejesho Yaliyopokelewa</span>
            <p className="text-2xl font-extrabold font-mono text-emerald-950 mt-1">
              TZS {Number(summary.marejeshoJumla || 0).toLocaleString()}
            </p>
            <div className="text-[11px] text-emerald-800 mt-2 space-y-0.5">
              <p>Msingi: TZS {Number(summary.marejeshoMsingi || 0).toLocaleString()}</p>
              <p>Faida: TZS {Number(summary.marejeshoFaida || 0).toLocaleString()}</p>
              <p>Faini: TZS {Number(summary.marejeshoFaini || 0).toLocaleString()}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-5 border border-purple-100 shadow-2xs">
            <span className="text-xs font-bold text-slate-400 uppercase">Mapato Mengineyo</span>
            <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
              TZS {Number(summary.mapato || 0).toLocaleString()}
            </p>
            <span className="text-xs text-slate-500 mt-1 block">Ada ya fomu na usajili</span>
          </div>

          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5">
            <span className="text-xs font-bold text-rose-800 uppercase">Matumizi & Tolea</span>
            <p className="text-2xl font-extrabold font-mono text-rose-950 mt-1">
              TZS {Number(summary.matumizi || 0).toLocaleString()}
            </p>
            <span className="text-xs text-rose-700 mt-1 block">
              Gharama za Tolea: TZS {Number(summary.toleaFee || 0).toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import {
  Calculator,
  Lock,
  Unlock,
  Building2,
  Info,
  ArrowLeft,
  ChevronRight
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { BakiKuuData } from '../types.ts';

export const BakiKuu: React.FC = () => {
  const { currentBranchId, setCurrentBranchId, branches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const branchObj = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);

  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [bakiData, setBakiData] = useState<BakiKuuData | null>(null);
  const [loading, setLoading] = useState(true);

  // Close Day dialog
  const [isCloseOpen, setIsCloseOpen] = useState(false);
  const [closeNotes, setCloseNotes] = useState('');
  const [isReopenOpen, setIsReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const fetchBakiKuu = async () => {
    if (!currentBranchId) {
      setBakiData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getBakiKuu(currentBranchId, selectedDate);
      setBakiData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBakiKuu();
  }, [currentBranchId, selectedDate]);

  const handleCloseDay = async () => {
    if (!currentBranchId) return;
    try {
      await api.closeBakiKuuDay({
        branchId: currentBranchId,
        date: selectedDate,
        notes: closeNotes
      });
      setIsCloseOpen(false);
      setCloseNotes('');
      fetchBakiKuu();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleReopenDay = async () => {
    if (!currentBranchId) return;
    if (!reopenReason.trim()) {
      alert('Tafadhali toa sababu ya kufungua tena siku.');
      return;
    }
    try {
      await api.reopenBakiKuuDay({
        branchId: currentBranchId,
        date: selectedDate,
        reason: reopenReason
      });
      setIsReopenOpen(false);
      setReopenReason('');
      fetchBakiKuu();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Calculator className="h-6 w-6 text-purple-700" />
            BakiKuu (Daily Cash Account)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Mizania ya kila siku ya fedha taslimu ya tawi, upatanisho na kufunga siku
          </p>
        </div>

        {/* Date picker only (branch locked to currentBranchId) */}
        {currentBranchId && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700"
            />
          </div>
        )}
      </div>

      {/* Branch Room Guard / Active Branch Banner */}
      {!currentBranchId || !branchObj ? (
        <div className="bg-white p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-purple-900">
            <Building2 className="h-5 w-5 text-purple-700" />
            <h3 className="font-extrabold text-sm sm:text-base">Chagua Tawi la Kuingia Ndani Yake</h3>
          </div>
          <p className="text-xs text-slate-500">
            Kwa usalama wa mahesabu ya fedha taslimu, tafadhali ingia ndani ya chumba cha tawi husika kwanza:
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
            <span className="font-extrabold text-slate-900 text-sm truncate block">{branchObj.name}</span>
            <span className="text-[11px] text-slate-500">Mizania ya BakiKuu ya tawi hili pekee</span>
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

      {/* Formula & Rule Info Card */}
      <div className="rounded-2xl bg-purple-50/70 border border-purple-200 p-4 text-xs text-purple-900 flex items-start gap-3">
        <Info className="h-5 w-5 text-purple-700 shrink-0 mt-0.5" />
        <div>
          <strong className="block font-bold">Mfumo wa Mahesabu wa BakiKuu (Reconciliation Formula):</strong>
          <code className="font-mono text-purple-950 font-bold block mt-1">
            Lala Leo = Lala Jana + Mapato + Marejesho ya Msingi + Faida + Faini - Matumizi - Mikopo Iliyotolewa
          </code>
          <p className="mt-1 text-purple-800 text-[11px]">
            Marejesho ya msingi wa mkopo hayatambuliki kama mapato ya kawaida; yanaingia kwenye mtiririko wa kurejesha mtaji.
          </p>
        </div>
      </div>

      {loading && !bakiData ? (
        <div className="p-12 text-center text-slate-400 font-semibold text-sm">
          Inakusanya mahesabu ya BakiKuu...
        </div>
      ) : bakiData && (
        <div className="space-y-6">
          {/* Main Statement Card */}
          <div className="rounded-3xl bg-white border border-purple-100 shadow-md overflow-hidden">
            <div className="bg-purple-900 text-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <span className="text-xs uppercase font-extrabold text-purple-200 tracking-wider">
                  Mizania ya Tarehe: {bakiData.reportDate}
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold mt-0.5">
                  {branchObj?.name}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {bakiData.isClosed ? (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-bold">
                    <Lock className="h-3.5 w-3.5" /> Siku Imefungwa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 text-xs font-bold">
                    <Unlock className="h-3.5 w-3.5" /> Bado Haijafungwa
                  </span>
                )}
              </div>
            </div>

            {/* Reconciliation Rows */}
            <div className="p-6 divide-y divide-slate-100 space-y-1">
              {/* Lala Jana */}
              <div className="py-3 flex justify-between items-center text-sm">
                <span className="font-bold text-slate-800">1. Lala Jana (Salio Lililolala Jana):</span>
                <span className="font-mono font-bold text-base text-slate-900">
                  TZS {bakiData.lalaJana.toLocaleString()}
                </span>
              </div>

              {/* Inflows */}
              <div className="py-3 space-y-2 bg-emerald-50/40 p-4 rounded-xl border border-emerald-100 my-2">
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider block">
                  + Fedha Zilizoingia Leo (Inflows):
                </span>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Marejesho ya Msingi wa Mkopo:</span>
                  <span className="font-mono font-semibold">TZS {bakiData.marejeshoMsingi.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Faida ya Mikopo (Riba):</span>
                  <span className="font-mono font-semibold">TZS {bakiData.faidaYaMkopo.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Faini Zilizoingia:</span>
                  <span className="font-mono font-semibold">TZS {bakiData.faini.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Mapato Mengineyo (Ada):</span>
                  <span className="font-mono font-semibold">TZS {bakiData.mapato.toLocaleString()}</span>
                </div>
              </div>

              {/* Outflows */}
              <div className="py-3 space-y-2 bg-rose-50/40 p-4 rounded-xl border border-rose-100 my-2">
                <span className="text-xs font-bold text-rose-800 uppercase tracking-wider block">
                  - Fedha Zilizotoka Leo (Outflows):
                </span>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Mikopo Iliyotolewa kwa Wateja:</span>
                  <span className="font-mono font-semibold text-rose-700">
                    - TZS {bakiData.mikopoIliyotolewa.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-slate-700">
                  <span>Matumizi ya Uendeshaji:</span>
                  <span className="font-mono font-semibold text-rose-700">
                    - TZS {bakiData.matumizi.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Lala Leo (Closing) */}
              <div className="py-4 flex justify-between items-center text-base sm:text-lg font-extrabold bg-purple-50 p-4 rounded-2xl border border-purple-200 mt-3">
                <span className="text-purple-950">Lala Leo (Mizania ya Kufunga Siku):</span>
                <span className="font-mono text-xl sm:text-2xl text-purple-900">
                  TZS {bakiData.lalaLeo.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Actions: Close Day / Reopen */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {bakiData.isClosed ? `Imefungwa rasmi na: ${bakiData.snapshotInfo?.closed_by || 'Msimamizi'}` : 'Siku bado ipo wazi kwa miamala.'}
              </span>
              <div className="flex gap-2">
                {bakiData.isClosed ? (
                  <button
                    onClick={() => setIsReopenOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 transition"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    Fungua Tena Siku (Reopen)
                  </button>
                ) : (
                  <button
                    onClick={() => setIsCloseOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800 transition"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Funga Siku (Close Day)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {/* CLOSE DAY MODAL */}
      {isCloseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 mb-2">Thibitisha Kufunga Siku</h3>
            <p className="text-xs text-slate-500 mb-4">
              Kufunga siku kutarekodi picha rasmi ya BakiKuu (Lala Leo). Mabadiliko yoyote baada ya hapa yatahitaji idhini rasmi.
            </p>
            <textarea
              rows={2}
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              placeholder="Maoni au maelezo ya kufunga siku..."
              className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 mb-4"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsCloseOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Ghairi
              </button>
              <button
                onClick={handleCloseDay}
                className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800"
              >
                Funga Siku Sasa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REOPEN DAY MODAL */}
      {isReopenOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 mb-2">Fungua Tena Siku Iliyofungwa</h3>
            <p className="text-xs text-rose-600 font-medium mb-3">
              Tahadhari: Kufungua tena siku iliyofungwa kunahitaji sababu ya lazima na kutaingizwa kwenye kumbukumbu ya ukaguzi (Audit Log).
            </p>
            <textarea
              required
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Weka sababu ya ukaguzi au marekebisho..."
              className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 mb-4"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsReopenOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                Ghairi
              </button>
              <button
                onClick={handleReopenDay}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
              >
                Thibitisha Kufungua
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

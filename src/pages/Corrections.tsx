import React, { useState, useEffect } from 'react';
import { AlertOctagon, CheckCircle2, XCircle, Clock, ShieldCheck, X } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface CorrectionsProps {
  onRefreshPendingCount?: () => void;
}

export const Corrections: React.FC<CorrectionsProps> = ({ onRefreshPendingCount }) => {
  const { user } = useAuth();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReq, setSelectedReq] = useState<any | null>(null);
  const [actionType, setActionType] = useState<'approve' | 'reject'>('approve');
  const [reviewNotes, setReviewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchCorrections = async () => {
    setLoading(true);
    try {
      const res = await api.getCorrections();
      setRequests(res);
      if (onRefreshPendingCount) onRefreshPendingCount();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCorrections();
  }, []);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq) return;

    setSubmitting(true);
    try {
      if (actionType === 'approve') {
        await api.approveCorrection(selectedReq.id, reviewNotes);
      } else {
        await api.rejectCorrection(selectedReq.id, reviewNotes);
      }
      setSelectedReq(null);
      setReviewNotes('');
      fetchCorrections();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const pendingRequests = requests.filter(r => r.status === 'PENDING');
  const pastRequests = requests.filter(r => r.status !== 'PENDING');

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <AlertOctagon className="h-6 w-6 text-rose-600" />
            Marekebisho & Maombi ya Kufuta (Audit Corrections)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Idhini ya kubadilisha au kurekebisha miamala kwa kutumia entries za kugeuza (Reversal entries)
          </p>
        </div>
      </div>

      {/* Prominent Red Banner for Pending Requests */}
      {pendingRequests.length > 0 && (
        <div className="rounded-2xl bg-rose-600 p-5 text-white shadow-lg shadow-rose-200 animate-in fade-in">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20">
                <AlertOctagon className="h-6 w-6 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold text-base tracking-tight">
                  KUNA MAOMBI {pendingRequests.length} YA MAREKEBISHO YANAYOSUBIRI IDHINI!
                </h3>
                <p className="text-xs text-rose-100 mt-0.5">
                  Msimamizi anapaswa kukagua sababu na kuidhinisha au kukataa marekebisho.
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-block px-3 py-1 rounded-full bg-white text-rose-800 text-xs font-extrabold animate-pulse">
              Inasubiri Hatua
            </span>
          </div>
        </div>
      )}

      {/* Pending Requests Cards */}
      <div className="space-y-3">
        <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider">
          Maombi Yanayosubiri Idhini ({pendingRequests.length})
        </h3>

        {loading ? (
          <div className="p-8 text-center text-slate-400 text-xs">Inapakia maombi...</div>
        ) : pendingRequests.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-purple-100 text-slate-400 text-xs">
            Hakuna maombi yanayosubiri kwa sasa. Mfumo uko salama.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border-2 border-rose-300 bg-rose-50/50 p-5 shadow-xs space-y-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-200 text-rose-900 font-extrabold text-[10px] uppercase">
                      Ombi la {req.transaction_type}
                    </span>
                    <h4 className="font-mono font-bold text-base text-rose-950 mt-1">
                      {req.receipt_or_ref}
                    </h4>
                  </div>
                  <span className="font-mono font-extrabold text-base text-rose-900">
                    TZS {Number(req.amount).toLocaleString()}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-rose-200 text-xs text-slate-700 space-y-1">
                  <p><strong>Sababu:</strong> "{req.reason}"</p>
                  <p className="text-[11px] text-slate-500">
                    Aliyeomba: <strong>{req.requested_by}</strong> ({req.branch_name}) • {new Date(req.requested_at).toLocaleString('sw-TZ')}
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={() => {
                      setSelectedReq(req);
                      setActionType('reject');
                    }}
                    className="flex items-center gap-1 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-700 border border-slate-300 hover:bg-slate-100 transition"
                  >
                    <XCircle className="h-3.5 w-3.5 text-rose-600" />
                    Kataa
                  </button>
                  <button
                    onClick={() => {
                      setSelectedReq(req);
                      setActionType('approve');
                    }}
                    className="flex items-center gap-1 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white shadow hover:bg-purple-800 transition"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    Idhinisha Marekebisho
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Past Requests History Table */}
      <div className="space-y-3 pt-4">
        <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider">
          Historia ya Marekebisho Yaliyopita
        </h3>
        <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
              <tr>
                <th className="py-3 px-4">Muamala</th>
                <th className="py-3 px-4">Kiasi</th>
                <th className="py-3 px-4">Sababu</th>
                <th className="py-3 px-4">Aliyeomba</th>
                <th className="py-3 px-4">Aliyekagua</th>
                <th className="py-3 px-4 text-center">Uamuzi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {pastRequests.map((r) => (
                <tr key={r.id} className="hover:bg-purple-50/40">
                  <td className="py-3 px-4 font-mono font-bold text-purple-900">{r.receipt_or_ref}</td>
                  <td className="py-3 px-4 font-mono font-semibold">TZS {Number(r.amount).toLocaleString()}</td>
                  <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{r.reason}</td>
                  <td className="py-3 px-4 text-slate-600">{r.requested_by}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {r.reviewed_by}
                    <span className="block text-[10px] text-slate-400">
                      {r.reviewed_at ? new Date(r.reviewed_at).toLocaleDateString('sw-TZ') : ''}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                      r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {r.status === 'APPROVED' ? 'Limeidhinishwa' : 'Limekataliwa'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* REVIEW ACTION MODAL */}
      {selectedReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 mb-2">
              {actionType === 'approve' ? 'Idhinisha Marekebisho' : 'Kataa Ombi la Marekebisho'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {actionType === 'approve'
                ? 'Kuidhinisha kutatengeneza muamala wa kugeuza (reversal entry) kurekebisha deni na BakiKuu bila kufuta rekodi ya kihistoria.'
                : 'Kukataa kutaacha muamala wa awali kama ulivyo.'}
            </p>

            <form onSubmit={handleReviewSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Maelezo / Maoni ya Uamuzi
                </label>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Mfano: Imethibitishwa na kukaguliwa..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedReq(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                    actionType === 'approve' ? 'bg-purple-700 hover:bg-purple-800' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submitting ? 'Inachakata...' : (actionType === 'approve' ? 'Thibitisha Idhini' : 'Thibitisha Kukataa')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

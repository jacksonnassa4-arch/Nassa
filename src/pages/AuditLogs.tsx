import React, { useState, useEffect } from 'react';
import { History, Search, ShieldCheck, User, Calendar } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export const AuditLogs: React.FC = () => {
  const { currentBranchId } = useAuth();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await api.getAuditLogs({
        branchId: currentBranchId || undefined,
        action: actionFilter || undefined,
        search: search || undefined
      });
      setLogs(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [currentBranchId, actionFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <History className="h-6 w-6 text-purple-700" />
            Kumbukumbu za Ukaguzi (Audit Logs)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Orodha isiyoweza kufutwa ya matendo yote yaliyofanywa na watumiaji na watumishi
          </p>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-xl border border-slate-300 p-2 text-xs font-semibold"
        >
          <option value="">Vitendo Vyote (All Actions)</option>
          <option value="LOGIN">Kuingia (LOGIN)</option>
          <option value="RECEIVE_PAYMENT">Kupokea Malipo</option>
          <option value="APPROVE_LOAN">Kuidhinisha Mkopo</option>
          <option value="REGISTER_CUSTOMER">Kusajili Mteja</option>
          <option value="ADD_EXPENSE">Kurekodi Matumizi</option>
          <option value="ADD_INCOME">Kurekodi Mapato</option>
          <option value="CLOSE_BAKIKUU_DAY">Kufunga Siku ya BakiKuu</option>
          <option value="REOPEN_BAKIKUU_DAY">Kufungua Tena Siku</option>
          <option value="APPROVE_CORRECTION">Kuidhinisha Marekebisho</option>
          <option value="CROSS_COMPANY_SEARCH">Ukaguzi wa Makampuni</option>
        </select>

        <div className="relative flex-1">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchLogs()}
            placeholder="Tafuta mtumiaji au maelezo..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs font-medium"
          />
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 font-semibold text-sm">Inapakia kumbukumbu...</div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-slate-400">Hakuna kumbukumbu zilizopatikana.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                <tr>
                  <th className="py-3 px-4">Muda & Tarehe</th>
                  <th className="py-3 px-4">Mtumiaji</th>
                  <th className="py-3 px-4">Kitendo (Action)</th>
                  <th className="py-3 px-4">Maelezo Kamili</th>
                  <th className="py-3 px-4">Tawi</th>
                  <th className="py-3 px-4">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-purple-50/40">
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('sw-TZ')}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">{log.username}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-md">{log.details}</td>
                    <td className="py-3 px-4 text-slate-500">{log.branch_name || '-'}</td>
                    <td className="py-3 px-4 font-mono text-slate-400">{log.ip_address || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

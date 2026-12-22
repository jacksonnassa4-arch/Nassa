import React, { useState } from 'react';
import { SearchCheck, Search, ShieldAlert, Building2, Phone, AlertTriangle } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export const CrossCompanySearch: React.FC = () => {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  if (user?.role !== 'SUPER_ADMIN') {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-red-200">
        <ShieldAlert className="mx-auto h-12 w-12 text-rose-500 mb-2" />
        <h3 className="font-bold text-slate-800">Ukurasa Umezuiwa (Access Restricted)</h3>
        <p className="text-xs text-slate-500 mt-1">
          Chombo hiki cha kukagua wateja katika makampuni yote ni cha Msimamizi Mkuu (Super Admin) pekee.
        </p>
      </div>
    );
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;

    setLoading(true);
    setHasSearched(true);
    try {
      const res = await api.searchCrossCompany(searchTerm.trim());
      setResults(res.matches || []);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <SearchCheck className="h-6 w-6 text-purple-700" />
          Ukaguzi wa Wateja Katika Makampuni Yote (Cross-Company Search)
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Chombo maalum cha Super Admin cha kugundua wateja wenye mikopo mingi au wadaiwa sugu katika taasisi mbalimbali
        </p>
      </div>

      {/* Warning Notice */}
      <div className="rounded-2xl bg-amber-50 p-4 border border-amber-300 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong className="block font-bold">Kumbuka Kanuni ya Faragha ya Data:</strong>
          Kila utafutaji unaofanywa unarekodiwa kiotomatiki kwenye Kumbukumbu za Ukaguzi (Audit Logs) pamoja na anwani ya IP na muda.
        </div>
      </div>

      {/* Search Input */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            required
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Weka namba ya simu au jina la mteja (k.m 0714889900 au Baraka)..."
            className="w-full rounded-2xl border border-slate-300 pl-11 pr-4 py-3 text-sm focus:border-purple-600 focus:outline-hidden"
          />
          <Search className="h-5 w-5 text-slate-400 absolute left-3.5 top-3.5" />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="rounded-2xl bg-purple-700 px-6 py-3 text-sm font-bold text-white hover:bg-purple-800 transition disabled:opacity-50"
        >
          {loading ? 'Inatafuta...' : 'Tafuta'}
        </button>
      </form>

      {/* Results */}
      {hasSearched && (
        <div className="space-y-3">
          <h3 className="font-extrabold text-sm text-slate-800">
            Matokeo Yaliyopatikana ({results.length})
          </h3>

          {results.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-xs text-slate-500">
              Hakuna mteja anayelingana na utafutaji huu katika kampuni yoyote.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {results.map((r) => (
                <div key={r.id} className="rounded-2xl bg-white p-5 border border-purple-100 shadow-xs space-y-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-bold text-slate-900 text-base">{r.first_name} {r.last_name}</h4>
                      <p className="font-mono text-xs text-slate-500">{r.phone}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-purple-100 text-purple-900 font-bold text-xs">
                      {r.company_name}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400">Tawi:</span>
                      <p className="font-semibold text-slate-800">{r.branch_name}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Makazi:</span>
                      <p className="font-semibold text-slate-800">{r.street}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Mikopo Hai:</span>
                      <p className="font-bold text-purple-950">{r.active_loans_count}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Deni Lote Hai:</span>
                      <p className="font-bold font-mono text-rose-700">
                        TZS {Number(r.total_active_debt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

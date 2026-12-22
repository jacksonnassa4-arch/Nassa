import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  Search,
  ArrowLeft,
  X,
  Phone,
  MessageCircle,
  ArrowDownLeft,
  Download,
  Printer,
  ChevronRight,
  Filter,
  CheckCircle2,
  RefreshCw,
  Building2,
  AlertTriangle
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface DebtorsReportProps {
  onNavigate?: (page: string) => void;
  onBack?: () => void;
  onOpenRepaymentForLoan?: (loanId: string) => void;
}

export const DebtorsReport: React.FC<DebtorsReportProps> = ({
  onNavigate,
  onBack,
  onOpenRepaymentForLoan
}) => {
  const { currentBranchId, branches } = useAuth();
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drilldown selection state
  const [selectedFilterType, setSelectedFilterType] = useState<string | null>(null);
  const [selectedFilterLabel, setSelectedFilterLabel] = useState<string>('');
  const [selectedFilterValue, setSelectedFilterValue] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFullListModal, setShowFullListModal] = useState(false);

  const dateInputRef = useRef<HTMLInputElement>(null);

  const activeBranch = branches.find(b => b.id === currentBranchId);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchReport = async (isRetry = false) => {
    if (!isMountedRef.current) return;
    if (!isRetry) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await api.getDebtorsReport({
        date: reportDate,
        branchId: currentBranchId || undefined
      });
      if (isMountedRef.current) {
        setData(res);
        setError(null);
      }
    } catch (err: any) {
      if (!isMountedRef.current) return;
      if (err?.name === 'AbortError') return;

      // Auto retry once if initial attempt fails due to pre-warming
      if (!isRetry) {
        setTimeout(() => {
          if (isMountedRef.current) {
            fetchReport(true);
          }
        }, 1000);
        return;
      }

      console.error('Error fetching debtors report:', err);
      setError(err?.message || 'Hitilafu imetokea wakati wa kupakia ripoti ya wadaiwa.');
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportDate, currentBranchId]);

  // Format currency with comma separator and one decimal digit (.0) matching the phone photo
  const formatAmount = (val: any) => {
    const num = Number(val || 0);
    return num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  };

  // Open drilldown for a specific row
  const handleSelectFilter = (type: 'ULIPAJI' | 'ARREARS' | 'HALI' | 'AINA', label: string, value: string) => {
    setSelectedFilterType(type);
    setSelectedFilterLabel(label);
    setSelectedFilterValue(value);
    setSearchQuery('');
    setShowFullListModal(true);
  };

  // Filter loans for drilldown
  const getFilteredLoans = () => {
    if (!data?.loans) return [];
    let list = data.loans as any[];

    if (selectedFilterType === 'ULIPAJI') {
      list = list.filter(l => l.debtor_status === selectedFilterValue);
    } else if (selectedFilterType === 'ARREARS') {
      list = list.filter(l => l.aging_bucket === selectedFilterValue);
    } else if (selectedFilterType === 'HALI') {
      if (selectedFilterValue === 'ONDOLEWA') {
        list = list.filter(l => ['ONDOLEWA', 'WRITTEN_OFF', 'CANCELLED', 'DEFAULTED'].includes(l.status));
      } else if (selectedFilterValue === 'WAMEMALIZA') {
        list = list.filter(l => l.status === 'PAID' || l.remaining_balance <= 0);
      } else if (selectedFilterValue === 'WADAIWA') {
        list = list.filter(l => ['ACTIVE', 'OVERDUE'].includes(l.status) && l.remaining_balance > 0);
      } else if (selectedFilterValue === 'WAMEKATALIWA') {
        list = list.filter(l => l.status === 'REJECTED');
      }
      // 'HISTORIA' includes all loans
    } else if (selectedFilterType === 'AINA') {
      list = list.filter(l => (l.product_name || 'Mkopo wa Kawaida') === selectedFilterValue);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(l =>
        (l.first_name && l.first_name.toLowerCase().includes(q)) ||
        (l.last_name && l.last_name.toLowerCase().includes(q)) ||
        (l.phone && l.phone.includes(q)) ||
        (l.reference_no && l.reference_no.toLowerCase().includes(q))
      );
    }

    return list;
  };

  const filteredLoans = getFilteredLoans();

  const exportCSV = () => {
    const listToExport = filteredLoans.length > 0 ? filteredLoans : (data?.loans || []);
    if (listToExport.length === 0) return;

    const headers = ['Kumbukumbu', 'Mteja', 'Simu', 'Tawi', 'Aina ya Mkopo', 'Kiasi Halisi', 'Jumla ya Kulipa', 'Kiasi Kilicholipwa', 'Deni Lililobaki', 'Tarehe ya Mwisho', 'Siku Zilizopita', 'Hali ya Ulipaji', 'Kundi la Arrears'];
    const rows = listToExport.map((l: any) => [
      l.reference_no,
      `"${l.first_name} ${l.last_name}"`,
      l.phone,
      l.branch_name,
      `"${l.product_name}"`,
      l.principal,
      l.total_payable,
      l.paid_amount,
      l.remaining_balance,
      l.due_date,
      l.days_overdue,
      l.debtor_status,
      l.aging_bucket
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e: any[]) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Ripoti_Wadaiwa_${reportDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const kwaUlipaji = data?.kwaUlipaji || {
    hajalipa: { count: 0, amount: 0 },
    pungufu: { count: 0, amount: 0 },
    kamili: { count: 0, amount: 0 },
    dabo: { count: 0, amount: 0 },
    mpya: { count: 0, amount: 0 }
  };

  const kwaZidiSiku = data?.kwaZidiSiku || [
    { key: '0_5_DAYS', label: '0-5 Days', count: 0, amount: 0 },
    { key: '31_60_DAYS', label: '31-60 Days', count: 0, amount: 0 },
    { key: '61_90_DAYS', label: '61-90 Days', count: 0, amount: 0 },
    { key: '6_30_DAYS', label: '6-30 Days', count: 0, amount: 0 },
    { key: '91+_DAYS', label: '91+ Days', count: 0, amount: 0 },
    { key: 'CURRENT', label: 'Current', count: 0, amount: 0 }
  ];

  const kwaHaliYaMkopo = data?.kwaHaliYaMkopo || {
    ondolewa: 0,
    wamemaliza: 0,
    wadaiwa: 0,
    wamekataliwa: 0,
    historia: 0
  };

  const kwaAinaYaMkopo = data?.kwaAinaYaMkopo || [];

  return (
    <div className="min-h-screen bg-[#edeaf7] p-2 sm:p-4 pb-20 animate-in fade-in duration-150">
      <div className="max-w-md mx-auto space-y-3">
        {/* Top Header Bar with Room Back Navigation */}
        <div className="flex items-center justify-between bg-white rounded-2xl px-4 py-3 shadow-xs border border-purple-100/80">
          <button
            onClick={() => {
              if (onBack) onBack();
              else if (onNavigate) onNavigate('dashboard');
            }}
            className="flex items-center gap-1.5 text-xs font-black text-[#4c2d92] hover:text-purple-950 transition active:scale-95 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Rudi Nyuma</span>
          </button>

          <div className="text-right">
            <span className="text-[10px] font-bold text-slate-400 block leading-tight">TAWI LA SASA</span>
            <span className="text-xs font-black text-slate-800 leading-tight block truncate max-w-[170px]">
              {activeBranch?.name || 'Matawi Yote'}
            </span>
          </div>
        </div>

        {/* Top Date Picker Button matching photo: [📅 Chagua Tarehe] */}
        <div className="relative">
          <button
            onClick={() => {
              if (dateInputRef.current) {
                if (typeof (dateInputRef.current as any).showPicker === 'function') {
                  (dateInputRef.current as any).showPicker();
                } else {
                  dateInputRef.current.focus();
                }
              }
            }}
            className="w-full bg-white rounded-2xl border border-purple-100/90 shadow-xs px-4 py-3.5 flex items-center justify-between text-left group hover:border-purple-300 transition cursor-pointer active:scale-99"
          >
            <div className="flex items-center gap-3">
              <Calendar className="h-5 w-5 text-[#5e35b1]" />
              <span className="text-sm font-black text-slate-800 tracking-tight">
                Chagua Tarehe
              </span>
            </div>
            <span className="font-mono font-bold text-xs bg-purple-50 text-purple-900 border border-purple-200 px-2.5 py-1 rounded-xl">
              {reportDate}
            </span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={reportDate}
            onChange={(e) => {
              if (e.target.value) {
                setReportDate(e.target.value);
              }
            }}
            className="absolute inset-0 opacity-0 pointer-events-none w-full h-full"
          />
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl p-10 text-center space-y-3 shadow-xs border border-purple-100">
            <RefreshCw className="h-7 w-7 text-[#5e35b1] animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-500">Inaandaa ripoti ya wadaiwa...</p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-3xl p-6 text-center space-y-3 shadow-xs border border-red-200">
            <AlertTriangle className="h-7 w-7 text-red-600 mx-auto" />
            <p className="text-xs font-bold text-red-700">{error}</p>
            <button
              onClick={() => fetchReport()}
              className="bg-purple-900 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer hover:bg-purple-950 transition"
            >
              Jaribu Tena
            </button>
          </div>
        ) : (
          <>
            {/* ========================================================= */}
            {/* CARD 1: 🔍 Kwa Ulipaji */}
            {/* ========================================================= */}
            <div className="bg-white rounded-2xl shadow-xs border border-[#ddd6fe] overflow-hidden">
              {/* Card Header Bar */}
              <div className="bg-[#ede9f8] px-4 py-2.5 flex items-center justify-between border-b border-[#e1daf5]">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[#523399]" />
                  <span className="font-bold text-[#4527a0] text-sm tracking-wide">
                    Kwa Ulipaji
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-600">Bofya kuona wateja</span>
              </div>

              {/* Rows */}
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                {/* 1. Hajalipa */}
                <div
                  onClick={() => handleSelectFilter('ULIPAJI', 'Hajalipa', 'HAJALIPA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Hajalipa</span>
                  <div className="flex items-center gap-4">
                    <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                      {kwaUlipaji.hajalipa.count}
                    </span>
                    <span className="font-mono font-bold text-slate-800 w-24 text-right">
                      {formatAmount(kwaUlipaji.hajalipa.amount)}
                    </span>
                  </div>
                </div>

                {/* 2. Pungufu */}
                <div
                  onClick={() => handleSelectFilter('ULIPAJI', 'Pungufu', 'PUNGUFU')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Pungufu</span>
                  <div className="flex items-center gap-4">
                    <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                      {kwaUlipaji.pungufu.count}
                    </span>
                    <span className="font-mono font-bold text-slate-800 w-24 text-right">
                      {formatAmount(kwaUlipaji.pungufu.amount)}
                    </span>
                  </div>
                </div>

                {/* 3. Kamili */}
                <div
                  onClick={() => handleSelectFilter('ULIPAJI', 'Kamili', 'KAMILI')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Kamili</span>
                  <div className="flex items-center gap-4">
                    <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                      {kwaUlipaji.kamili.count}
                    </span>
                    <span className="font-mono font-bold text-slate-800 w-24 text-right">
                      {formatAmount(kwaUlipaji.kamili.amount)}
                    </span>
                  </div>
                </div>

                {/* 4. Dabo */}
                <div
                  onClick={() => handleSelectFilter('ULIPAJI', 'Dabo', 'DABO')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Dabo</span>
                  <div className="flex items-center gap-4">
                    <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                      {kwaUlipaji.dabo.count}
                    </span>
                    <span className="font-mono font-bold text-slate-800 w-24 text-right">
                      {formatAmount(kwaUlipaji.dabo.amount)}
                    </span>
                  </div>
                </div>

                {/* 5. Mpya */}
                <div
                  onClick={() => handleSelectFilter('ULIPAJI', 'Mpya', 'MPYA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Mpya</span>
                  <div className="flex items-center gap-4">
                    <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                      {kwaUlipaji.mpya.count}
                    </span>
                    <span className="font-mono font-bold text-slate-800 w-24 text-right">
                      {formatAmount(kwaUlipaji.mpya.amount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ========================================================= */}
            {/* CARD 2: 🔍 Kwa Zidi Siku ( Arrears ) */}
            {/* ========================================================= */}
            <div className="bg-white rounded-2xl shadow-xs border border-[#ddd6fe] overflow-hidden">
              {/* Card Header Bar */}
              <div className="bg-[#ede9f8] px-4 py-2.5 flex items-center justify-between border-b border-[#e1daf5]">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[#523399]" />
                  <span className="font-bold text-[#4527a0] text-sm tracking-wide">
                    Kwa Zidi Siku ( Arrears )
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-600">Bofya kuona wateja</span>
              </div>

              {/* Rows strictly in order from screenshot: 0-5 Days, 31-60 Days, 61-90 Days, 6-30 Days, 91+ Days, Current */}
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                {kwaZidiSiku.map((item: any) => (
                  <div
                    key={item.key}
                    onClick={() => handleSelectFilter('ARREARS', item.label, item.key)}
                    className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                  >
                    <span className="font-semibold text-slate-800">{item.label}</span>
                    <div className="flex items-center gap-4">
                      <span className="bg-[#c22e2e] text-white font-black text-xs px-2.5 py-0.5 rounded-full min-w-[32px] text-center shadow-2xs">
                        {item.count}
                      </span>
                      <span className="font-mono font-bold text-slate-800 w-28 text-right">
                        {formatAmount(item.amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ========================================================= */}
            {/* CARD 3: 🔍 Kwa hali ya Mkopo */}
            {/* ========================================================= */}
            <div className="bg-white rounded-2xl shadow-xs border border-[#ddd6fe] overflow-hidden">
              {/* Card Header Bar */}
              <div className="bg-[#ede9f8] px-4 py-2.5 flex items-center justify-between border-b border-[#e1daf5]">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[#523399]" />
                  <span className="font-bold text-[#4527a0] text-sm tracking-wide">
                    Kwa hali ya Mkopo
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-600">Bofya kuona wateja</span>
              </div>

              {/* Rows */}
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                <div
                  onClick={() => handleSelectFilter('HALI', 'Ondolewa', 'ONDOLEWA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Ondolewa</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">{kwaHaliYaMkopo.ondolewa}</span>
                </div>

                <div
                  onClick={() => handleSelectFilter('HALI', 'Wamemaliza', 'WAMEMALIZA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Wamemaliza</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">{kwaHaliYaMkopo.wamemaliza}</span>
                </div>

                <div
                  onClick={() => handleSelectFilter('HALI', 'Wadaiwa', 'WADAIWA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Wadaiwa</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">{kwaHaliYaMkopo.wadaiwa}</span>
                </div>

                <div
                  onClick={() => handleSelectFilter('HALI', 'Wamekataliwa', 'WAMEKATALIWA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Wamekataliwa</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">{kwaHaliYaMkopo.wamekataliwa}</span>
                </div>

                <div
                  onClick={() => handleSelectFilter('HALI', 'Historia ya Mikopo Yote', 'HISTORIA')}
                  className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                >
                  <span className="font-semibold text-slate-800">Historia</span>
                  <span className="font-bold text-slate-900 text-xs sm:text-sm">{kwaHaliYaMkopo.historia}</span>
                </div>
              </div>
            </div>

            {/* ========================================================= */}
            {/* CARD 4: 🔍 Kwa aina ya Mkopo */}
            {/* ========================================================= */}
            <div className="bg-white rounded-2xl shadow-xs border border-[#ddd6fe] overflow-hidden">
              {/* Card Header Bar */}
              <div className="bg-[#ede9f8] px-4 py-2.5 flex items-center justify-between border-b border-[#e1daf5]">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[#523399]" />
                  <span className="font-bold text-[#4527a0] text-sm tracking-wide">
                    Kwa aina ya Mkopo
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-600">Bofya kuona wateja</span>
              </div>

              {/* Rows */}
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                {kwaAinaYaMkopo.length === 0 ? (
                  <div className="px-4 py-4 text-center text-slate-400 text-xs">
                    Hakuna bidhaa za mkopo zilizopatikana.
                  </div>
                ) : (
                  kwaAinaYaMkopo.map((prod: any, idx: number) => (
                    <div
                      key={idx}
                      onClick={() => handleSelectFilter('AINA', prod.name, prod.name)}
                      className="px-4 py-3 flex items-center justify-between hover:bg-purple-50/50 cursor-pointer transition active:bg-purple-100/60"
                    >
                      <span className="font-bold text-slate-800 uppercase tracking-tight text-xs sm:text-sm">
                        {prod.name}
                      </span>
                      <span className="font-bold text-slate-900 text-xs sm:text-sm">
                        {prod.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Bottom Actions: View Full Table & Export */}
            <div className="pt-2 flex flex-col sm:flex-row gap-2">
              <button
                onClick={() => {
                  setSelectedFilterType(null);
                  setSelectedFilterLabel('Mikopo Yote ya Tawi Hili');
                  setSelectedFilterValue('');
                  setSearchQuery('');
                  setShowFullListModal(true);
                }}
                className="w-full bg-[#5c2d91] hover:bg-[#6f37ad] text-white py-3 px-4 rounded-2xl font-black text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <Search className="h-4 w-4" />
                <span>Onyesha Orodha Kamili ya Wateja</span>
              </button>

              <button
                onClick={exportCSV}
                className="w-full sm:w-auto bg-white hover:bg-slate-50 text-[#5c2d91] border border-purple-200 py-3 px-4 rounded-2xl font-bold text-xs shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Pakua CSV (Excel)</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* ========================================================= */}
      {/* DRILLDOWN MODAL / DETAIL LIST */}
      {/* ========================================================= */}
      {showFullListModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0 sm:zoom-in-95">
            {/* Modal Header */}
            <div className="bg-[#4c2d92] text-white p-4 sm:p-5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-purple-200 uppercase tracking-wider block">
                  Uchambuzi wa Wadaiwa
                </span>
                <h3 className="text-base sm:text-lg font-black tracking-tight">
                  {selectedFilterLabel || 'Orodha ya Wateja'} ({filteredLoans.length})
                </h3>
              </div>
              <button
                onClick={() => setShowFullListModal(false)}
                className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
              >
                <X className="h-5 w-5 text-white" />
              </button>
            </div>

            {/* Search and Action Bar */}
            <div className="p-3 bg-purple-50/60 border-b border-purple-100 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tafuta jina, namba ya simu au namba ya mkopo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-xl bg-white border border-purple-200 pl-9 pr-3 py-2 text-xs font-semibold focus:outline-hidden focus:border-purple-600"
                />
              </div>
              <button
                onClick={exportCSV}
                title="Pakua CSV"
                className="rounded-xl bg-white border border-purple-200 p-2 text-purple-900 hover:bg-purple-100 transition cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </button>
            </div>

            {/* Loans List Body */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
              {filteredLoans.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs font-semibold">
                  Hakuna mikopo au wateja wanaolingana na kundi hili.
                </div>
              ) : (
                filteredLoans.map((loan: any) => (
                  <div
                    key={loan.id}
                    className="rounded-2xl border border-purple-100 bg-white p-3.5 shadow-2xs space-y-2.5 hover:border-purple-300 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-black text-slate-900 text-sm">
                            {loan.first_name} {loan.last_name}
                          </h4>
                          {loan.nickname && (
                            <span className="text-[11px] font-bold text-purple-700 bg-purple-50 px-2 py-0.2 rounded-md border border-purple-200">
                              &quot;{loan.nickname}&quot;
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono mt-0.5">
                          <span>{loan.phone}</span>
                          <span>•</span>
                          <span className="font-bold text-[#5c2d91]">{loan.reference_no}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          loan.debtor_status === 'KAMILI'
                            ? 'bg-emerald-100 text-emerald-800'
                            : loan.debtor_status === 'PUNGUFU'
                            ? 'bg-amber-100 text-amber-800'
                            : loan.debtor_status === 'HAJALIPA'
                            ? 'bg-red-100 text-red-800'
                            : loan.debtor_status === 'DABO'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-purple-100 text-purple-800'
                        }`}>
                          {loan.debtor_status}
                        </span>
                        <span className="block text-[10px] font-bold text-slate-400 mt-1">
                          {loan.aging_bucket.replace('_', ' ')}
                        </span>
                      </div>
                    </div>

                    {/* Loan Numbers Grid */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-center text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">Mkopo</span>
                        <span className="font-mono font-bold text-slate-800">
                          {formatAmount(loan.principal)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-emerald-600 block font-bold">Imelipwa</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatAmount(loan.paid_amount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-rose-600 block font-bold">Deni Lililobaki</span>
                        <span className="font-mono font-black text-rose-700">
                          {formatAmount(loan.remaining_balance)}
                        </span>
                      </div>
                    </div>

                    {/* Bottom Status & Action Row */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
                      <div className="text-slate-500 text-[11px]">
                        <span>Mwisho: <strong className="text-slate-800 font-mono">{loan.due_date}</strong></span>
                        {loan.days_overdue > 0 && (
                          <span className="ml-2 text-rose-700 font-black">
                            ({loan.days_overdue} siku zimepita)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {loan.phone && (
                          <a
                            href={`tel:${loan.phone}`}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-purple-100 text-purple-900 transition"
                            title="Piga Simu"
                          >
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {loan.phone && (
                          <a
                            href={`https://wa.me/255${loan.phone.replace(/^0/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition"
                            title="Tuma WhatsApp"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {onOpenRepaymentForLoan && loan.remaining_balance > 0 && (
                          <button
                            onClick={() => {
                              setShowFullListModal(false);
                              onOpenRepaymentForLoan(loan.id);
                            }}
                            className="flex items-center gap-1 rounded-lg bg-[#5c2d91] hover:bg-purple-950 text-white px-2.5 py-1 text-[11px] font-black transition cursor-pointer"
                          >
                            <ArrowDownLeft className="h-3 w-3" />
                            <span>Pokea Rejesho</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-semibold">
                Jumla ya Wateja: <strong className="text-slate-900">{filteredLoans.length}</strong>
              </span>
              <button
                onClick={() => setShowFullListModal(false)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Funga
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

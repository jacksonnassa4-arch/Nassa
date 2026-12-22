import React, { useState, useEffect } from 'react';
import {
  Wallet,
  Plus,
  Search,
  CheckCircle,
  Clock,
  AlertCircle,
  FileText,
  Calendar,
  X,
  CreditCard,
  ShieldAlert,
  Percent,
  Layers,
  Building2
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Loan, LoanProduct, Customer } from '../types.ts';

interface LoansProps {
  onSelectRepayForLoan?: (loanId: string) => void;
}

export const Loans: React.FC<LoansProps> = ({ onSelectRepayForLoan }) => {
  const { currentBranchId, setCurrentBranchId, branches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);

  const [activeTab, setActiveTab] = useState<'loans' | 'products'>('loans');
  const [loans, setLoans] = useState<Loan[]>([]);
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Issue Loan Modal state
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [customersList, setCustomersList] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [principalInput, setPrincipalInput] = useState('');
  const [startDateInput, setStartDateInput] = useState(new Date().toISOString().split('T')[0]);
  const [loanError, setLoanError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [productError, setProductError] = useState<string | null>(null);
  const [submittingLoan, setSubmittingLoan] = useState(false);
  const [submittingProduct, setSubmittingProduct] = useState(false);

  // New Loan Product Modal state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: '',
    min_amount: '50000',
    max_amount: '2000000',
    interest_calculation: 'FLAT' as 'FLAT' | 'REDUCING_BALANCE',
    interest_rate: '15',
    duration_days: '30',
    repayment_frequency: 'DAILY',
    processing_fee_percentage: '2',
    penalty_per_day: '1000'
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const [lRes, pRes] = await Promise.all([
        api.getLoans({
          branchId: currentBranchId || undefined,
          status: statusFilter || undefined,
          search: searchQuery || undefined
        }),
        api.getLoanProducts()
      ]);
      setLoans(lRes);
      setProducts(pRes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [currentBranchId, statusFilter]);

  const openIssueLoanModal = async () => {
    if (!currentBranchId) {
      setProductError('Ili kuidhinisha mkopo, tafadhali ingia ndani ya tawi husika kwanza.');
      return;
    }
    setLoanError(null);
    try {
      const cRes = await api.getCustomers({ branchId: currentBranchId });
      setCustomersList(cRes);
      if (cRes.length > 0) setSelectedCustomerId(cRes[0].id);
      if (products.length > 0) {
        setSelectedProductId(products[0].id);
        setPrincipalInput(String(products[0].min_amount || 100000));
      }
      setIsIssueModalOpen(true);
    } catch (err: any) {
      setLoanError(err.message || 'Hitilafu wakati wa kufungua fomu ya mkopo.');
      setIsIssueModalOpen(true);
    }
  };

  // Transparent calculation preview
  const activeProduct = products.find(p => p.id === selectedProductId) || products[0];
  const principalNum = Number(principalInput) || 0;
  let previewInterest = 0;
  if (activeProduct) {
    if (activeProduct.interest_calculation === 'FLAT') {
      previewInterest = Math.round((principalNum * Number(activeProduct.interest_rate)) / 100);
    } else {
      previewInterest = Math.round((principalNum * Number(activeProduct.interest_rate) * (activeProduct.duration_days / 30)) / 100);
    }
  }
  const previewProcessingFee = activeProduct ? Math.round((principalNum * Number(activeProduct.processing_fee_percentage || 0)) / 100) : 0;
  const previewTotalPayable = principalNum + previewInterest;

  const handleIssueLoanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId || !selectedProductId || principalNum <= 0) {
      setLoanError('Tafadhali chagua mteja, bidhaa ya mkopo na kiasi sahihi cha mkopo.');
      return;
    }

    setSubmittingLoan(true);
    setLoanError(null);

    try {
      const res = await api.issueLoan({
        customer_id: selectedCustomerId,
        product_id: selectedProductId,
        principal_amount: principalNum,
        start_date: startDateInput
      });
      setIsIssueModalOpen(false);
      setSuccessMessage(`Mkopo wa TZS ${principalNum.toLocaleString()} (${res.reference_no || 'Ref'}) umeidhinishwa na kuhifadhiwa kikamilifu kwenye database!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      fetchData();
    } catch (err: any) {
      setLoanError(err.message || 'Kutoa mkopo kumeshindikana. Hakiki vigezo vya dhamana na wadhamini.');
    } finally {
      setSubmittingLoan(false);
    }
  };

  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProductError(null);
    setSubmittingProduct(true);
    try {
      await api.createLoanProduct({
        ...prodForm,
        company_id: user?.company_id || selectedCompanyId || undefined,
        min_amount: Number(prodForm.min_amount),
        max_amount: Number(prodForm.max_amount),
        interest_rate: Number(prodForm.interest_rate),
        duration_days: Number(prodForm.duration_days),
        processing_fee_percentage: Number(prodForm.processing_fee_percentage),
        penalty_per_day: Number(prodForm.penalty_per_day)
      });
      setIsProductModalOpen(false);
      const prodName = prodForm.name;
      setSuccessMessage(`Bidhaa mpya ya mkopo "${prodName}" imehifadhiwa kikamilifu kwenye database!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      setProdForm({
        name: '',
        min_amount: '50000',
        max_amount: '2000000',
        interest_calculation: 'FLAT',
        interest_rate: '15',
        duration_days: '30',
        repayment_frequency: 'DAILY',
        processing_fee_percentage: '2',
        penalty_per_day: '1000'
      });
      fetchData();
    } catch (err: any) {
      setProductError(err.message || 'Hitilafu wakati wa kuhifadhi bidhaa ya mkopo.');
    } finally {
      setSubmittingProduct(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-purple-100 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Wallet className="h-6 w-6 text-purple-700" />
            Usimamizi wa Mikopo na Bidhaa
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kutoa mikopo, vihesabio vya faida, ratiba za marejesho na bidhaa za kifedha
          </p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'loans' ? (
            <button
              onClick={openIssueLoanModal}
              className="flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-purple-200 hover:bg-purple-800 transition active:scale-98"
            >
              <Plus className="h-4 w-4" />
              Idhinisha Mkopo Mpya
            </button>
          ) : (
            <button
              onClick={() => setIsProductModalOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-purple-200 hover:bg-purple-800 transition active:scale-98"
            >
              <Plus className="h-4 w-4" />
              Unda Bidhaa ya Mkopo
            </button>
          )}
        </div>
      </div>

      {/* Prominent Success / Error Notifications */}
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

      {productError && (
        <div className="rounded-2xl bg-red-500/15 border-2 border-red-500/40 p-4 text-red-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold shrink-0">
              <AlertCircle className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{productError}</p>
          </div>
          <button onClick={() => setProductError(null)} className="text-red-800 hover:text-red-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Branch Context Banner or Mandatory Branch Selection Guard */}
      {!currentBranchId ? (
        <div className="rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 p-6 text-slate-900 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-bold shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-amber-950">
                Ili Kutoa Mkopo au Kusimamia Mikopo, Lazima Ufungue Tawi Husika Kwanza
              </h2>
              <p className="text-xs sm:text-sm text-amber-900 mt-0.5">
                Kila mkopo unahusishwa na tawi lake la asili. Tafadhali bofya tawi unalotaka kufanyia kazi:
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
            {availableBranches.map((b) => (
              <button
                key={b.id}
                onClick={() => setCurrentBranchId(b.id)}
                className="flex items-center justify-between p-4 rounded-2xl bg-white border border-amber-200 hover:border-purple-600 shadow-xs hover:shadow-md transition text-left cursor-pointer group"
              >
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900 group-hover:text-purple-900">
                    {b.name}
                  </h4>
                  <span className="text-[11px] text-slate-500 block">
                    {b.region}, {b.district}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-purple-700 mt-1 inline-block">
                    {b.units_balance} Units • Kiwango: TZS {Number(b.min_loan).toLocaleString()} - {Number(b.max_loan).toLocaleString()}
                  </span>
                </div>
                <span className="text-xs font-bold text-purple-700 bg-purple-50 group-hover:bg-purple-700 group-hover:text-white px-3 py-1.5 rounded-xl transition">
                  Fungua Tawi →
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-purple-50 px-4 py-3 rounded-2xl border border-purple-200 text-xs">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-purple-700 shrink-0" />
            <span className="text-slate-600 font-semibold">Tawi Lililofunguliwa:</span>
            <span className="font-extrabold text-purple-950 bg-white px-2.5 py-1 rounded-xl border border-purple-200 text-sm">
              {currentBranch?.name}
            </span>
            <span className="text-purple-600 font-medium">({currentBranch?.region}, {currentBranch?.district})</span>
            <span className="font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
              {currentBranch?.units_balance} Units
            </span>
          </div>
          {availableBranches.length > 1 && (
            <button
              onClick={() => setCurrentBranchId('')}
              className="text-purple-700 hover:text-purple-950 font-extrabold hover:underline cursor-pointer"
            >
              ← Toka Tawi (Rudi Nje)
            </button>
          )}
        </div>
      )}

      {/* Tabs */}
      {currentBranchId && (
      <>
      <div className="flex border-b border-purple-200 gap-6 text-sm font-bold">
        <button
          onClick={() => setActiveTab('loans')}
          className={`pb-3 transition border-b-2 ${
            activeTab === 'loans' ? 'border-purple-700 text-purple-900' : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Mikopo Yote ({loans.length})
        </button>
        <button
          onClick={() => setActiveTab('products')}
          className={`pb-3 transition border-b-2 ${
            activeTab === 'products' ? 'border-purple-700 text-purple-900' : 'border-transparent text-slate-400 hover:text-slate-600'
          }`}
        >
          Bidhaa za Mkopo ({products.length})
        </button>
      </div>

      {activeTab === 'loans' ? (
        <>
          {/* Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 focus:border-purple-600 focus:outline-hidden"
              >
                <option value="">Hali Zote (ACTIVE, PAID, OVERDUE)</option>
                <option value="ACTIVE">Mikopo Hai (ACTIVE)</option>
                <option value="PAID">Iliyokamilika (PAID)</option>
                <option value="OVERDUE">Iliyochelewa (OVERDUE)</option>
              </select>
            </div>

            <div className="relative w-full sm:w-72">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchData()}
                placeholder="Tafuta mkopo, mteja, namba..."
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm focus:border-purple-600 focus:outline-hidden"
              />
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            </div>
          </div>

          {/* Loans Table */}
          <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-slate-400 font-semibold text-sm">
                Inapakia mikopo...
              </div>
            ) : loans.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Wallet className="mx-auto h-12 w-12 text-slate-300 mb-2" />
                <p className="font-semibold text-sm text-slate-600">Hakuna mikopo inayolingana na vigezo vyako.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                    <tr>
                      <th className="py-3.5 px-4">Mkopo / Kumbukumbu</th>
                      <th className="py-3.5 px-4">Mteja</th>
                      <th className="py-3.5 px-4">Bidhaa</th>
                      <th className="py-3.5 px-4 text-right">Kiasi Halisi</th>
                      <th className="py-3.5 px-4 text-right">Jumla ya Kulipa</th>
                      <th className="py-3.5 px-4 text-right">Deni Lililobaki</th>
                      <th className="py-3.5 px-4">Tarehe ya Mwisho</th>
                      <th className="py-3.5 px-4 text-center">Hali</th>
                      <th className="py-3.5 px-4 text-center">Kitendo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loans.map((loan) => (
                      <tr key={loan.id} className="hover:bg-purple-50/40 transition">
                        <td className="py-3.5 px-4 font-mono font-bold text-xs text-purple-950">
                          {loan.reference_no}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-900 text-xs">
                          {loan.first_name} {loan.last_name}
                          <span className="block text-[11px] font-mono text-slate-400">{loan.phone}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {loan.product_name}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-xs text-slate-800">
                          TZS {Number(loan.principal).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-xs text-purple-900">
                          TZS {Number(loan.total_payable).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-xs text-rose-700">
                          TZS {Number(loan.remaining_balance).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 font-mono">
                          {loan.due_date}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            loan.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : loan.status === 'PAID'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {loan.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {loan.status === 'ACTIVE' && onSelectRepayForLoan && (
                            <button
                              onClick={() => onSelectRepayForLoan(loan.id)}
                              className="rounded-xl bg-purple-100 px-3 py-1 text-xs font-bold text-purple-900 hover:bg-purple-200 transition"
                            >
                              Lipa
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Loan Products View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((prod) => (
            <div key={prod.id} className="rounded-2xl bg-white p-5 border border-purple-100 shadow-xs">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">{prod.name}</h3>
                  <span className="text-xs text-purple-700 font-bold uppercase tracking-wider">
                    {prod.interest_calculation === 'FLAT' ? 'Flat Rate (Isiyobadilika)' : 'Reducing Balance'}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-purple-50 text-purple-800 text-xs font-extrabold font-mono">
                  {prod.interest_rate}%
                </span>
              </div>

              <div className="space-y-2 mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Muda wa Mkopo:</span>
                  <strong className="text-slate-800">Siku {prod.duration_days}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Mzunguko wa Marejesho:</span>
                  <strong className="text-slate-800">{prod.repayment_frequency}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Kiwango cha Chini:</span>
                  <strong className="font-mono text-slate-800">TZS {Number(prod.min_amount).toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Kiwango cha Juu:</span>
                  <strong className="font-mono text-slate-800">TZS {Number(prod.max_amount).toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Ada ya Uchakataji:</span>
                  <strong className="text-slate-800">{prod.processing_fee_percentage}%</strong>
                </div>
                <div className="flex justify-between">
                  <span>Faini kwa Siku:</span>
                  <strong className="font-mono text-rose-700">TZS {Number(prod.penalty_per_day).toLocaleString()}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}

      {/* MODAL: ISSUE NEW LOAN */}
      {isIssueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-2xl bg-white shadow-2xl overflow-hidden my-6">
            <div className="flex items-center justify-between border-b border-purple-100 bg-purple-900 px-6 py-4 text-white">
              <h3 className="font-bold text-lg">Idhinisha Mkopo Mpya</h3>
              <button onClick={() => setIsIssueModalOpen(false)} className="rounded-lg p-1 text-purple-200 hover:bg-purple-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleIssueLoanSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {loanError && (
                <div className="rounded-xl bg-red-50 p-3.5 text-xs font-semibold text-red-700 border border-red-200 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{loanError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Chagua Mteja *</label>
                <select
                  required
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-semibold focus:border-purple-600"
                >
                  {customersList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name} ({c.phone}) - {c.street}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Bidhaa ya Mkopo *</label>
                  <select
                    required
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-semibold focus:border-purple-600"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.interest_rate}%, Siku {p.duration_days})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tarehe ya Kuanza Mkopo</label>
                  <input
                    type="date"
                    required
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-semibold focus:border-purple-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kiasi Halisi cha Mkopo (TZS) *</label>
                <input
                  type="number"
                  required
                  value={principalInput}
                  onChange={(e) => setPrincipalInput(e.target.value)}
                  placeholder="Mfano: 500000"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-mono font-bold focus:border-purple-600"
                />
              </div>

              {/* Transparent Calculation Breakdown Card */}
              {activeProduct && (
                <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-4 space-y-2 text-xs">
                  <h4 className="font-bold text-purple-900 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Percent className="h-3.5 w-3.5 text-purple-700" />
                    Mchanganuo Wazi wa Mahesabu ya Mkopo:
                  </h4>
                  <div className="flex justify-between text-slate-600">
                    <span>Njia ya Kokotoo (Method):</span>
                    <strong className="text-purple-950">{activeProduct.interest_calculation} ({activeProduct.interest_rate}%)</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Faida Inayotakiwa (Interest):</span>
                    <strong className="font-mono text-purple-950">TZS {previewInterest.toLocaleString()}</strong>
                  </div>
                  {previewProcessingFee > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Ada ya Uchakataji:</span>
                      <strong className="font-mono text-purple-950">TZS {previewProcessingFee.toLocaleString()}</strong>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold pt-2 border-t border-purple-200 text-purple-950">
                    <span>Jumla ya Kurejesha (Total Due):</span>
                    <span className="font-mono text-base font-extrabold text-purple-900">
                      TZS {previewTotalPayable.toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsIssueModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingLoan}
                  className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-purple-800 disabled:opacity-50"
                >
                  {submittingLoan ? 'Inaidhinisha...' : 'Idhinisha Mkopo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE LOAN PRODUCT */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden p-6">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100 mb-4">
              <h3 className="font-bold text-base text-slate-900">Unda Bidhaa Mpya ya Mkopo</h3>
              <button onClick={() => setIsProductModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProductSubmit} className="space-y-3">
              {productError && (
                <div className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700 border border-red-200">
                  {productError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Bidhaa *</label>
                <input
                  type="text"
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  placeholder="Mfano: Mkopo wa Boda Boda (Siku 60)"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Chini (TZS)</label>
                  <input
                    type="number"
                    required
                    value={prodForm.min_amount}
                    onChange={(e) => setProdForm({ ...prodForm, min_amount: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Juu (TZS)</label>
                  <input
                    type="number"
                    required
                    value={prodForm.max_amount}
                    onChange={(e) => setProdForm({ ...prodForm, max_amount: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Aina ya Kokotoo (Calculation) *</label>
                  <select
                    value={prodForm.interest_calculation}
                    onChange={(e) => setProdForm({ ...prodForm, interest_calculation: e.target.value as any })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-semibold"
                  >
                    <option value="FLAT">Flat Rate (Kiwango kisichobadilika)</option>
                    <option value="REDUCING_BALANCE">Reducing Balance (Kupunguza Salio)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Riba (%) *</label>
                  <input
                    type="number"
                    required
                    value={prodForm.interest_rate}
                    onChange={(e) => setProdForm({ ...prodForm, interest_rate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Muda (Siku) *</label>
                  <input
                    type="number"
                    required
                    value={prodForm.duration_days}
                    onChange={(e) => setProdForm({ ...prodForm, duration_days: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mzunguko</label>
                  <select
                    value={prodForm.repayment_frequency}
                    onChange={(e) => setProdForm({ ...prodForm, repayment_frequency: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-semibold"
                  >
                    <option value="DAILY">Kila Siku (Daily)</option>
                    <option value="WEEKLY">Kila Wiki (Weekly)</option>
                    <option value="MONTHLY">Kila Mwezi (Monthly)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ada ya Uchakataji (%)</label>
                  <input
                    type="number"
                    value={prodForm.processing_fee_percentage}
                    onChange={(e) => setProdForm({ ...prodForm, processing_fee_percentage: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Faini kwa Siku (TZS)</label>
                  <input
                    type="number"
                    value={prodForm.penalty_per_day}
                    onChange={(e) => setProdForm({ ...prodForm, penalty_per_day: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingProduct}
                  className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  {submittingProduct ? 'Inahifadhi...' : 'Hifadhi Bidhaa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

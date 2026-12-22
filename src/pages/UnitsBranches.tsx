import React, { useState, useEffect } from 'react';
import {
  Layers,
  Plus,
  Building2,
  History,
  AlertTriangle,
  ShieldCheck,
  Check,
  X,
  MapPin,
  Users,
  Wallet,
  Settings,
  Sparkles,
  RefreshCw,
  Coins,
  Search,
  User,
  Minus,
  Phone
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Branch, Company } from '../types.ts';
import { TANZANIA_REGION_LIST, getDistrictsByRegion } from '../data/tanzaniaLocations.ts';

export const UnitsBranches: React.FC = () => {
  const { user, selectedCompany, refreshBranches, refreshCompanies } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [unitHistory, setUnitHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  // Super Admin: Search companies strictly by admin username
  const [searchAdminUsername, setSearchAdminUsername] = useState('');

  // Units Adjustment Modal (Super Admin: Ongeza +, Punguza -, au Weka Salio = kwa Kampuni au Tawi Maalum)
  const [isAddUnitsOpen, setIsAddUnitsOpen] = useState(false);
  const [unitAdjustmentMode, setUnitAdjustmentMode] = useState<'ADD' | 'DEDUCT' | 'SET'>('ADD');
  const [unitTargetType, setUnitTargetType] = useState<'COMPANY' | 'BRANCH'>('BRANCH');
  const [targetCompanyId, setTargetCompanyId] = useState('');
  const [targetBranchId, setTargetBranchId] = useState('');
  const [unitsToAdd, setUnitsToAdd] = useState('30');
  const [unitNotes, setUnitNotes] = useState('');
  const [submittingUnits, setSubmittingUnits] = useState(false);

  // Create Branch Modal (Company Owner creates branches for their company)
  const [isCreateBranchOpen, setIsCreateBranchOpen] = useState(false);
  const [submittingBranch, setSubmittingBranch] = useState(false);
  const [branchForm, setBranchForm] = useState({
    name: '',
    region: 'Dar es Salaam',
    district: 'Ilala',
    min_loan: '50000',
    max_loan: '3000000',
    vat_percentage: '0',
    collateral_required: true,
    guarantor_required: true
  });

  // Edit Branch Modal
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [submittingEditBranch, setSubmittingEditBranch] = useState(false);

  // Create Company Modal (Super Admin registers a new company)
  const [isCreateCompanyOpen, setIsCreateCompanyOpen] = useState(false);
  const [submittingCompany, setSubmittingCompany] = useState(false);
  const [companyForm, setCompanyForm] = useState({
    name: '',
    registration_number: '',
    phone: '',
    email: '',
    region: 'Dar es Salaam',
    district: 'Ilala',
    address: '',
    adminUsername: '',
    adminFullName: '',
    adminEmail: ''
  });

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [bRes, cRes, hRes] = await Promise.all([
        api.getBranches(),
        api.getCompanies(),
        api.getUnitHistory()
      ]);
      setBranches(bRes);
      setCompanies(cRes);
      setUnitHistory(hRes);
      if (cRes.length > 0 && !targetCompanyId) {
        setTargetCompanyId(cRes[0].id);
      }
    } catch (err: any) {
      console.error('Error fetching data in UnitsBranches:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Handle Adjust Units (Super Admin: Ongeza +, Punguza -, au Weka Salio = kwa Kampuni au Tawi Maalum)
  const handleAdjustUnits = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(unitsToAdd);
    if (isNaN(count) || count < 0) {
      setErrorMessage('Tafadhali weka idadi sahihi ya Units.');
      return;
    }
    if (unitTargetType === 'BRANCH' && !targetBranchId) {
      setErrorMessage('Tafadhali chagua tawi linalohusika.');
      return;
    }
    if (unitTargetType === 'COMPANY' && !targetCompanyId) {
      setErrorMessage('Tafadhali chagua kampuni inayohusika.');
      return;
    }

    setErrorMessage(null);
    setSubmittingUnits(true);
    try {
      const payload: any = {
        mode: unitAdjustmentMode,
        unitsCount: count,
        notes: unitNotes || (
          unitAdjustmentMode === 'ADD'
            ? 'Nyongeza ya Units na Msimamizi Mkuu'
            : unitAdjustmentMode === 'DEDUCT'
            ? 'Kupunguza Units na Msimamizi Mkuu'
            : 'Kuweka Salio Maalum la Units'
        )
      };

      if (unitTargetType === 'BRANCH') {
        payload.branchId = targetBranchId;
      } else {
        payload.companyId = targetCompanyId;
      }

      const res = await api.adjustUnits(payload);
      setIsAddUnitsOpen(false);
      setUnitNotes('');

      const targetTitle = res.branchName ? `Tawi la "${res.branchName}"` : `Kampuni ya "${res.companyName || 'mteja'}"`;
      const actionText = unitAdjustmentMode === 'ADD' 
        ? `Zimeongezwa Units +${count}` 
        : unitAdjustmentMode === 'DEDUCT' 
        ? `Zimepunguzwa Units -${count}` 
        : `Imewekwa Units =${count}`;

      const lockNotice = res.newBalance <= 0 
        ? ' (TAWI/KAMPUNI LIMEFUNGWA KWA SABABU UNITS NI 0)' 
        : '';

      setSuccessMessage(`${actionText} kwa ${targetTitle}! Salio Jipya: ${res.newBalance} Units.${lockNotice}`);
      setTimeout(() => setSuccessMessage(null), 6000);
      await Promise.all([fetchData(), refreshCompanies(), refreshBranches()]);
    } catch (err: any) {
      setErrorMessage(err.message || 'Hitilafu wakati wa kurekebisha units.');
    } finally {
      setSubmittingUnits(false);
    }
  };

  // Handle Create Branch (Company Owner creates branches: "Tawi anaunda mwenye kampuni sio mmiliki wa mfumo")
  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const targetComp = user?.company_id || (companies[0]?.id || '');
    if (!targetComp) {
      setErrorMessage('Kampuni haikupatikana. Tawi linaundwa chini ya kampuni yako.');
      return;
    }
    setSubmittingBranch(true);
    try {
      await api.createBranch({
        ...branchForm,
        company_id: targetComp,
        min_loan: Number(branchForm.min_loan),
        max_loan: Number(branchForm.max_loan),
        vat_percentage: Number(branchForm.vat_percentage)
      });
      setIsCreateBranchOpen(false);
      const bName = branchForm.name;
      setSuccessMessage(`Tawi jipya la "${bName}" limeundwa na kuhifadhiwa kikamilifu kwa kampuni yako!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      setBranchForm({
        name: '',
        region: 'Dar es Salaam',
        district: 'Ilala',
        min_loan: '50000',
        max_loan: '3000000',
        vat_percentage: '0',
        collateral_required: true,
        guarantor_required: true
      });
      await Promise.all([fetchData(), refreshBranches()]);
    } catch (err: any) {
      setErrorMessage(err.message || 'Hitilafu wakati wa kuunda tawi.');
    } finally {
      setSubmittingBranch(false);
    }
  };

  // Handle Edit Branch
  const handleUpdateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch) return;
    setErrorMessage(null);
    setSubmittingEditBranch(true);
    try {
      await api.updateBranch(editingBranch.id, {
        name: editingBranch.name,
        region: editingBranch.region,
        district: editingBranch.district,
        min_loan: Number(editingBranch.min_loan),
        max_loan: Number(editingBranch.max_loan),
        vat_percentage: Number(editingBranch.vat_percentage),
        collateral_required: editingBranch.collateral_required,
        guarantor_required: editingBranch.guarantor_required,
        is_active: editingBranch.is_active,
        payment_methods: editingBranch.payment_methods,
        payment_details: editingBranch.payment_details
      });
      setSuccessMessage(`Taarifa za tawi la "${editingBranch.name}" zimesasishwa kikamilifu!`);
      setEditingBranch(null);
      setTimeout(() => setSuccessMessage(null), 5000);
      await Promise.all([fetchData(), refreshBranches()]);
    } catch (err: any) {
      setErrorMessage(err.message || 'Hitilafu wakati wa kusasisha tawi.');
    } finally {
      setSubmittingEditBranch(false);
    }
  };

  // Handle Create Company (Super Admin only)
  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmittingCompany(true);
    try {
      await api.createCompany(companyForm);
      setIsCreateCompanyOpen(false);
      const cName = companyForm.name;
      setSuccessMessage(`Kampuni ya "${cName}" imesajiliwa kikamilifu pamoja na Units 30 za mwanzo! Mwenye kampuni anaweza kuingia na kuunda matawi yake.`);
      setTimeout(() => setSuccessMessage(null), 5000);
      setCompanyForm({
        name: '',
        registration_number: '',
        phone: '',
        email: '',
        region: 'Dar es Salaam',
        district: 'Ilala',
        address: '',
        adminUsername: '',
        adminFullName: '',
        adminEmail: ''
      });
      await Promise.all([fetchData(), refreshCompanies(), refreshBranches()]);
    } catch (err: any) {
      setErrorMessage(err.message || 'Hitilafu wakati wa kusajili kampuni.');
    } finally {
      setSubmittingCompany(false);
    }
  };

  const myCompanyUnits = selectedCompany?.units_balance ?? selectedCompany?.total_units ?? (companies[0]?.units_balance ?? 30);

  return (
    <div className="space-y-6">
      {/* Prominent Success / Error Notifications */}
      {successMessage && (
        <div className="rounded-2xl bg-emerald-500/15 border-2 border-emerald-500/40 p-4 text-emerald-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
              <Check className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{successMessage}</p>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-800 hover:text-emerald-950 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-2xl bg-red-500/15 border-2 border-red-500/40 p-4 text-red-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold shrink-0">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{errorMessage}</p>
          </div>
          <button onClick={() => setErrorMessage(null)} className="text-red-800 hover:text-red-950 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            {isSuperAdmin ? (
              <>
                <Building2 className="h-6 w-6 text-purple-700" />
                Makampuni & Units za Mfumo
              </>
            ) : (
              <>
                <Layers className="h-6 w-6 text-purple-700" />
                Matawi ya Kampuni & Salio la Units
              </>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isSuperAdmin
              ? 'Udhibiti wa makampuni yote ya mikopo na ugawaji wa Units za mfumo (Mmiliki wa mfumo ana makampuni na units)'
              : 'Usimamizi na uundaji wa matawi ya kampuni yako na salio la Units (Tawi linaundwa na mwenye kampuni)'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isSuperAdmin ? (
            <>
              <button
                onClick={() => setIsCreateCompanyOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-purple-300 bg-white px-3.5 py-2 text-xs font-bold text-purple-900 hover:bg-purple-50 transition cursor-pointer shadow-xs"
              >
                <Plus className="h-4 w-4 text-purple-700" />
                Sajili Kampuni Mpya
              </button>
              <button
                onClick={() => {
                  if (companies.length > 0 && !targetCompanyId) setTargetCompanyId(companies[0].id);
                  setIsAddUnitsOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-xs"
              >
                <Coins className="h-4 w-4" />
                Ongeza Units kwa Kampuni
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsCreateBranchOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md shadow-purple-600/20 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Unda Tawi Jipya
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VIEW 1: SUPER ADMIN VIEW (Makampuni, Uongezaji wa Units kwa Makampuni) */}
      {/* ========================================================================= */}
      {isSuperAdmin && (
        <div className="space-y-6">
          {/* Super Admin Search by Admin Username ONLY */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-purple-100 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Search className="h-4 w-4 text-purple-700" />
                  Tafuta Kampuni kwa Username ya Admin TU:
                </label>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Weka jina la mtumiaji la msimamizi wa kampuni (mfano: <span className="font-mono text-purple-700 font-bold">admin_kopa</span>)
                </p>
              </div>
              {searchAdminUsername && (
                <button
                  onClick={() => setSearchAdminUsername('')}
                  className="text-xs font-bold text-purple-700 hover:text-purple-900 self-start sm:self-auto cursor-pointer"
                >
                  Onyesha Makampuni Yote
                </button>
              )}
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-purple-400">
                <User className="h-4 w-4" />
              </div>
              <input
                type="text"
                value={searchAdminUsername}
                onChange={(e) => setSearchAdminUsername(e.target.value)}
                placeholder="Andika username ya admin hapa..."
                className="w-full pl-10 pr-10 py-3 rounded-xl border border-purple-200 bg-purple-50/30 text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-purple-600 focus:bg-white transition"
              />
              {searchAdminUsername && (
                <button
                  onClick={() => setSearchAdminUsername('')}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Super Admin Companies List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-purple-700" />
                Makampuni Yaliyosajiliwa (
                {companies.filter(c => !searchAdminUsername.trim() || (c.admin_username || '').toLowerCase().includes(searchAdminUsername.trim().toLowerCase())).length}
                {searchAdminUsername ? ` kati ya ${companies.length}` : ''})
              </h2>
              <span className="text-xs text-slate-500 font-medium hidden sm:inline">
                Mmiliki wa mfumo ana units na makampuni • Matawi yanaundwa na wamiliki wa makampuni
              </span>
            </div>

            {companies.filter(c => !searchAdminUsername.trim() || (c.admin_username || '').toLowerCase().includes(searchAdminUsername.trim().toLowerCase())).length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-purple-200 bg-white p-8 text-center space-y-2">
                <User className="mx-auto h-8 w-8 text-purple-300" />
                <p className="text-xs sm:text-sm font-bold text-slate-700">
                  Hakuna kampuni yenye username ya admin &quot;{searchAdminUsername}&quot;
                </p>
                <button
                  onClick={() => setSearchAdminUsername('')}
                  className="text-xs font-bold text-purple-700 hover:underline cursor-pointer"
                >
                  Bofya hapa kuona makampuni yote
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {companies
                  .filter(c => !searchAdminUsername.trim() || (c.admin_username || '').toLowerCase().includes(searchAdminUsername.trim().toLowerCase()))
                  .map(c => {
                    const uBalance = c.units_balance ?? c.total_units ?? 0;
                    return (
                      <div key={c.id} className="rounded-2xl bg-white p-5 border border-purple-100 shadow-xs space-y-3 flex flex-col justify-between hover:shadow-md transition">
                        <div>
                          <div className="flex justify-between items-start gap-2">
                            <div>
                              <h3 className="font-bold text-base text-slate-900">{c.name}</h3>
                              <p className="text-xs text-slate-500">{c.address || 'Tanzania'}</p>
                            </div>
                            <span className={`text-xs font-mono font-extrabold px-2.5 py-1 rounded-xl border shrink-0 ${
                              uBalance > 10
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : uBalance > 0
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-red-50 text-red-800 border-red-200'
                            }`}>
                              {uBalance} Units
                            </span>
                          </div>

                          {/* Admin Username Badge */}
                          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400 font-semibold">Admin Username:</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-purple-50 text-purple-900 border border-purple-200 text-xs font-mono font-black">
                              <User className="h-3 w-3 text-purple-600" />
                              @{c.admin_username || 'haijawekwa'}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-3 mt-2 border-t border-slate-100 text-xs">
                            <div>
                              <span className="text-slate-400 block text-[11px]">Matawi:</span>
                              <p className="font-bold text-slate-800">{c.branch_count || 0}</p>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[11px]">Wafanyakazi:</span>
                              <p className="font-bold text-slate-800">{c.staff_count || 0}</p>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[11px]">Namba ya Simu:</span>
                              <p className="font-bold text-slate-800 truncate">{c.phone || c.admin_phone || '-'}</p>
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-[11px] font-mono text-slate-400">ID: {c.id}</span>
                          <button
                            onClick={() => {
                              setTargetCompanyId(c.id);
                              setUnitTargetType('COMPANY');
                              setIsAddUnitsOpen(true);
                            }}
                            className="flex items-center gap-1 rounded-xl bg-purple-700 hover:bg-purple-800 text-white px-3 py-1.5 text-xs font-bold transition cursor-pointer shadow-xs"
                          >
                            <Coins className="h-3.5 w-3.5" />
                            Rekebisha Units (+/-)
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Unit Usage Audit History */}
          <div className="space-y-3 pt-2">
            <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <History className="h-4 w-4 text-purple-700" />
              Kumbukumbu ya Nyongeza na Matumizi ya Units
            </h3>
            <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                    <tr>
                      <th className="py-3 px-4">Tarehe</th>
                      <th className="py-3 px-4">Kampuni</th>
                      <th className="py-3 px-4">Tawi</th>
                      <th className="py-3 px-4">Kitendo</th>
                      <th className="py-3 px-4 text-center">Idadi</th>
                      <th className="py-3 px-4 text-center">Kabla</th>
                      <th className="py-3 px-4 text-center">Baada</th>
                      <th className="py-3 px-4">Maelezo</th>
                      <th className="py-3 px-4">Iliyoingizwa Na</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {unitHistory.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-slate-400">
                          Hakuna kumbukumbu za units zilizorekodiwa bado.
                        </td>
                      </tr>
                    ) : (
                      unitHistory.map((h) => (
                        <tr key={h.id} className="hover:bg-purple-50/40">
                          <td className="py-3 px-4 font-mono text-slate-600">{h.date_applied}</td>
                          <td className="py-3 px-4 font-bold text-slate-900">{h.company_name}</td>
                          <td className="py-3 px-4 text-slate-600">{h.branch_name || 'Kampuni Nzima'}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              h.action_type === 'ADD' ? 'bg-emerald-100 text-emerald-800' : h.action_type === 'DEDUCT' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                            }`}>
                              {h.action_type === 'ADD' ? 'Nyongeza (+)' : h.action_type === 'DEDUCT' ? 'Kupunguza (-)' : 'Kuweka (=)'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-purple-900">{h.units_count}</td>
                          <td className="py-3 px-4 text-center font-mono text-slate-500">{h.balance_before}</td>
                          <td className="py-3 px-4 text-center font-mono font-extrabold text-purple-950">{h.balance_after}</td>
                          <td className="py-3 px-4 text-slate-600">{h.notes || '-'}</td>
                          <td className="py-3 px-4 text-slate-600">{h.recorded_by}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: COMPANY OWNER & STAFF VIEW (Mwenye Kampuni anaunda na kusimamia Matawi) */}
      {/* ========================================================================= */}
      {!isSuperAdmin && (
        <div className="space-y-6">
          {/* Header Card for Company Branches (Hakuna units za kampuni zilizowekwa hapa, units ziko kwenye tawi husika tu) */}
          <div className="rounded-3xl bg-gradient-to-br from-purple-900 via-purple-800 to-indigo-900 p-6 sm:p-7 text-white shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-6 border border-purple-700/50">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-purple-200 border border-white/15">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Usimamizi wa Matawi • {selectedCompany?.name || user?.company_name || 'Kampuni ya Mikopo'}
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Matawi ya Kampuni Yako
              </h2>
              <p className="text-xs sm:text-sm text-purple-200 max-w-2xl">
                Kama mwenye kampuni, una mamlaka kamili ya kuunda matawi mapya, kuboresha vigezo vya mikopo vya kila tawi, na kusimamia shughuli zote za ndani.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                onClick={() => setIsCreateBranchOpen(true)}
                className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-xs sm:text-sm font-extrabold text-purple-950 shadow-lg hover:bg-purple-50 transition active:scale-95 cursor-pointer"
              >
                <Plus className="h-4 w-4 text-purple-900" />
                Unda Tawi Jipya Sasa
              </button>
            </div>
          </div>

          {/* Branches List Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-purple-700" />
                Matawi ya Kampuni Yako ({branches.length})
              </h2>
              <span className="text-xs text-slate-500 font-medium">
                Mwenye kampuni ndiye anayeunda na kusimamia matawi
              </span>
            </div>

            {branches.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-purple-200 bg-purple-50/50 p-8 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-purple-100 flex items-center justify-center text-purple-800">
                  <Building2 className="h-6 w-6" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">Bado Hujaunda Tawi Lolote</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Kama mwenye kampuni, unaweza kuanzisha matawi mapya katika mikoa na wilaya tofauti ili wafanyakazi wako waweze kutoa mikopo.
                </p>
                <button
                  onClick={() => setIsCreateBranchOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md"
                >
                  <Plus className="h-4 w-4" />
                  Unda Tawi la Kwanza
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {branches.map(b => {
                  const bUnits = b.units_balance ?? 0;
                  const isLocked = bUnits <= 0 || !b.is_active;

                  return (
                    <div key={b.id} className="rounded-2xl bg-white p-5 border border-purple-100 shadow-xs space-y-4 flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <h3 className="font-extrabold text-slate-900 text-base">{b.name}</h3>
                            <p className="text-xs text-slate-500 font-medium flex items-center gap-1 mt-0.5">
                              <MapPin className="h-3.5 w-3.5 text-purple-600" />
                              {b.region}, {b.district}
                            </p>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            !isLocked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}>
                            {!isLocked ? 'Hai (Inafanya Kazi)' : 'Limefungwa (0 Units)'}
                          </span>
                        </div>

                        {/* Units Badge for this specific branch only */}
                        <div className="mt-3 py-1.5 px-3 rounded-xl bg-purple-50/80 border border-purple-100 flex items-center justify-between text-xs">
                          <span className="text-slate-500 font-medium text-[11px]">Baki ya Units ya Tawi Hili:</span>
                          <span className={`font-mono font-black ${bUnits > 5 ? 'text-purple-900' : bUnits > 0 ? 'text-amber-700' : 'text-red-700'}`}>
                            {bUnits} Units
                          </span>
                        </div>

                        <div className="space-y-1.5 pt-3 mt-2 border-t border-slate-100 text-xs text-slate-600">
                          <div className="flex justify-between">
                            <span>Kiwango cha Chini cha Mkopo:</span>
                            <strong className="font-mono text-slate-900">TZS {Number(b.min_loan).toLocaleString()}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Kiwango cha Juu cha Mkopo:</span>
                            <strong className="font-mono text-slate-900">TZS {Number(b.max_loan).toLocaleString()}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Kodi ya VAT (%):</span>
                            <strong className="text-slate-900">{b.vat_percentage}%</strong>
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                            <span>Dhamana ya Lazima:</span>
                            <strong className={b.collateral_required ? 'text-purple-700' : 'text-slate-500'}>
                              {b.collateral_required ? 'Ndiyo' : 'Hapana'}
                            </strong>
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Mdhamini wa Lazima:</span>
                            <strong className={b.guarantor_required ? 'text-purple-700' : 'text-slate-500'}>
                              {b.guarantor_required ? 'Ndiyo' : 'Hapana'}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[11px] font-mono text-slate-400">ID: {b.id}</span>
                        <button
                          onClick={() => setEditingBranch(b)}
                          className="flex items-center gap-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 px-3 py-1.5 text-xs font-bold border border-purple-200 transition cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5 text-purple-700" />
                          Hariri Mipangilio
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 1: ADJUST UNITS (ADD, DEDUCT, SET) - Super Admin Only */}
      {/* ========================================================================= */}
      {isAddUnitsOpen && isSuperAdmin && (() => {
        const selectedComp = companies.find(c => c.id === targetCompanyId) || companies[0];
        const compBranches = branches.filter(b => b.company_id === (selectedComp?.id || ''));
        const selectedBranch = branches.find(b => b.id === targetBranchId) || compBranches[0];

        const currentBal = unitTargetType === 'BRANCH'
          ? Number(selectedBranch?.units_balance ?? 0)
          : Number(selectedComp?.units_balance ?? selectedComp?.total_units ?? 0);

        const countNum = Number(unitsToAdd) || 0;
        let newProjected = currentBal;
        if (unitAdjustmentMode === 'ADD') newProjected = currentBal + countNum;
        else if (unitAdjustmentMode === 'DEDUCT') newProjected = Math.max(0, currentBal - countNum);
        else if (unitAdjustmentMode === 'SET') newProjected = Math.max(0, countNum);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 my-6 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-purple-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                    <Coins className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900">Kurekebisha Units za Mfumo</h3>
                    <p className="text-[11px] text-slate-500">Ongeza (+), Punguza (-), au Weka Salio (=) kwa Tawi au Kampuni</p>
                  </div>
                </div>
                <button onClick={() => setIsAddUnitsOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer p-1">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleAdjustUnits} className="space-y-4 text-xs">
                {/* 1. Lengo la Marekebisho: Tawi Maalum au Kampuni Nzima */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Lengo la Units:</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUnitTargetType('BRANCH');
                        if (compBranches.length > 0 && !targetBranchId) {
                          setTargetBranchId(compBranches[0].id);
                        }
                      }}
                      className={`py-2 px-3 rounded-xl font-bold border transition text-center cursor-pointer ${
                        unitTargetType === 'BRANCH'
                          ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                      }`}
                    >
                      Tawi Maalum (Lengo la Tawi)
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnitTargetType('COMPANY')}
                      className={`py-2 px-3 rounded-xl font-bold border transition text-center cursor-pointer ${
                        unitTargetType === 'COMPANY'
                          ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                      }`}
                    >
                      Kampuni Nzima
                    </button>
                  </div>
                </div>

                {/* Chagua Kampuni */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chagua Kampuni *</label>
                  <select
                    value={targetCompanyId || (selectedComp?.id || '')}
                    onChange={(e) => {
                      const cId = e.target.value;
                      setTargetCompanyId(cId);
                      const bList = branches.filter(b => b.company_id === cId);
                      if (bList.length > 0) setTargetBranchId(bList[0].id);
                      else setTargetBranchId('');
                    }}
                    required
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-purple-600 focus:outline-hidden"
                  >
                    {companies.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.admin_username ? `(@${c.admin_username})` : ''} • Salio: {c.units_balance ?? c.total_units ?? 0} Units
                      </option>
                    ))}
                  </select>
                </div>

                {/* Chagua Tawi (Kama Lengo ni Tawi) */}
                {unitTargetType === 'BRANCH' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Chagua Tawi la Kampuni Hii *</label>
                    {compBranches.length === 0 ? (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 font-semibold text-xs">
                        Kampuni hii haina matawi yaliyoundwa bado. Badili lengo kuwa &quot;Kampuni Nzima&quot; au mwenye kampuni aunde tawi kwanza.
                      </div>
                    ) : (
                      <select
                        value={targetBranchId || compBranches[0]?.id || ''}
                        onChange={(e) => setTargetBranchId(e.target.value)}
                        required
                        className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-purple-600 focus:outline-hidden"
                      >
                        {compBranches.map(b => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.region}, {b.district}) • Salio: {b.units_balance ?? 0} Units {!b.is_active || (b.units_balance ?? 0) <= 0 ? '[LIMEFUNGWA]' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {/* 2. Njia ya Marekebisho (Mode: ADD, DEDUCT, SET) */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Chagua Kitendo cha Units:</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setUnitAdjustmentMode('ADD')}
                      className={`py-2 px-2 rounded-xl font-bold border transition text-center cursor-pointer flex items-center justify-center gap-1 ${
                        unitAdjustmentMode === 'ADD'
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Ongeza (+)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnitAdjustmentMode('DEDUCT')}
                      className={`py-2 px-2 rounded-xl font-bold border transition text-center cursor-pointer flex items-center justify-center gap-1 ${
                        unitAdjustmentMode === 'DEDUCT'
                          ? 'bg-amber-700 text-white border-amber-700 shadow-xs'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      <Minus className="h-3.5 w-3.5" />
                      <span>Punguza (-)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnitAdjustmentMode('SET')}
                      className={`py-2 px-2 rounded-xl font-bold border transition text-center cursor-pointer flex items-center justify-center gap-1 ${
                        unitAdjustmentMode === 'SET'
                          ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                          : 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100'
                      }`}
                    >
                      <span>= Weka Salio</span>
                    </button>
                  </div>
                </div>

                {/* Shortcuts */}
                {unitAdjustmentMode === 'ADD' && (
                  <div>
                    <label className="block text-slate-500 mb-1">Vifurushi vya Haraka:</label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {['30', '60', '90', '180'].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setUnitsToAdd(val)}
                          className={`rounded-lg py-1.5 text-xs font-bold border transition ${
                            unitsToAdd === val
                              ? 'bg-purple-900 text-white border-purple-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                          }`}
                        >
                          +{val}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Idadi ya Units Input */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {unitAdjustmentMode === 'ADD'
                      ? 'Idadi ya Units za Kuongeza *'
                      : unitAdjustmentMode === 'DEDUCT'
                      ? 'Idadi ya Units za Kupunguza *'
                      : 'Weka Salio Jipya Moja kwa Moja *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={unitsToAdd}
                    onChange={(e) => setUnitsToAdd(e.target.value)}
                    placeholder="10"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                  {unitAdjustmentMode === 'DEDUCT' && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Mfano: Kama tawi lina units 30 na unataka libaki na 10, punguza units 20.
                    </p>
                  )}
                </div>

                {/* Calculation Preview Box */}
                <div className="rounded-2xl bg-purple-50/80 p-3.5 border border-purple-100 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Salio la Sasa:</span>
                      <span className="font-mono text-slate-800 text-sm">{currentBal} Units</span>
                    </div>
                    <div className="text-purple-600 font-extrabold text-base">
                      {unitAdjustmentMode === 'ADD' ? '+' : unitAdjustmentMode === 'DEDUCT' ? '-' : '='}
                    </div>
                    <div>
                      <span className="text-purple-700 block text-[11px]">Mabadiliko:</span>
                      <span className="font-mono text-purple-900 text-sm">{countNum} Units</span>
                    </div>
                    <div className="text-slate-400 font-bold">→</div>
                    <div className="text-right">
                      <span className="text-slate-700 block text-[11px]">Salio Jipya Litakalobaki:</span>
                      <span className={`font-mono font-black text-base ${newProjected > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {newProjected} Units
                      </span>
                    </div>
                  </div>

                  {newProjected <= 0 ? (
                    <div className="rounded-xl bg-red-100 border border-red-200 p-2.5 text-red-900 text-[11px] font-bold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                      <span>Onyo: Salio likiwa 0 Units, tawi/kampuni litafungwa moja kwa moja (Locked) hadi units ziongezwe tena!</span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-800 font-semibold">
                      ✓ Baada ya mabadiliko haya, tawi/kampuni litafanya kazi kwa siku {newProjected} kabla ya kufungwa.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Maelezo / Sababu ya Marekebisho (Hiari)</label>
                  <input
                    type="text"
                    value={unitNotes}
                    onChange={(e) => setUnitNotes(e.target.value)}
                    placeholder="Mfano: Malipo ya miezi mitatu / Marekebisho ya mkataba"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAddUnitsOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingUnits || (unitTargetType === 'BRANCH' && compBranches.length === 0)}
                    className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md disabled:opacity-50"
                  >
                    {submittingUnits ? 'Inahifadhi...' : 'Thibitisha na Sasisha Units'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL 2: CREATE BRANCH (Company Owner creates branch) */}
      {/* ========================================================================= */}
      {isCreateBranchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl my-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-purple-100 pb-3 mb-4">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Unda Tawi Jipya la Kampuni</h3>
                <p className="text-xs text-slate-500">Tawi litaundwa chini ya kampuni yako na kutumia units zake</p>
              </div>
              <button onClick={() => setIsCreateBranchOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBranch} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Tawi *</label>
                <input
                  type="text"
                  required
                  value={branchForm.name}
                  onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                  placeholder="Mfano: Tawi la Kariakoo Mjini"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mkoa *</label>
                  <select
                    required
                    value={branchForm.region}
                    onChange={(e) => {
                      const selectedRegion = e.target.value;
                      const availableDistricts = getDistrictsByRegion(selectedRegion);
                      setBranchForm({
                        ...branchForm,
                        region: selectedRegion,
                        district: availableDistricts[0] || ''
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                  >
                    {TANZANIA_REGION_LIST.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Wilaya *</label>
                  <select
                    required
                    value={branchForm.district}
                    onChange={(e) => setBranchForm({ ...branchForm, district: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                  >
                    {getDistrictsByRegion(branchForm.region).map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Chini cha Mkopo (TZS)</label>
                  <input
                    type="number"
                    min="1000"
                    required
                    value={branchForm.min_loan}
                    onChange={(e) => setBranchForm({ ...branchForm, min_loan: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Juu cha Mkopo (TZS)</label>
                  <input
                    type="number"
                    min="1000"
                    required
                    value={branchForm.max_loan}
                    onChange={(e) => setBranchForm({ ...branchForm, max_loan: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kodi ya VAT (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={branchForm.vat_percentage}
                  onChange={(e) => setBranchForm({ ...branchForm, vat_percentage: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="rounded-xl bg-purple-50/70 p-3.5 border border-purple-100 space-y-2">
                <span className="text-xs font-bold text-purple-950 block">Masharti ya Utoaji Mikopo kwenye Tawi:</span>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={branchForm.collateral_required}
                    onChange={(e) => setBranchForm({ ...branchForm, collateral_required: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Lazimisha Mteja kuwa na Dhamana kabla ya kuidhinishiwa mkopo</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={branchForm.guarantor_required}
                    onChange={(e) => setBranchForm({ ...branchForm, guarantor_required: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Lazimisha Mteja kuwa na Mdhamini kabla ya kuidhinishiwa mkopo</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateBranchOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingBranch}
                  className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md disabled:opacity-50"
                >
                  {submittingBranch ? 'Inahifadhi Tawi...' : 'Hifadhi Tawi Jipya'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: EDIT BRANCH */}
      {/* ========================================================================= */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl my-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-purple-100 pb-3 mb-4">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Hariri Mipangilio ya Tawi</h3>
                <p className="text-xs text-slate-500">{editingBranch.name}</p>
              </div>
              <button onClick={() => setEditingBranch(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateBranch} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Tawi *</label>
                <input
                  type="text"
                  required
                  value={editingBranch.name}
                  onChange={(e) => setEditingBranch({ ...editingBranch, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mkoa *</label>
                  <input
                    type="text"
                    required
                    value={editingBranch.region}
                    onChange={(e) => setEditingBranch({ ...editingBranch, region: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Wilaya *</label>
                  <input
                    type="text"
                    required
                    value={editingBranch.district}
                    onChange={(e) => setEditingBranch({ ...editingBranch, district: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Chini (TZS)</label>
                  <input
                    type="number"
                    value={editingBranch.min_loan}
                    onChange={(e) => setEditingBranch({ ...editingBranch, min_loan: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Juu (TZS)</label>
                  <input
                    type="number"
                    value={editingBranch.max_loan}
                    onChange={(e) => setEditingBranch({ ...editingBranch, max_loan: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-purple-50/70 p-3.5 border border-purple-100 space-y-2">
                <span className="text-xs font-bold text-purple-950 block">Masharti ya Mikopo & Hali:</span>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.collateral_required}
                    onChange={(e) => setEditingBranch({ ...editingBranch, collateral_required: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Dhamana ya Lazima</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.guarantor_required}
                    onChange={(e) => setEditingBranch({ ...editingBranch, guarantor_required: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Mdhamini wa Lazima</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editingBranch.is_active}
                    onChange={(e) => setEditingBranch({ ...editingBranch, is_active: e.target.checked })}
                    className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span className="font-bold text-slate-900">Tawi Lipo Hai (Inafanya Kazi)</span>
                </label>
              </div>

              {/* Njia za Malipo Zinazotumika Ofisini */}
              <div className="rounded-xl border border-purple-200 bg-white p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    💳 Njia za Malipo ya Ofisi (Payment Methods):
                  </span>
                  <span className="text-[10px] text-purple-700 font-semibold">
                    Inatumika kwenye marejesho
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { key: 'CASH', label: '💵 Taslimu (Cash)' },
                    { key: 'MPESA', label: '📱 Vodacom M-Pesa' },
                    { key: 'TIGO_PESA', label: '📱 Tigo Pesa' },
                    { key: 'AIRTEL_MONEY', label: '📱 Airtel Money' },
                    { key: 'HALOPESA', label: '📱 HaloPesa' },
                    { key: 'NMB', label: '🏦 Benki ya NMB' },
                    { key: 'CRDB', label: '🏦 Benki ya CRDB' },
                    { key: 'NBC', label: '🏦 Benki ya NBC' }
                  ].map((method) => {
                    const currentMethods = editingBranch.payment_methods || ['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL_MONEY'];
                    const isChecked = currentMethods.includes(method.key) || currentMethods.includes(method.key.replace(/_/g, ' '));

                    return (
                      <label key={method.key} className="flex items-center gap-2 p-1.5 rounded-lg border border-slate-100 hover:bg-purple-50/50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            let next: string[];
                            if (e.target.checked) {
                              next = [...currentMethods, method.key];
                            } else {
                              next = currentMethods.filter(m => m !== method.key && m !== method.key.replace(/_/g, ' '));
                            }
                            setEditingBranch({ ...editingBranch, payment_methods: next });
                          }}
                          className="h-3.5 w-3.5 rounded text-purple-600 focus:ring-purple-500"
                        />
                        <span className="font-semibold text-slate-800 text-[11px]">{method.label}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 italic">
                  * Kusanidi namba za Lipa (Till / Lipa Namba) au nambari kamili za akaunti za benki, fungua ukurasa wa <strong>Mpangilio</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingBranch(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingEditBranch}
                  className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md disabled:opacity-50"
                >
                  {submittingEditBranch ? 'Inasasisha...' : 'Hifadhi Mabadiliko'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: CREATE COMPANY (Super Admin Only) */}
      {/* ========================================================================= */}
      {isCreateCompanyOpen && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl my-6 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-purple-100 pb-3 mb-4">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Sajili Kampuni Mpya ya Mikopo</h3>
                <p className="text-xs text-slate-500">Mfumo utatenga Units 30 za mwanzo kwa kampuni hii</p>
              </div>
              <button onClick={() => setIsCreateCompanyOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Kampuni *</label>
                <input
                  type="text"
                  required
                  value={companyForm.name}
                  onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                  placeholder="Mfano: Vision Microfinance Ltd"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Namba ya Usajili (BRELA)</label>
                  <input
                    type="text"
                    value={companyForm.registration_number}
                    onChange={(e) => setCompanyForm({ ...companyForm, registration_number: e.target.value })}
                    placeholder="TZ-BRELA-..."
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Simu ya Kampuni</label>
                  <input
                    type="tel"
                    value={companyForm.phone}
                    onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                    placeholder="07XXXXXXXX"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mkoa wa Makao Makuu *</label>
                  <select
                    required
                    value={companyForm.region}
                    onChange={(e) => {
                      const selectedRegion = e.target.value;
                      const availableDistricts = getDistrictsByRegion(selectedRegion);
                      setCompanyForm({
                        ...companyForm,
                        region: selectedRegion,
                        district: availableDistricts[0] || ''
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                  >
                    {TANZANIA_REGION_LIST.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Wilaya ya Makao Makuu *</label>
                  <select
                    required
                    value={companyForm.district}
                    onChange={(e) => setCompanyForm({ ...companyForm, district: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                  >
                    {getDistrictsByRegion(companyForm.region).map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Anwani ya Mtaa / Jengo la Ofisi</label>
                <input
                  type="text"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  placeholder="Mfano: Mtaa wa Samora, Jengo la Benjamin Mkapa"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="rounded-xl bg-purple-50/70 p-3.5 border border-purple-100 space-y-3">
                <span className="text-xs font-bold text-purple-950 block">Akaunti ya Awali ya Mwenye Kampuni (Company Admin):</span>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jina Kamili la Msimamizi *</label>
                  <input
                    type="text"
                    required
                    value={companyForm.adminFullName}
                    onChange={(e) => setCompanyForm({ ...companyForm, adminFullName: e.target.value })}
                    placeholder="Amina Salum"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
                    <input
                      type="text"
                      required
                      value={companyForm.adminUsername}
                      onChange={(e) => setCompanyForm({ ...companyForm, adminUsername: e.target.value })}
                      placeholder="admin_vision"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Barua Pepe ya Google ya Admin *</label>
                    <input
                      type="email"
                      required
                      value={companyForm.adminEmail}
                      onChange={(e) => setCompanyForm({ ...companyForm, adminEmail: e.target.value })}
                      placeholder="mmiliki@gmail.com"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs focus:border-purple-600 focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateCompanyOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingCompany}
                  className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer shadow-md disabled:opacity-50"
                >
                  {submittingCompany ? 'Inasajili Kampuni...' : 'Sajili Kampuni Sasa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

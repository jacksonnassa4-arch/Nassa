import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  Building2,
  Calendar,
  Layers,
  CreditCard,
  Receipt,
  UserCheck,
  RefreshCw,
  Settings,
  ShieldCheck,
  ChevronRight,
  CheckCircle2,
  Clock,
  Sparkles,
  HelpCircle,
  FileSpreadsheet,
  Calculator,
  History,
  Plus,
  ArrowLeft,
  X,
  Phone,
  Mail,
  MapPin,
  Lock,
  Landmark,
  Smartphone,
  Copy,
  Check,
  Home,
  Search,
  PlusCircle,
  User,
  FileEdit,
  Hand,
  MessageSquare,
  Info,
  Store,
  Trash2,
  DollarSign,
  Minus
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Company, Branch } from '../types.ts';
import { TANZANIA_REGION_LIST, getDistrictsByRegion } from '../data/tanzaniaLocations.ts';

interface DashboardProps {
  onNavigate: (page: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const {
    user,
    currentBranchId,
    setCurrentBranchId,
    branches,
    companies,
    selectedCompanyId,
    setSelectedCompanyId,
    selectedCompany,
    refreshCompanies,
    refreshBranches
  } = useAuth();

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  // Super Admin: Search companies strictly by admin username
  const [searchAdminUsername, setSearchAdminUsername] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  // Modals for Super Admin: Register Company & Add/Adjust Units
  const [isCreateCompanyOpen, setIsCreateCompanyOpen] = useState(false);
  const [isAddUnitsOpen, setIsAddUnitsOpen] = useState(false);
  const [submittingCompany, setSubmittingCompany] = useState(false);
  const [submittingUnits, setSubmittingUnits] = useState(false);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null);

  // Adjust Units Form (Super Admin: ADD, DEDUCT, SET kwa Kampuni au Tawi Maalum)
  const [unitAdjustmentMode, setUnitAdjustmentMode] = useState<'ADD' | 'DEDUCT' | 'SET'>('ADD');
  const [unitTargetType, setUnitTargetType] = useState<'COMPANY' | 'BRANCH'>('BRANCH');
  const [targetCompanyId, setTargetCompanyId] = useState<string>('');
  const [targetBranchId, setTargetBranchId] = useState<string>('');
  const [unitsToAdd, setUnitsToAdd] = useState<string>('30');
  const [unitNotes, setUnitNotes] = useState<string>('');
  const [branchUnitLogs, setBranchUnitLogs] = useState<any[]>([]);
  const [loadingUnitLogs, setLoadingUnitLogs] = useState<boolean>(false);

  // Create Branch Modal for Company Admin (Tawi anaunda mwenye kampuni sio mmiliki wa mfumo)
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

  // Register Company Form (Super Admin sajili kampuni na msimamizi wake tu, haundi matawi)
  const [companyForm, setCompanyForm] = useState({
    name: '',
    registration_number: '',
    phone: '',
    email: '',
    region: 'Dar es Salaam',
    district: 'Ilala',
    address: '',
    adminFullName: '',
    adminUsername: '',
    adminPhone: '',
    adminEmail: ''
  });

  // Customer registration modal inside active branch
  const [isRegisterCustomerOpen, setIsRegisterCustomerOpen] = useState(false);
  const [submittingCustomer, setSubmittingCustomer] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    first_name: '',
    middle_name: '',
    last_name: '',
    nickname: '',
    phone: '',
    has_whatsapp: true,
    street: '',
    house_number: '',
    occupation: '',
    gender: 'ME',
    requested_amount: '',
  });

  const [copiedPayKey, setCopiedPayKey] = useState<string | null>(null);
  const [branchSearch, setBranchSearch] = useState<string>('');
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<string>('');
  const [companyAdminView, setCompanyAdminView] = useState<'HOME' | 'BRANCHES' | 'BRANCH_VIEW'>(() => {
    if (user?.role === 'STAFF' || user?.role === 'BRANCH_ADMIN') {
      if (branches.length === 1 || (user.branch_ids && user.branch_ids.length === 1)) {
        return 'BRANCH_VIEW';
      }
      return 'BRANCHES';
    }
    return 'BRANCHES';
  });

  // Track branch changes: single branch opens directly into workstation; multi-branch shows selection when unselected
  const prevBranchIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (user && user.role !== 'SUPER_ADMIN') {
      if (branches.length === 1) {
        if (currentBranchId !== branches[0].id) {
          setCurrentBranchId(branches[0].id);
        }
        setCompanyAdminView('BRANCH_VIEW');
      } else if (branches.length > 1) {
        if (prevBranchIdRef.current !== undefined && prevBranchIdRef.current !== currentBranchId) {
          if (currentBranchId) {
            setCompanyAdminView('BRANCH_VIEW');
          } else {
            setCompanyAdminView('BRANCHES');
          }
        }
      }
      prevBranchIdRef.current = currentBranchId;
    }
  }, [currentBranchId, branches, user]);
  const [isDeleteBranchOpen, setIsDeleteBranchOpen] = useState(false);
  const [deletingBranch, setDeletingBranch] = useState(false);

  const fetchDashboardData = async (isManualRefresh = false) => {
    if (!user) return;
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const validBranchId = (currentBranchId && currentBranchId !== 'undefined' && currentBranchId !== 'null' && currentBranchId !== 'all')
        ? currentBranchId
        : undefined;

      const res = await api.getDashboard({
        branchId: validBranchId,
        date: selectedDate,
      });
      setData(res);
    } catch (err: any) {
      console.warn('Dashboard fetch notice:', err?.message || err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    // Fetch financial dashboard for company users (both company-level overview and branch-level)
    if (!isSuperAdmin) {
      fetchDashboardData();
    } else {
      setLoading(false);
    }
  }, [user, currentBranchId, selectedDate, isSuperAdmin]);

  useEffect(() => {
    // Super Admin loads unit history for the selected company or all companies
    if (isSuperAdmin) {
      setLoadingUnitLogs(true);
      api.getUnitHistory(selectedCompanyId ? { companyId: selectedCompanyId } : undefined)
        .then(res => setBranchUnitLogs(res))
        .catch(err => console.error('Failed to load unit logs:', err))
        .finally(() => setLoadingUnitLogs(false));
    }
  }, [isSuperAdmin, selectedCompanyId]);

  // Set default target company for units modal
  useEffect(() => {
    if (companies.length > 0 && !targetCompanyId) {
      if (selectedCompanyId) {
        setTargetCompanyId(selectedCompanyId);
      } else {
        setTargetCompanyId(companies[0].id);
      }
    }
  }, [companies, selectedCompanyId, targetCompanyId]);

  const showNotification = (msg: string) => {
    setActionSuccessMessage(msg);
    setTimeout(() => {
      setActionSuccessMessage(null);
    }, 4500);
  };

  const showError = (msg: string) => {
    setActionErrorMessage(msg);
    setTimeout(() => {
      setActionErrorMessage(null);
    }, 6000);
  };

  // Handle Create Company (Super Admin only - sajili kampuni & units za mwanzo)
  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.name.trim() || !companyForm.adminUsername.trim() || !companyForm.adminEmail.trim()) {
      showError('Tafadhali jaza Jina la Kampuni, Username na Barua Pepe ya Google ya Admin.');
      return;
    }

    setSubmittingCompany(true);
    setActionErrorMessage(null);
    try {
      await api.createCompany(companyForm);
      showNotification(`Kampuni ya "${companyForm.name}" imesajiliwa kikamilifu pamoja na Units 30. Mwenye kampuni akishaingia kwa Google (${companyForm.adminEmail}) ndiye atakayeunda matawi yake.`);
      setIsCreateCompanyOpen(false);
      setCompanyForm({
        name: '',
        registration_number: '',
        phone: '',
        email: '',
        region: 'Dar es Salaam',
        district: 'Ilala',
        address: '',
        adminFullName: '',
        adminUsername: '',
        adminPhone: '',
        adminEmail: ''
      });
      await Promise.all([refreshCompanies(), refreshBranches()]);
    } catch (err: any) {
      showError(err.message || 'Hitilafu wakati wa kusajili kampuni.');
    } finally {
      setSubmittingCompany(false);
    }
  };

  // Handle Adjust Units (Super Admin: Ongeza +, Punguza -, au Weka Salio = kwa Kampuni au Tawi Maalum)
  const handleAddUnits = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(unitsToAdd);
    if (isNaN(count) || count < 0) {
      showError('Tafadhali weka idadi sahihi ya Units.');
      return;
    }
    if (unitTargetType === 'BRANCH' && !targetBranchId) {
      showError('Tafadhali chagua tawi linalohusika.');
      return;
    }
    if (unitTargetType === 'COMPANY' && !targetCompanyId) {
      showError('Tafadhali chagua kampuni inayohusika.');
      return;
    }

    setSubmittingUnits(true);
    setActionErrorMessage(null);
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
      const targetTitle = res.branchName ? `Tawi la "${res.branchName}"` : `Kampuni ya "${res.companyName || 'mteja'}"`;
      const actionText = unitAdjustmentMode === 'ADD' 
        ? `Zimeongezwa Units +${count}` 
        : unitAdjustmentMode === 'DEDUCT' 
        ? `Zimepunguzwa Units -${count}` 
        : `Imewekwa Units =${count}`;

      const lockNotice = res.newBalance <= 0 
        ? ' (TAWI/KAMPUNI LIMEFUNGWA KWA SABABU UNITS NI 0)' 
        : '';

      showNotification(`${actionText} kwa ${targetTitle}! Salio Jipya: ${res.newBalance} Units.${lockNotice}`);
      setIsAddUnitsOpen(false);
      setUnitNotes('');
      await Promise.all([refreshBranches(), refreshCompanies()]);
    } catch (err: any) {
      showError(err.message || 'Hitilafu wakati wa kurekebisha units.');
    } finally {
      setSubmittingUnits(false);
    }
  };

  // Handle Create Branch (Tawi anaunda mwenye kampuni sio mmiliki wa mfumo)
  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchForm.name.trim() || !branchForm.region.trim() || !branchForm.district.trim()) {
      showError('Tafadhali jaza Jina la Tawi, Mkoa na Wilaya.');
      return;
    }

    setSubmittingBranch(true);
    setActionErrorMessage(null);
    try {
      const res = await api.createBranch({
        ...branchForm,
        min_loan: Number(branchForm.min_loan),
        max_loan: Number(branchForm.max_loan),
        vat_percentage: Number(branchForm.vat_percentage)
      });
      showNotification(`Tawi jipya la "${branchForm.name}" limeundwa kikamilifu kwa kampuni yako!`);
      setIsCreateBranchOpen(false);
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
      await refreshBranches();
      if (res?.branchId) {
        setCurrentBranchId(res.branchId);
      }
    } catch (err: any) {
      showError(err.message || 'Hitilafu wakati wa kuunda tawi.');
    } finally {
      setSubmittingBranch(false);
    }
  };

  // Handle Register Customer inside current branch
  const handleRegisterCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBranchId) {
      showError('Ili kusajili mteja lazima uingie kwenye tawi husika kwanza ili kuepusha kuchanganya wateja kwenye matawi ambayo sio yao.');
      return;
    }
    if (!customerForm.first_name.trim() || !customerForm.last_name.trim() || !customerForm.phone.trim() || !customerForm.street.trim() || !customerForm.occupation.trim()) {
      showError('Tafadhali jaza taarifa zote za lazima (Jina la Kwanza, Jina la Ukoo, Namba ya Simu, Mtaa, Kazi).');
      return;
    }

    setSubmittingCustomer(true);
    setActionErrorMessage(null);
    try {
      await api.createCustomer({
        ...customerForm,
        branch_id: currentBranchId,
      });
      showNotification(`Mteja "${customerForm.first_name} ${customerForm.last_name}" amesajiliwa kikamilifu ndani ya tawi la ${currentBranch?.name || 'tawi hili'}!`);
      setIsRegisterCustomerOpen(false);
      setCustomerForm({
        first_name: '',
        middle_name: '',
        last_name: '',
        nickname: '',
        phone: '',
        has_whatsapp: true,
        street: '',
        house_number: '',
        occupation: '',
        gender: 'ME',
        requested_amount: '',
      });
      fetchDashboardData(true);
    } catch (err: any) {
      showError(err.message || 'Hitilafu wakati wa kusajili mteja.');
    } finally {
      setSubmittingCustomer(false);
    }
  };

  const formatMoney = (val: number | string | undefined | null) => {
    const num = Number(val || 0);
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  };

  const handleDeleteBranch = async () => {
    if (!currentBranchId) return;
    setDeletingBranch(true);
    setActionErrorMessage(null);
    try {
      await api.deleteBranch(currentBranchId);
      await refreshBranches();
      setCurrentBranchId('');
      setCompanyAdminView('BRANCHES');
      setIsDeleteBranchOpen(false);
      setActionSuccessMessage('Tawi limeondolewa kikamilifu.');
    } catch (err: any) {
      setActionErrorMessage(err.message || 'Hitilafu wakati wa kuondoa tawi.');
      setIsDeleteBranchOpen(false);
    } finally {
      setDeletingBranch(false);
    }
  };
  const marejeshoLeo = Number(data?.marejeshoLeo || 0);
  const mategemeoLeo = Number(data?.mategemeoLeo || 0);
  const isiyorejeshwaLeo = Number(data?.isiyorejeshwaLeo || 0);
  const bakiKuu = Number(data?.bakiKuu || 0);
  const jumlaYaMadeni = Number(data?.jumlaYaMadeni || 0);

  const totalCompanyUnits = branches.reduce(
    (acc, b) => acc + (b.units_balance || 0),
    0
  );

  const currentBranch = branches.find((b) => b.id === currentBranchId);
  const userInitials =
    user?.full_name
      ?.split(' ')
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase() || 'AD';

  const collectionPercentage =
    mategemeoLeo > 0
      ? Math.min(100, Math.round((marejeshoLeo / mategemeoLeo) * 100))
      : marejeshoLeo > 0
      ? 100
      : 0;

  // Filter branches for the selected company if any
  const companyBranches = selectedCompanyId
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;

  // Target company and branch for unit adjustment modal preview
  const selectedUnitTargetCompany = companies.find(c => c.id === targetCompanyId) || companies[0];
  const targetCompanyBranches = selectedUnitTargetCompany 
    ? branches.filter(b => b.company_id === selectedUnitTargetCompany.id) 
    : [];
  const selectedUnitTargetBranch = targetCompanyBranches.find(b => b.id === targetBranchId) || targetCompanyBranches[0];

  const currentTargetBalance = unitTargetType === 'BRANCH'
    ? Number(selectedUnitTargetBranch?.units_balance ?? 0)
    : Number(selectedUnitTargetCompany?.units_balance ?? selectedUnitTargetCompany?.total_units ?? 0);

  const countUnits = Number(unitsToAdd) || 0;
  let newProjectedBalance = currentTargetBalance;
  if (unitAdjustmentMode === 'ADD') newProjectedBalance = currentTargetBalance + countUnits;
  else if (unitAdjustmentMode === 'DEDUCT') newProjectedBalance = Math.max(0, currentTargetBalance - countUnits);
  else if (unitAdjustmentMode === 'SET') newProjectedBalance = Math.max(0, countUnits);

  // Filter companies strictly by admin username for Super Admin
  const filteredSuperAdminCompanies = companies.filter(c => {
    if (!searchAdminUsername.trim()) return true;
    return (c.admin_username || '').toLowerCase().includes(searchAdminUsername.trim().toLowerCase());
  });

  // =========================================================================
  // CASE 1: SUPER ADMIN ROOT VIEW (Orodha ya Makampuni, Sajili Kampuni, Ongeza Units Tu)
  // When Super Admin has NOT selected a company yet:
  // =========================================================================
  if (isSuperAdmin && !selectedCompanyId) {
    return (
      <div className="space-y-6 pb-12 animate-in fade-in duration-200">
        {/* Success Alert Banner */}
        {actionSuccessMessage && (
          <div className="rounded-2xl bg-emerald-600 text-white p-4 shadow-lg flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2 text-sm font-bold">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>{actionSuccessMessage}</span>
            </div>
            <button
              onClick={() => setActionSuccessMessage(null)}
              className="text-white/80 hover:text-white p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 1. HERO HEADER YA MSIMAMIZI MKUU */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2b0754] via-[#4a157d] to-[#6b21a8] text-white shadow-xl shadow-purple-950/20">
          <div className="pointer-events-none absolute inset-0 opacity-15">
            <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <pattern id="super_dots" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="3" cy="3" r="1.5" fill="currentColor" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#super_dots)" />
            </svg>
          </div>

          <div className="relative p-6 sm:p-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-md text-white font-extrabold text-xl shadow-inner border border-white/20">
                  {userInitials}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                      Msimamizi Mkuu wa Mfumo
                    </h1>
                    <span className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 border border-amber-300/30">
                      <ShieldCheck className="h-3 w-3" />
                      Super Admin
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-purple-200 mt-1">
                    Sajili makampuni, angalia orodha ya makampuni, ingia kwenye kampuni & tawi, na kurekebisha units za matumizi (+/-/=).
                  </p>
                </div>
              </div>

              {/* VITENDO VYA JUU: SAJILI KAMPUNI & ONGEZA UNITS TU */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setIsCreateCompanyOpen(true)}
                  className="flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs sm:text-sm font-extrabold text-purple-950 shadow-md hover:bg-purple-50 transition active:scale-95 cursor-pointer"
                >
                  <Plus className="h-4 w-4 text-purple-900" />
                  Sajili Kampuni Mpya
                </button>
                <button
                  onClick={() => {
                    if (companies.length > 0 && !targetCompanyId) setTargetCompanyId(companies[0].id);
                    setIsAddUnitsOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-2xl bg-purple-700/80 hover:bg-purple-600 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-md border border-purple-400/40 transition active:scale-95 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Rekebisha Units (+/-)
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-xs border border-white/10">
                <span className="text-purple-200 block text-[11px] font-semibold">Makampuni Yaliyosajiliwa:</span>
                <span className="text-lg font-black text-white">{companies.length}</span>
              </div>
              <div className="rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-xs border border-white/10">
                <span className="text-purple-200 block text-[11px] font-semibold">Jumla ya Matawi ya Mfumo:</span>
                <span className="text-lg font-black text-white">{branches.length}</span>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-xs border border-white/10">
                <span className="text-purple-200 block text-[11px] font-semibold">Jumla ya Units Zilizopo:</span>
                <span className="text-lg font-black text-amber-300 font-mono">{totalCompanyUnits} Units</span>
              </div>
            </div>
          </div>
        </div>

        {/* SEARCH BAR STRICTLY FOR ADMIN USERNAME */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Search className="h-4 w-4 text-purple-700" />
                Tafuta Kampuni kwa Username ya Admin TU:
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Andika jina la mtumiaji la mwenye kampuni (mfano: <span className="font-mono text-purple-700 font-bold">admin_kopa</span>)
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
              className="w-full pl-10 pr-10 py-3 rounded-2xl border border-purple-200 bg-purple-50/30 text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-purple-600 focus:bg-white transition"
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

        {/* 2. ORODHA YA MAKAMPUNI YALIYOSAJILIWA */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-purple-700" />
              Orodha ya Makampuni Yaliyosajiliwa ({filteredSuperAdminCompanies.length}{searchAdminUsername ? ` kati ya ${companies.length}` : ''})
            </h2>
            <span className="text-xs text-slate-500 font-medium hidden sm:inline">
              Chagua kampuni ili kuingia au kurekebisha units zake
            </span>
          </div>

          {filteredSuperAdminCompanies.length === 0 ? (
            <div className="rounded-3xl border-2 border-dashed border-purple-200 bg-white p-8 text-center space-y-2">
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredSuperAdminCompanies.map((c) => {
                const cBranches = branches.filter((b) => b.company_id === c.id);
                const totalUnits = cBranches.reduce((acc, b) => acc + (b.units_balance || 0), 0);

                return (
                  <div
                    key={c.id}
                    className="rounded-3xl bg-white p-5 border border-purple-100 shadow-sm hover:shadow-md transition flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-extrabold text-base text-slate-900 tracking-tight">
                            {c.name}
                          </h3>
                          <span className="inline-block mt-0.5 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            {c.registration_number || 'TZ-BRELA'}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-[11px] border border-emerald-200 shrink-0">
                          Inafanya Kazi
                        </span>
                      </div>

                      {/* Prominent Admin Username Badge */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400 font-semibold">Admin Username:</span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-purple-50 text-purple-900 border border-purple-200 text-xs font-mono font-black">
                          <User className="h-3 w-3 text-purple-600" />
                          @{c.admin_username || 'haijawekwa'}
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                        {c.phone && (
                          <div className="flex items-center gap-2">
                            <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{c.phone}</span>
                          </div>
                        )}
                        {c.email && (
                          <div className="flex items-center gap-2">
                            <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{c.email}</span>
                          </div>
                        )}
                        {c.address && (
                          <div className="flex items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{c.address}</span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center text-xs">
                        <div className="rounded-xl bg-slate-50 p-2 border border-slate-100">
                          <span className="text-[10px] text-slate-400 block font-semibold">Matawi</span>
                          <strong className="text-slate-800 font-bold">{cBranches.length || c.branch_count || 1}</strong>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2 border border-slate-100">
                          <span className="text-[10px] text-slate-400 block font-semibold">Watumishi</span>
                          <strong className="text-slate-800 font-bold">{c.staff_count || 1}</strong>
                        </div>
                        <div className="rounded-xl bg-purple-50 p-2 border border-purple-100">
                          <span className="text-[10px] text-purple-700 block font-semibold">Salio Units</span>
                          <strong className="text-purple-900 font-mono font-bold">{totalUnits || c.total_units || 0}</strong>
                        </div>
                      </div>
                    </div>

                    {/* Vitendo vya Kampuni: Ingia Kwenye Kampuni & Ongeza Units */}
                    <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedCompanyId(c.id);
                          // If this company has branches, set to first branch or none
                          if (cBranches.length > 0) {
                            setCurrentBranchId('');
                          }
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-purple-900 hover:bg-purple-800 text-white px-3 py-2 text-xs font-bold transition shadow-xs cursor-pointer"
                      >
                        <span>Ingia Kwenye Kampuni</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setTargetCompanyId(c.id);
                          setUnitTargetType('COMPANY');
                          setIsAddUnitsOpen(true);
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 px-3 py-2 text-xs font-bold transition cursor-pointer"
                        title="Rekebisha Units (+/-/=) kwa kampuni hii"
                      >
                        <Plus className="h-3.5 w-3.5 text-purple-700" />
                        <span>Units (+/-)</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>


        {/* MODAL: SAJILI KAMPUNI MPYA */}
        {isCreateCompanyOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="relative w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-purple-700" />
                    Sajili Kampuni Mpya
                  </h3>
                  <p className="text-xs text-slate-500">
                    Weka taarifa za kampuni, units za awali, na akaunti ya msimamizi wake
                  </p>
                </div>
                <button
                  onClick={() => setIsCreateCompanyOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreateCompany} className="space-y-4 text-xs">
                {/* 1. Taarifa za Kampuni */}
                <div className="space-y-3 bg-purple-50/50 p-4 rounded-2xl border border-purple-100">
                  <h4 className="font-extrabold text-purple-950 uppercase tracking-wider text-[11px]">
                    1. Taarifa za Kampuni
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Jina Kamili la Kampuni *
                      </label>
                      <input
                        type="text"
                        required
                        value={companyForm.name}
                        onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                        placeholder="mfano: Vision Microfinance Ltd"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Namba ya Usajili (BRELA)
                      </label>
                      <input
                        type="text"
                        value={companyForm.registration_number}
                        onChange={(e) => setCompanyForm({ ...companyForm, registration_number: e.target.value })}
                        placeholder="mfano: 148290-TZ"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Namba ya Simu ya Kampuni
                      </label>
                      <input
                        type="text"
                        value={companyForm.phone}
                        onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                        placeholder="07XXXXXXXX"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Barua Pepe (Email)
                      </label>
                      <input
                        type="email"
                        value={companyForm.email}
                        onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                        placeholder="info@kampuni.co.tz"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Mkoa wa Makao Makuu *
                      </label>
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
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                      >
                        {TANZANIA_REGION_LIST.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Wilaya ya Makao Makuu *
                      </label>
                      <select
                        required
                        value={companyForm.district}
                        onChange={(e) => setCompanyForm({ ...companyForm, district: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                      >
                        {getDistrictsByRegion(companyForm.region).map((dist) => (
                          <option key={dist} value={dist}>
                            {dist}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Anwani ya Mtaa / Jengo la Ofisi
                      </label>
                      <input
                        type="text"
                        value={companyForm.address}
                        onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                        placeholder="Mfano: Mtaa wa Samora, Jengo la Benjamin Mkapa"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Msimamizi wa Kampuni (Admin) */}
                <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <h4 className="font-extrabold text-slate-800 uppercase tracking-wider text-[11px]">
                    2. Akaunti ya Mwenye Kampuni (Company Admin)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jina Kamili la Admin *
                      </label>
                      <input
                        type="text"
                        required
                        value={companyForm.adminFullName}
                        onChange={(e) => setCompanyForm({ ...companyForm, adminFullName: e.target.value })}
                        placeholder="Amina Salum"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Jina la Mtumiaji (Username) *
                      </label>
                      <input
                        type="text"
                        required
                        value={companyForm.adminUsername}
                        onChange={(e) => setCompanyForm({ ...companyForm, adminUsername: e.target.value })}
                        placeholder="admin_vision"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Barua Pepe ya Google ya Admin *
                      </label>
                      <input
                        type="email"
                        required
                        value={companyForm.adminEmail}
                        onChange={(e) => setCompanyForm({ ...companyForm, adminEmail: e.target.value })}
                        placeholder="mmiliki@gmail.com"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Namba ya Simu ya Admin
                      </label>
                      <input
                        type="text"
                        value={companyForm.adminPhone}
                        onChange={(e) => setCompanyForm({ ...companyForm, adminPhone: e.target.value })}
                        placeholder="07XXXXXXXX"
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Units za Awali za Kampuni */}
                <div className="space-y-2 bg-purple-50/60 p-4 rounded-2xl border border-purple-100">
                  <div className="flex items-center gap-2 text-purple-950 font-extrabold text-[11px] uppercase tracking-wider">
                    <ShieldCheck className="h-4 w-4 text-purple-700" />
                    <span>3. Units za Mfumo & Uundaji wa Matawi</span>
                  </div>
                  <p className="text-xs text-purple-900 leading-relaxed">
                    Kampuni hii itapewa <strong>Units 30 za mwanzo</strong> moja kwa moja.
                  </p>
                  <p className="text-[11px] text-slate-600 bg-white/80 p-2.5 rounded-xl border border-purple-100/60">
                    💡 <em>Kumbuka: Mmiliki wa mfumo haundi matawi. Tawi linaundwa na mwenye kampuni (Company Admin) mara tu atakapoingia kwenye akaunti yake.</em>
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsCreateCompanyOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCompany}
                    className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50"
                  >
                    {submittingCompany ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    <span>Sajili Kampuni Mpya</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: KUREKEBISHA UNITS (ADD, DEDUCT, SET) */}
        {isAddUnitsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
            <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 my-6 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                      Kurekebisha Units za Mfumo
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ongeza (+), Punguza (-), au Weka Salio (=) kwa Tawi au Kampuni
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsAddUnitsOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleAddUnits} className="space-y-4 text-xs">
                {/* 1. Lengo: Tawi Maalum au Kampuni Nzima */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Lengo la Units:</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUnitTargetType('BRANCH');
                        if (targetCompanyBranches.length > 0 && !targetBranchId) {
                          setTargetBranchId(targetCompanyBranches[0].id);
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
                  <label className="block font-bold text-slate-700 mb-1">
                    Chagua Kampuni *
                  </label>
                  <select
                    required
                    value={targetCompanyId || (selectedUnitTargetCompany?.id || '')}
                    onChange={(e) => {
                      const cId = e.target.value;
                      setTargetCompanyId(cId);
                      const cBranches = branches.filter(b => b.company_id === cId);
                      if (cBranches.length > 0) setTargetBranchId(cBranches[0].id);
                      else setTargetBranchId('');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.admin_username ? `(@${c.admin_username})` : ''} • Salio: {c.units_balance ?? c.total_units ?? 0} Units
                      </option>
                    ))}
                  </select>
                </div>

                {/* Chagua Tawi (Kama Lengo ni Tawi) */}
                {unitTargetType === 'BRANCH' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Chagua Tawi la Kampuni Hii *
                    </label>
                    {targetCompanyBranches.length === 0 ? (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 font-semibold text-xs">
                        Kampuni hii haina matawi yaliyoundwa bado. Badili lengo kuwa &quot;Kampuni Nzima&quot; au mwenye kampuni aunde tawi kwanza.
                      </div>
                    ) : (
                      <select
                        required
                        value={targetBranchId || targetCompanyBranches[0]?.id || ''}
                        onChange={(e) => setTargetBranchId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                      >
                        {targetCompanyBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.region}, {b.district}) • Salio: {b.units_balance ?? 0} Units {!b.is_active || (b.units_balance ?? 0) <= 0 ? '[LIMEFUNGWA]' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {/* 2. Njia ya Marekebisho (ADD, DEDUCT, SET) */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    Kitendo cha Units:
                  </label>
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
                    <label className="block text-slate-500 mb-1">
                      Vifurushi vya Haraka:
                    </label>
                    <div className="flex gap-2">
                      {['30', '60', '90', '180'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setUnitsToAdd(val)}
                          className={`flex-1 rounded-xl py-1.5 text-xs font-bold border transition ${
                            unitsToAdd === val
                              ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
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
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                  {unitAdjustmentMode === 'DEDUCT' && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Mfano: Kama tawi lina units 30 na unataka libaki na 10, punguza units 20.
                    </p>
                  )}
                </div>

                {/* Calculation Preview */}
                <div className="rounded-2xl bg-purple-50/80 p-3.5 border border-purple-100 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <div>
                      <span className="text-slate-500 block text-[11px]">Salio la Sasa:</span>
                      <span className="font-mono text-slate-800 text-sm">{currentTargetBalance} Units</span>
                    </div>
                    <div className="text-purple-600 font-extrabold text-base">
                      {unitAdjustmentMode === 'ADD' ? '+' : unitAdjustmentMode === 'DEDUCT' ? '-' : '='}
                    </div>
                    <div>
                      <span className="text-purple-700 block text-[11px]">Mabadiliko:</span>
                      <span className="font-mono text-purple-900 text-sm">{countUnits} Units</span>
                    </div>
                    <div className="text-slate-400 font-bold">→</div>
                    <div className="text-right">
                      <span className="text-slate-700 block text-[11px]">Salio Jipya Litakalobaki:</span>
                      <span className={`font-mono font-black text-base ${newProjectedBalance > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {newProjectedBalance} Units
                      </span>
                    </div>
                  </div>

                  {newProjectedBalance <= 0 ? (
                    <div className="rounded-xl bg-red-100 border border-red-200 p-2.5 text-red-900 text-[11px] font-bold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                      <span>Onyo: Salio likiwa 0 Units, tawi/kampuni litafungwa moja kwa moja (Locked) hadi units ziongezwe tena!</span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-800 font-semibold">
                      ✓ Baada ya mabadiliko haya, tawi/kampuni litafanya kazi kwa siku {newProjectedBalance} kabla ya kufungwa.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Maelezo / Sababu ya Marekebisho (Hiari)
                  </label>
                  <input
                    type="text"
                    value={unitNotes}
                    onChange={(e) => setUnitNotes(e.target.value)}
                    placeholder="mfano: Malipo ya miezi mitatu / Marekebisho ya mkataba"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAddUnitsOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingUnits || (unitTargetType === 'BRANCH' && targetCompanyBranches.length === 0)}
                    className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {submittingUnits ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>Thibitisha na Sasisha Units</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // CASE 2: SUPER ADMIN HAS ENTERED A COMPANY (Kuingia kwenye makampuni kawaida)
  // Super Admin sees that company and its branches, can enter branch or add units
  // When Super Admin has selected a company, but hasn't picked a branch yet:
  // =========================================================================
  if (isSuperAdmin && selectedCompanyId && !currentBranchId) {
    return (
      <div className="space-y-6 pb-12 animate-in fade-in duration-200">
        {/* Navigation Breadcrumb & Back Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
            <button
              onClick={() => {
                setSelectedCompanyId(null);
                setCurrentBranchId('');
              }}
              className="flex items-center gap-1 text-purple-700 hover:text-purple-900 font-bold transition"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Orodha ya Makampuni Yote</span>
            </button>
            <span className="text-slate-300">/</span>
            <span className="text-slate-900 font-extrabold">{selectedCompany?.name || 'Kampuni'}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (selectedCompanyId) setTargetCompanyId(selectedCompanyId);
                setIsAddUnitsOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 px-3.5 py-2 text-xs font-bold text-white transition shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ongeza Units</span>
            </button>
          </div>
        </div>

        {/* Company Overview Card */}
        <div className="rounded-3xl bg-gradient-to-r from-purple-900 to-purple-800 text-white p-6 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <span className="text-xs uppercase font-extrabold text-purple-300 tracking-wider">
                Uko Ndani ya Kampuni:
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5">
                {selectedCompany?.name}
              </h1>
              <p className="text-xs text-purple-200 mt-1">
                {selectedCompany?.registration_number && `Usajili: ${selectedCompany.registration_number} • `}
                {selectedCompany?.address || 'Tanzania'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-white/10 px-4 py-2 border border-white/15 text-center">
                <span className="text-[10px] text-purple-200 block font-semibold">Matawi</span>
                <span className="text-base font-extrabold text-white">{companyBranches.length}</span>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-2 border border-white/15 text-center">
                <span className="text-[10px] text-purple-200 block font-semibold">Jumla ya Units</span>
                <span className="text-base font-extrabold text-amber-300 font-mono">
                  {selectedCompany?.units_balance ?? selectedCompany?.total_units ?? companyBranches.reduce((a, b) => a + (b.units_balance || 0), 0)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Matawi ya Kampuni Hii */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-purple-700" />
              Matawi ya Kampuni Hii ({companyBranches.length})
            </h2>
            <span className="text-xs text-slate-500 font-medium">
              Bofya &quot;Ingia Kwenye Tawi&quot; kufanya kazi za ndani ya tawi
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {companyBranches.map((b) => (
              <div
                key={b.id}
                className="rounded-3xl bg-white p-5 border border-purple-100 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-extrabold text-base text-slate-900">{b.name}</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {b.region}, {b.district}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-xl text-xs font-black border ${
                        b.units_balance > 10
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : b.units_balance > 0
                          ? 'bg-amber-50 text-amber-700 border-amber-300'
                          : 'bg-red-50 text-red-700 border-red-300'
                      }`}
                    >
                      {b.units_balance} Units
                    </span>
                  </div>

                  {b.units_balance <= 5 && (
                    <div className="rounded-xl bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900 border border-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      <span>Units ziko chini ({b.units_balance}). Ongeza units kabla hazijaisha.</span>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Kiwango cha Chini:</span>
                      <strong className="font-mono text-slate-800">
                        TZS {Number(b.min_loan).toLocaleString()}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Kiwango cha Juu:</span>
                      <strong className="font-mono text-slate-800">
                        TZS {Number(b.max_loan).toLocaleString()}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Kodi ya VAT (%):</span>
                      <strong className="text-slate-800">{b.vat_percentage}%</strong>
                    </div>
                  </div>
                </div>

                {/* Vitendo vya Tawi: Ingia Kwenye Tawi */}
                <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                  <button
                    onClick={() => {
                      setCurrentBranchId(b.id);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-purple-900 hover:bg-purple-800 text-white px-3 py-2 text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <span>Ingia Kwenye Tawi</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* MODAL: ONGEZA UNITS KWA KAMPUNI HII */}
        {isAddUnitsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-purple-100">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Layers className="h-5 w-5 text-purple-700" />
                    Ongeza Units kwa Kampuni
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ongeza siku za matumizi (Units) kwa Kampuni ya {selectedCompany?.name}
                  </p>
                </div>
                <button
                  onClick={() => setIsAddUnitsOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleAddUnits} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Kampuni Inayoongezewa Units:
                  </label>
                  <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-2.5 text-xs font-bold text-purple-950 flex items-center justify-between">
                    <span>{selectedCompany?.name || 'Kampuni'}</span>
                    <span className="font-mono text-purple-800">{currentTargetBalance} Units</span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Idadi ya Units za Kuongeza *
                  </label>
                  <div className="flex gap-2 mb-2">
                    {['30', '60', '90', '180'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setUnitsToAdd(val)}
                        className={`flex-1 rounded-xl py-1.5 text-xs font-bold border transition ${
                          unitsToAdd === val
                            ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                        }`}
                      >
                        +{val}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min="1"
                    required
                    value={unitsToAdd}
                    onChange={(e) => setUnitsToAdd(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                {/* Calculation Preview */}
                <div className="rounded-2xl bg-purple-50 p-3.5 border border-purple-100 flex items-center justify-between text-xs font-bold">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Salio la Sasa:</span>
                    <span className="font-mono text-slate-800">{currentTargetBalance} Units</span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-purple-400" />
                  <div className="text-right">
                    <span className="text-purple-700 block text-[11px]">Salio Jipya:</span>
                    <span className="font-mono text-purple-950 font-black text-sm">{newProjectedBalance} Units</span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Maelezo / Kumbukumbu ya Malipo (Hiari)
                  </label>
                  <input
                    type="text"
                    value={unitNotes}
                    onChange={(e) => setUnitNotes(e.target.value)}
                    placeholder="mfano: Malipo ya mwezi Novemba kupitia M-Pesa"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAddUnitsOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingUnits}
                    className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50"
                  >
                    {submittingUnits ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>Ongeza Units Sasa</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // CASE 3: SUPER ADMIN INSIDE A BRANCH -> KUONGEZA UNITS TU, USIONGEZE KINGINE HAPO!
  // =========================================================================
  if (isSuperAdmin && currentBranchId) {
    return (
      <div className="space-y-6 pb-12 animate-in fade-in duration-200">
        {/* Navigation Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
            <button
              onClick={() => {
                setSelectedCompanyId(null);
                setCurrentBranchId('');
              }}
              className="flex items-center gap-1 text-purple-700 hover:text-purple-900 font-bold transition cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Orodha ya Makampuni</span>
            </button>
            <span className="text-slate-300">/</span>
            <button
              onClick={() => setCurrentBranchId('')}
              className="text-purple-700 hover:text-purple-900 font-bold transition cursor-pointer"
            >
              {selectedCompany?.name || 'Kampuni'} (Matawi)
            </button>
            <span className="text-slate-300">/</span>
            <span className="text-slate-900 font-black">Tawi: {currentBranch?.name}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentBranchId('')}
              className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-xs font-bold text-purple-900 border border-purple-200 transition cursor-pointer"
            >
              ← Rudi kwenye Matawi ya Kampuni
            </button>
            <button
              onClick={() => {
                setSelectedCompanyId(null);
                setCurrentBranchId('');
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              ← Makampuni Yote
            </button>
          </div>
        </div>

        {/* Branch Overview & Current Units Header */}
        <div className="rounded-3xl bg-gradient-to-br from-purple-950 via-purple-900 to-purple-800 text-white p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase font-extrabold text-purple-300 tracking-wider bg-white/10 px-2.5 py-0.5 rounded-lg border border-white/15">
                  Msimamizi Mkuu • Udhibiti wa Units
                </span>
                <span className="text-xs font-bold text-amber-300">
                  {selectedCompany?.name}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Tawi la {currentBranch?.name}
              </h1>
              <p className="text-xs sm:text-sm text-purple-200 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-purple-300" />
                <span>Eneo: {currentBranch?.region}, {currentBranch?.district}</span>
                <span>•</span>
                <span>Kiwango cha Mkopo: TZS {Number(currentBranch?.min_loan || 0).toLocaleString()} - {Number(currentBranch?.max_loan || 0).toLocaleString()}</span>
              </p>
            </div>

            {/* Salio la Units Counter */}
            <div className="rounded-2xl bg-white/10 backdrop-blur-md p-5 border border-white/20 text-center min-w-[200px] shadow-inner">
              <span className="text-[11px] uppercase font-bold text-purple-200 tracking-wider block">
                Salio la Sasa la Units
              </span>
              <div className="text-3xl sm:text-4xl font-black text-amber-300 font-mono mt-1">
                {currentBranch?.units_balance || 0} <span className="text-lg text-white font-sans">Units</span>
              </div>
              <span className="text-[11px] text-purple-200 block mt-1 font-semibold">
                {(currentBranch?.units_balance || 0) <= 5
                  ? '⚠️ Ziko chini sana! Ongeza Units sasa.'
                  : '✓ Tawi lina salio la kutosha kufanya kazi'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Alert Banner */}
        {actionSuccessMessage && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-bold text-emerald-800 flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{actionSuccessMessage}</span>
          </div>
        )}

        {/* ONGEZA UNITS TU (FORM KUU) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-3xl bg-white p-6 sm:p-7 border border-purple-100 shadow-sm space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Ongeza Units za Tawi Hili Tu
                  </h2>
                  <p className="text-xs text-slate-500">
                    Weka idadi ya siku za matumizi (Units) kumpa mteja wako uwezo wa kuendelea kutumia mfumo.
                  </p>
                </div>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const count = Number(unitsToAdd);
                if (count <= 0) {
                  showError('Tafadhali weka idadi sahihi ya Units.');
                  return;
                }
                setSubmittingUnits(true);
                setActionErrorMessage(null);
                try {
                  await api.addUnits({
                    branchId: currentBranchId,
                    unitsCount: count,
                    notes: unitNotes || 'Zimeongezwa na Msimamizi Mkuu'
                  });
                  showNotification(`Zimeongezwa Units ${count} kwa ufanisi kwenye tawi la "${currentBranch?.name}".`);
                  setUnitNotes('');
                  await Promise.all([refreshBranches(), refreshCompanies()]);
                  const logs = await api.getUnitHistory(currentBranchId);
                  setBranchUnitLogs(logs);
                } catch (err: any) {
                  showError(err.message || 'Hitilafu wakati wa kuongeza units.');
                } finally {
                  setSubmittingUnits(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              {/* Chagua Kitendo cha Units: Ongeza +, Punguza -, Weka Salio = */}
              <div>
                <label className="block font-bold text-slate-700 mb-2">
                  Chagua Kitendo cha Units:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUnitAdjustmentMode('ADD');
                      setUnitTargetType('BRANCH');
                      setTargetBranchId(currentBranchId);
                    }}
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
                    onClick={() => {
                      setUnitAdjustmentMode('DEDUCT');
                      setUnitTargetType('BRANCH');
                      setTargetBranchId(currentBranchId);
                    }}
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
                    onClick={() => {
                      setUnitAdjustmentMode('SET');
                      setUnitTargetType('BRANCH');
                      setTargetBranchId(currentBranchId);
                    }}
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

              {/* Vifurushi vya Haraka kama mode ni ADD */}
              {unitAdjustmentMode === 'ADD' && (
                <div>
                  <label className="block text-slate-500 mb-1">
                    Vifurushi vya Haraka:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {[
                      { val: '30', label: '+30 (Mwezi 1)' },
                      { val: '60', label: '+60 (Miezi 2)' },
                      { val: '90', label: '+90 (Miezi 3)' },
                      { val: '180', label: '+180 (Miezi 6)' },
                      { val: '365', label: '+365 (Mwaka 1)' }
                    ].map(pkg => (
                      <button
                        key={pkg.val}
                        type="button"
                        onClick={() => setUnitsToAdd(pkg.val)}
                        className={`rounded-xl py-2 px-2 text-xs font-bold border transition text-center cursor-pointer ${
                          unitsToAdd === pkg.val
                            ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50 hover:border-purple-200'
                        }`}
                      >
                        {pkg.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {unitAdjustmentMode === 'ADD'
                    ? 'Idadi ya Units za Kuongeza *'
                    : unitAdjustmentMode === 'DEDUCT'
                    ? 'Idadi ya Units za Kupunguza *'
                    : 'Weka Salio Jipya la Units Moja kwa Moja *'}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={unitsToAdd}
                  onChange={(e) => setUnitsToAdd(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                  placeholder="10"
                />
                {unitAdjustmentMode === 'DEDUCT' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Mfano: Kama tawi lina units 30 na unataka libaki na units 10, punguza units 20.
                  </p>
                )}
              </div>

              {/* Live Preview */}
              {(() => {
                const bBalance = currentBranch?.units_balance || 0;
                const countN = Number(unitsToAdd) || 0;
                let bProjected = bBalance;
                if (unitAdjustmentMode === 'ADD') bProjected = bBalance + countN;
                else if (unitAdjustmentMode === 'DEDUCT') bProjected = Math.max(0, bBalance - countN);
                else if (unitAdjustmentMode === 'SET') bProjected = Math.max(0, countN);

                return (
                  <div className="rounded-2xl bg-purple-50/80 p-4 border border-purple-100 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <div>
                        <span className="text-slate-500 block text-[11px]">Salio la Sasa:</span>
                        <span className="font-mono text-slate-800 text-sm">{bBalance} Units</span>
                      </div>
                      <div className="text-purple-600 font-extrabold text-base">
                        {unitAdjustmentMode === 'ADD' ? '+' : unitAdjustmentMode === 'DEDUCT' ? '-' : '='}
                      </div>
                      <div>
                        <span className="text-purple-700 block text-[11px]">Mabadiliko:</span>
                        <span className="font-mono text-purple-900 text-sm">{countN} Units</span>
                      </div>
                      <ChevronRight className="h-4 w-4 text-purple-400" />
                      <div className="text-right">
                        <span className="text-slate-700 block text-[11px]">Salio Jipya Baadaye:</span>
                        <span className={`font-mono font-black text-base ${bProjected > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {bProjected} Units
                        </span>
                      </div>
                    </div>

                    {bProjected <= 0 ? (
                      <div className="rounded-xl bg-red-100 border border-red-200 p-2 text-red-900 text-[11px] font-bold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                        <span>Onyo: Salio likiwa 0 Units, tawi hili litafungwa mara moja (Locked) hadi units ziongezwe tena!</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-emerald-800 font-semibold">
                        ✓ Tawi hili litafanya kazi kwa siku {bProjected} (Units {bProjected}) kabla ya kufungwa.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Maelezo / Sababu ya Marekebisho (Hiari)
                </label>
                <input
                  type="text"
                  value={unitNotes}
                  onChange={(e) => setUnitNotes(e.target.value)}
                  placeholder="mfano: Malipo ya miezi mitatu kupitia M-Pesa / Tigo Pesa"
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <button
                type="submit"
                disabled={submittingUnits}
                onClick={() => {
                  setUnitTargetType('BRANCH');
                  setTargetBranchId(currentBranchId);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-900 hover:bg-purple-800 text-white p-3 font-extrabold text-sm transition shadow-md disabled:opacity-50 cursor-pointer"
              >
                {submittingUnits ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
                <span>Thibitisha na Sasisha Units za Tawi Hili</span>
              </button>
            </form>
          </div>

          {/* Side Info Card */}
          <div className="rounded-3xl bg-slate-50 p-6 border border-slate-200 space-y-4 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-purple-700" />
              Sera ya Msimamizi Mkuu
            </h3>
            <p className="text-slate-600 leading-relaxed">
              Kama Msimamizi Mkuu, majukumu yako kwenye tawi hili ni <strong>kugawa na kusimamia Units</strong> tu.
            </p>
            <div className="space-y-2 pt-2 border-t border-slate-200 text-slate-700">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Units 1 = Siku 1 ya huduma kwa mfumo wa tawi hilo.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Units zikiisha (0), mfumo wa tawi unazuia kutoa mikopo na kupokea fedha mpaka ziongezwe.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Taarifa za ndani za mikopo na wateja zinasimamiwa na watumishi wa kampuni husika pekee.</span>
              </div>
            </div>
          </div>
        </div>

        {/* HISTORIA YA UNITS ZA TAWI HILI */}
        <div className="rounded-3xl bg-white p-6 border border-purple-100 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <History className="h-4 w-4 text-purple-700" />
              Historia ya Units Zilizoongezwa kwenye Tawi Hili
            </h2>
            <button
              onClick={async () => {
                setLoadingUnitLogs(true);
                try {
                  const logs = await api.getUnitHistory(currentBranchId);
                  setBranchUnitLogs(logs);
                } finally {
                  setLoadingUnitLogs(false);
                }
              }}
              className="text-xs text-purple-700 hover:text-purple-900 font-bold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loadingUnitLogs ? 'animate-spin' : ''}`} />
              <span>Sasisha</span>
            </button>
          </div>

          {branchUnitLogs.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              Hakuna kumbukumbu ya hivi karibuni ya kuongeza units kwa tawi hili.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-extrabold text-slate-500 uppercase">
                    <th className="py-2.5 px-3">Tarehe</th>
                    <th className="py-2.5 px-3">Kitendo</th>
                    <th className="py-2.5 px-3 text-right">Idadi ya Units</th>
                    <th className="py-2.5 px-3 text-right">Kabla</th>
                    <th className="py-2.5 px-3 text-right">Baadaye</th>
                    <th className="py-2.5 px-3">Mhusika</th>
                    <th className="py-2.5 px-3">Maelezo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {branchUnitLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-purple-50/30">
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {log.created_at ? new Date(log.created_at).toLocaleString() : log.date_applied}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {log.action_type || 'ADD'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-purple-900">
                        +{log.units_count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                        {log.balance_before}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                        {log.balance_after}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-700">
                        {log.recorded_by}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 italic">
                        {log.notes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // CASE 4: COMPANY ADMIN / STAFF DASHBOARD (Clean Mobile Layout)
  // Muundo halisi kutoka kwenye picha (magana dashboard na vitufe 6: Matawi, Watumishi, Maombi, Marekebisho, Mahesabu, BulkSMS)
  // Ukibonyeza "Matawi", inafungua orodha ya matawi yote (muundo wa picha ya matawi safu 2)
  // =========================================================================
  if (!isSuperAdmin) {
    const isCompanyOrSuper = user?.role === 'SUPER_ADMIN' || user?.role === 'COMPANY_ADMIN';
    const canCreateBranch = isCompanyOrSuper || Boolean(user?.permissions?.includes('MANAGE_BRANCHES'));

    const canSeeCustomers = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS'].includes(p)));

    const canSeeIncome = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['VIEW_INCOME', 'ADD_INCOME'].includes(p)));

    const canSeeExpenses = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['VIEW_EXPENSES', 'ADD_EXPENSES'].includes(p)));

    const canSeeLoans = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['APPROVE_LOANS'].includes(p)));

    const canSeeBakiKuu = isCompanyOrSuper ||
      Boolean(user?.permissions?.includes('VIEW_BAKIKUU'));

    const canSeeStaff = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['ADD_STAFF', 'MANAGE_PERMISSIONS'].includes(p)));

    const canSeeCorrections = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['APPROVE_CORRECTIONS', 'REQUEST_DELETE_TRANSACTION'].includes(p)));

    const canSeeMahesabu = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['VIEW_BAKIKUU', 'VIEW_REPORTS'].includes(p)));

    const canSeeBulkSMS = isCompanyOrSuper ||
      Boolean(user?.permissions?.includes('MANAGE_SETTINGS'));

    const canSeeSettings = isCompanyOrSuper ||
      Boolean(user?.permissions?.some(p => ['MANAGE_SETTINGS', 'MANAGE_BRANCHES'].includes(p)));

    const canSeeDebtorsReport = isCompanyOrSuper ||
      Boolean(user?.permissions?.includes('VIEW_REPORTS'));

    const canSeeBranchesMenu = isCompanyOrSuper ||
      Boolean(user?.permissions?.includes('MANAGE_BRANCHES')) ||
      branches.length > 1;

    // Extract regions for tabs
    const allRegions = Array.from(new Set(branches.map(b => b.region).filter(Boolean)));
    const activeRegion = selectedRegionFilter || (allRegions[0] || '');

    // Filter branches based on search and region tab
    const filteredBranches = branches.filter(b => {
      const matchesSearch = !branchSearch.trim() || 
        b.name.toLowerCase().includes(branchSearch.toLowerCase()) ||
        b.region.toLowerCase().includes(branchSearch.toLowerCase()) ||
        b.district.toLowerCase().includes(branchSearch.toLowerCase());

      const matchesRegion = !selectedRegionFilter || b.region === selectedRegionFilter;
      return matchesSearch && matchesRegion;
    });

    const formatBranchStat = (val: any) => {
      const num = Number(val || 0);
      if (num === 0) return '0.0';
      if (num >= 1000000) return (num / 1000000).toFixed(1);
      if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
      return num.toFixed(1);
    };

    const formatOneDecimal = (val: any) => {
      const num = Number(val || 0);
      return num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    };

    // =======================================================================
    // SUB-VIEW 1: HOME DASHBOARD (Muundo halisi kutoka kwenye picha)
    // =======================================================================
    if (companyAdminView === 'HOME') {
      return (
        <div className="relative min-h-[85vh] max-w-sm sm:max-w-md mx-auto rounded-3xl bg-[#5d3b8e] overflow-hidden shadow-2xl border border-purple-800/60 animate-in fade-in duration-200 flex flex-col justify-between">
          {/* Top Wavy Purple Decorative Background Layers */}
          <div className="relative w-full pt-6 pb-2 px-3 sm:px-4">
            <div className="absolute inset-0 bg-gradient-to-b from-[#4a2278] via-[#5c3391] to-[#7143a8] opacity-90" />
            <svg className="absolute inset-x-0 bottom-0 w-full h-16 opacity-40" preserveAspectRatio="none" viewBox="0 0 400 100">
              <path d="M0,30 C150,90 250,0 400,40 L400,100 L0,100 Z" fill="#7b4db8" />
              <path d="M0,50 C120,20 280,80 400,50 L400,100 L0,100 Z" fill="#905fcc" opacity="0.6" />
            </svg>

            {/* Profile Bar on Top of White Card: [👤 magana] ... [⚙] */}
            <div className="relative z-10 bg-white rounded-t-3xl pt-5 px-6 pb-3 border-b border-slate-100 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-800">
                  <User className="h-4 w-4 text-slate-800" />
                </div>
                <span className="text-lg font-black text-slate-900 tracking-tight lowercase">
                  {user?.username || user?.full_name?.split(' ')[0] || 'magana'}
                </span>
              </div>

              <button
                onClick={() => onNavigate('settings')}
                className="text-slate-700 hover:text-purple-700 transition p-1.5 rounded-full hover:bg-slate-100 cursor-pointer active:scale-95"
                title="Mipangilio ya Mfumo"
              >
                <Settings className="h-5 w-5 text-slate-700 hover:rotate-45 transition-transform" />
              </button>
            </div>

            {/* Grid Icons (Filtered strictly by User Permissions) */}
            <div className="relative z-10 bg-white rounded-b-3xl px-4 py-8 shadow-sm">
              <div className="grid grid-cols-3 gap-y-7 gap-x-3 text-center">
                {/* 1. Matawi */}
                {canSeeBranchesMenu && (
                  <button
                    onClick={() => setCompanyAdminView('BRANCHES')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="relative">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ede8f5] group-hover:bg-[#e0d6ee] transition shadow-xs">
                        <svg className="h-7 w-7 text-[#4b1e8a]" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 3L2 9V11H4V20H9V14H15V20H20V11H22V9L12 3ZM7 18H6V11H7V18ZM18 18H17V11H18V18Z" />
                        </svg>
                      </div>
                      <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#dc2626] text-[10px] font-black text-white shadow-sm ring-2 ring-white">
                        {branches.length || 1}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Matawi
                    </span>
                  </button>
                )}

                {/* 2. Watum... */}
                {canSeeStaff && (
                  <button
                    onClick={() => onNavigate('staff')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="relative">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ede8f5] group-hover:bg-[#e0d6ee] transition shadow-xs">
                        <Users className="h-7 w-7 text-[#4b1e8a]" />
                      </div>
                      <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#dc2626] text-[10px] font-black text-white shadow-sm ring-2 ring-white">
                        {data?.watumishi || 10}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950 truncate max-w-[75px]">
                      Watum...
                    </span>
                  </button>
                )}

                {/* 3. Maombi */}
                {canSeeLoans && (
                  <button
                    onClick={() => onNavigate('loans')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ede8f5] group-hover:bg-[#e0d6ee] transition shadow-xs">
                      <Hand className="h-7 w-7 text-[#4b1e8a]" />
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Maombi
                    </span>
                  </button>
                )}

                {/* 4. Mareke... */}
                {canSeeCorrections && (
                  <button
                    onClick={() => onNavigate('corrections')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4b1e8a] group-hover:bg-[#5c28a6] transition shadow-xs">
                      <FileEdit className="h-6 w-6 text-white" />
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950 truncate max-w-[75px]">
                      Mareke...
                    </span>
                  </button>
                )}

                {/* 5. Mahes... */}
                {canSeeMahesabu && (
                  <button
                    onClick={() => onNavigate('bakikuu')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4b1e8a] group-hover:bg-[#5c28a6] transition shadow-xs text-white">
                      <div className="grid grid-cols-2 gap-1 text-[13px] font-black leading-none text-center">
                        <span>-</span>
                        <span>×</span>
                        <span>+</span>
                        <span>=</span>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950 truncate max-w-[75px]">
                      Mahes...
                    </span>
                  </button>
                )}

                {/* 6. BulkSMS */}
                {canSeeBulkSMS && (
                  <button
                    onClick={() => onNavigate('messages')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4b1e8a] group-hover:bg-[#5c28a6] transition shadow-xs text-white">
                      <div className="flex items-center gap-1">
                        <User className="h-4 w-4 text-white" />
                        <Mail className="h-4 w-4 text-white" />
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      BulkSMS
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Purple Statistics Section */}
          <div className="mt-4 bg-[#7e62a4] rounded-t-3xl p-5 text-white space-y-4 shadow-lg border-t border-purple-400/20">
            {/* Row 1: Jumla ya Madeni */}
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-purple-200" />
                <span className="font-bold text-white">Jumla ya Madeni</span>
              </div>
              <span className="bg-[#ef4444] text-white px-2.5 py-0.5 rounded-md font-black font-mono text-xs sm:text-sm tracking-wide shadow-xs">
                {formatOneDecimal(data?.jumlaYaMadeni ?? 17647810.0)}
              </span>
            </div>

            {/* Row 2: Mategemeo ya Leo */}
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-purple-200" />
                <span className="font-bold text-white">Mategemeo ya Leo</span>
              </div>
              <span className="text-[#facc15] font-black font-mono text-xs sm:text-sm tracking-wide">
                {formatOneDecimal(data?.mategemeoLeo ?? 1173034.2)}
              </span>
            </div>

            {/* Row 3: Makusanyo / Marejesho ya Leo */}
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-purple-200" />
                <span className="font-bold text-white">Makusanyo ya Leo</span>
              </div>
              <span className="text-[#4ade80] font-black font-mono text-xs sm:text-sm tracking-wide">
                {formatOneDecimal(data?.marejeshoLeo ?? 448540.0)}
              </span>
            </div>
          </div>
        </div>
      );
    }

    // =======================================================================
    // SUB-VIEW: BRANCH DASHBOARD (Muundo halisi kutoka kwenye picha ya tawi)
    // "Mtumishi akiwa na tawi moja akiingia tu anaona ile dashbod ya branch kwandani"
    // =======================================================================
    const activeBranch = branches.find(b => b.id === currentBranchId) || currentBranch || branches[0];
    const isSingleBranchStaff = (user?.role === 'STAFF' || user?.role === 'BRANCH_ADMIN') && branches.length === 1;

    if ((companyAdminView === 'BRANCH_VIEW' || isSingleBranchStaff) && activeBranch) {
      const isiyorejeshwa = Math.max(0, Number(data?.mategemeoLeo || 0) - Number(data?.marejeshoLeo || 0));

      return (
        <div className="relative min-h-[85vh] max-w-sm sm:max-w-md mx-auto rounded-3xl bg-[#5d3b8e] overflow-hidden shadow-2xl border border-purple-800/60 animate-in fade-in duration-200 flex flex-col justify-between">
          {/* Top Wavy Purple Decorative Background Layers */}
          <div className="relative w-full pt-6 pb-2 px-3 sm:px-4">
            <div className="absolute inset-0 bg-gradient-to-b from-[#4a2278] via-[#5c3391] to-[#7143a8] opacity-90" />
            <svg className="absolute inset-x-0 bottom-0 w-full h-16 opacity-40" preserveAspectRatio="none" viewBox="0 0 400 100">
              <path d="M0,30 C150,90 250,0 400,40 L400,100 L0,100 Z" fill="#7b4db8" />
              <path d="M0,50 C120,20 280,80 400,50 L400,100 L0,100 Z" fill="#905fcc" opacity="0.6" />
            </svg>

            {/* Profile Bar on Top of White Card: [🏠 Branch Name] ... [⚙] */}
            <div className="relative z-10 bg-white rounded-t-3xl pt-5 px-6 pb-3 border-b border-slate-100 flex items-center justify-between shadow-xs">
              {branches.length > 1 ? (
                <button
                  onClick={() => {
                    setCurrentBranchId('');
                    setCompanyAdminView('BRANCHES');
                  }}
                  className="flex items-center gap-2.5 text-left group cursor-pointer hover:opacity-85 transition"
                  title="Toka nje ya tawi hili"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-100 text-[#4b1e8a] group-hover:bg-purple-200 transition">
                    <ArrowLeft className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-purple-600 block leading-tight">← Toka Tawi</span>
                      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md ${
                        (activeBranch.units_balance ?? 0) > 0
                          ? 'bg-purple-100 text-purple-900'
                          : 'bg-red-100 text-red-900'
                      }`}>
                        Baki Unit: {activeBranch.units_balance ?? 0}
                      </span>
                    </div>
                    <span className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate max-w-[190px] block leading-tight">
                      {activeBranch.name}
                    </span>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2.5 text-left">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-100 text-[#4b1e8a]">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-purple-600 block leading-tight">Tawi Lako</span>
                      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md ${
                        (activeBranch.units_balance ?? 0) > 0
                          ? 'bg-purple-100 text-purple-900'
                          : 'bg-red-100 text-red-900'
                      }`}>
                        Baki Unit: {activeBranch.units_balance ?? 0}
                      </span>
                    </div>
                    <span className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate max-w-[200px] block leading-tight">
                      {activeBranch.name}
                    </span>
                  </div>
                </div>
              )}

              {canSeeSettings && (
                <button
                  onClick={() => onNavigate('settings')}
                  className="text-slate-700 hover:text-purple-700 transition p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
                  title="Mpangilio wa Tawi"
                >
                  <Settings className="h-5 w-5 text-slate-700 hover:rotate-45 transition-transform" />
                </button>
              )}
            </div>

            {/* Warning banner if this branch has 0 units or is inactive */}
            {((activeBranch.units_balance ?? 0) <= 0 || !activeBranch.is_active) && (
              <div className="relative z-10 bg-red-600 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2.5 shadow-md">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-200" />
                <span className="leading-tight">
                  Tawi Hili Limefungwa (0 Units). Wasiliana na Mmiliki wa Mfumo ili kuongeza units kabla ya kutoa mikopo au kupokea marejesho.
                </span>
              </div>
            )}

            {/* Grid Icons on White Card Filtered by User Permissions */}
            <div className="relative z-10 bg-white rounded-b-3xl px-4 py-8 shadow-sm">
              <div className="grid grid-cols-3 gap-y-7 gap-x-2 text-center">
                {/* 1. Wateja */}
                {canSeeCustomers && (
                  <button
                    onClick={() => onNavigate('customers')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <Users className="h-9 w-9 text-[#4b1e8a] group-hover:scale-105 transition-transform" />
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Wateja
                    </span>
                  </button>
                )}

                {/* 2. Mapato */}
                {canSeeIncome && (
                  <button
                    onClick={() => onNavigate('income')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#4b1e8a] text-white font-extrabold text-xl group-hover:scale-105 transition-transform shadow-xs">
                      $
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Mapato
                    </span>
                  </button>
                )}

                {/* 3. Matumizi */}
                {canSeeExpenses && (
                  <button
                    onClick={() => onNavigate('expenses')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <div className="relative flex h-9 w-9 items-center justify-center text-[#4b1e8a] font-extrabold text-2xl group-hover:scale-105 transition-transform">
                      <span>$</span>
                      <div className="absolute inset-x-0 h-0.5 bg-[#4b1e8a] rotate-45 transform" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Matumizi
                    </span>
                  </button>
                )}

                {/* 4. Mikopo */}
                {canSeeLoans && (
                  <button
                    onClick={() => onNavigate('loans')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <Layers className="h-9 w-9 text-[#4b1e8a] group-hover:scale-105 transition-transform" />
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      Mikopo
                    </span>
                  </button>
                )}

                {/* 5. BakiKuu */}
                {canSeeBakiKuu && (
                  <button
                    onClick={() => onNavigate('bakikuu')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <Wallet className="h-9 w-9 text-[#4b1e8a] group-hover:scale-105 transition-transform" />
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950">
                      BakiKuu
                    </span>
                  </button>
                )}

                {/* 6. Watumi... */}
                {canSeeStaff && (
                  <button
                    onClick={() => onNavigate('staff')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <Users className="h-9 w-9 text-[#4b1e8a] group-hover:scale-105 transition-transform" />
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950 truncate max-w-[75px]">
                      Watumi...
                    </span>
                  </button>
                )}

                {/* 7. Mpangi... */}
                {canSeeSettings && (
                  <button
                    onClick={() => onNavigate('settings')}
                    className="group flex flex-col items-center justify-center space-y-2 cursor-pointer transition active:scale-95"
                  >
                    <Settings className="h-9 w-9 text-[#4b1e8a] group-hover:scale-105 transition-transform" />
                    <span className="text-xs sm:text-sm font-bold text-[#4b1e8a] group-hover:text-purple-950 truncate max-w-[75px]">
                      Mpangi...
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Purple Statistics Section */}
          <div className="mt-4 bg-[#7e62a4] rounded-t-3xl p-5 text-white space-y-4 shadow-lg border-t border-purple-400/20">
            {/* Button: Ona Ripoti ya wadaiwa */}
            {canSeeDebtorsReport && (
              <button
                onClick={() => onNavigate('debtors')}
                className="w-full rounded-2xl bg-[#5c2d91] hover:bg-[#6e37ad] text-white py-3.5 px-4 font-extrabold text-sm shadow-md transition text-center cursor-pointer active:scale-98"
              >
                Ona Ripoti ya wadaiwa
              </button>
            )}

            {/* 4 Statistics Rows with subtle divider lines */}
            <div className="divide-y divide-purple-400/20 text-xs sm:text-sm">
              {/* Row 1: Jumla ya Madeni */}
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-purple-200 shrink-0" />
                  <span className="font-bold text-white">Jumla ya Madeni</span>
                </div>
                <span className="bg-[#ef4444] text-white px-2.5 py-0.5 rounded-md font-black font-mono text-xs sm:text-sm tracking-wide shadow-xs">
                  {formatOneDecimal(data?.jumlaYaMadeni ?? 0.0)}
                </span>
              </div>

              {/* Row 2: Mategemeo ya Leo */}
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-purple-200 shrink-0" />
                  <span className="font-bold text-white">Mategemeo ya Leo</span>
                </div>
                <span className="text-[#facc15] font-black font-mono text-xs sm:text-sm tracking-wide">
                  {formatOneDecimal(data?.mategemeoLeo ?? 432750.9)}
                </span>
              </div>

              {/* Row 3: Marejesho Leo */}
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-purple-200 shrink-0" />
                  <span className="font-bold text-white">Marejesho Leo</span>
                </div>
                <span className="text-[#4ade80] font-black font-mono text-xs sm:text-sm tracking-wide">
                  {formatOneDecimal(data?.marejeshoLeo ?? 35600.0)}
                </span>
              </div>

              {/* Row 4: Isiyorejeshwa Leo */}
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-purple-200 shrink-0" />
                  <span className="font-bold text-white">Isiyorejeshwa Leo</span>
                </div>
                <span className="text-[#a3e635] font-black font-mono text-xs sm:text-sm tracking-wide">
                  {formatOneDecimal(data?.isiyorejeshwaLeo ?? isiyorejeshwa)}
                </span>
              </div>
            </div>

            {/* Ondoa Tawi Button for admin */}
            {canCreateBranch && (
              <div className="pt-2 border-t border-purple-400/20">
                <button
                  onClick={() => setIsDeleteBranchOpen(true)}
                  className="w-full rounded-2xl bg-purple-900/40 hover:bg-red-900/40 text-purple-200 hover:text-red-200 py-2.5 px-4 font-bold text-xs border border-purple-700/50 transition flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Ondoa Tawi</span>
                </button>
              </div>
            )}
          </div>

          {/* Delete Branch Confirmation Modal */}
          {isDeleteBranchOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
              <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 text-slate-900 space-y-4">
                <div className="flex items-center gap-3 text-red-600">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-red-100 shrink-0">
                    <Trash2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base">Ondoa Tawi Hili?</h3>
                    <p className="text-xs text-slate-500">Kitendo hiki kitazima tawi</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Je, una uhakika unataka kuondoa au kuzima <strong>{activeBranch.name}</strong>? Hakikisha mikopo yote ya tawi hili imefungwa kabla ya kuondoa.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    onClick={() => setIsDeleteBranchOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Ghairi
                  </button>
                  <button
                    onClick={handleDeleteBranch}
                    disabled={deletingBranch}
                    className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold transition shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {deletingBranch ? 'Inaondoa...' : 'Ndio, Ondoa Tawi'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    // =======================================================================
    // SUB-VIEW 2: BRANCHES LIST VIEW ("orodha ya matawi yote")
    // =======================================================================
    return (
      <div className="relative min-h-[85vh] rounded-3xl bg-[#140b26] p-3 sm:p-5 text-white overflow-hidden shadow-2xl border border-purple-900/40 animate-in fade-in duration-200 flex flex-col space-y-4">
        {/* Hexagon Mesh Pattern Background (kama kwenye picha) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
          <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="hex_grid_pattern" width="80" height="92.38" patternUnits="userSpaceOnUse">
                <path d="M40 0 L80 23.09 L80 69.28 L40 92.38 L0 69.28 L0 23.09 Z" fill="none" stroke="#a855f7" strokeWidth="1.5" />
                <path d="M0 0 L40 23.09 L40 69.28 L0 92.38 L-40 69.28 L-40 23.09 Z" fill="none" stroke="#a855f7" strokeWidth="1.5" />
                <path d="M80 0 L120 23.09 L120 69.28 L80 92.38 L40 69.28 L40 23.09 Z" fill="none" stroke="#a855f7" strokeWidth="1.5" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#hex_grid_pattern)" />
          </svg>
        </div>

        {/* Top Back to Home Button */}
        <div className="relative z-10 flex items-center justify-between pb-1 border-b border-purple-900/60">
          <button
            onClick={() => setCompanyAdminView('HOME')}
            className="flex items-center gap-1.5 rounded-xl bg-purple-900/60 hover:bg-purple-800 text-purple-200 hover:text-white px-3 py-1.5 text-xs font-bold transition border border-purple-700/50 cursor-pointer active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>← Rudi Dashibodi</span>
          </button>
          <span className="text-xs font-bold text-purple-300">
            Orodha ya Matawi Yote ({branches.length})
          </span>
        </div>

        {/* Success / Error Toast Notifications if any action occurs */}
        {actionSuccessMessage && (
          <div className="relative z-10 rounded-2xl bg-emerald-600 text-white p-3.5 shadow-lg flex items-center justify-between gap-3 animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{actionSuccessMessage}</span>
            </div>
            <button onClick={() => setActionSuccessMessage(null)} className="text-white/80 hover:text-white p-1">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {actionErrorMessage && (
          <div className="relative z-10 rounded-2xl bg-red-600 text-white p-3.5 shadow-lg flex items-center justify-between gap-3 animate-in fade-in">
            <div className="flex items-center gap-2 text-xs font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{actionErrorMessage}</span>
            </div>
            <button onClick={() => setActionErrorMessage(null)} className="text-white/80 hover:text-white p-1">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 1. TOP SEARCH BAR: Tafuta tawi hapa.. */}
        <div className="relative z-10 w-full">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-purple-300 pointer-events-none" />
            <input
              type="text"
              value={branchSearch}
              onChange={(e) => setBranchSearch(e.target.value)}
              placeholder="Tafuta tawi hapa.."
              className="w-full rounded-full bg-[#271946]/90 border border-purple-800/60 py-3 pl-12 pr-4 text-xs sm:text-sm text-white placeholder-purple-300/70 focus:outline-hidden focus:border-purple-400 font-medium transition shadow-inner"
            />
            {branchSearch && (
              <button
                onClick={() => setBranchSearch('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-purple-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 2. COMPANY HEADER BAR: [🏠] [Company Name] [(+)] */}
        <div className="relative z-10 rounded-2xl bg-[#281a49] border border-purple-800/50 p-3 sm:p-3.5 shadow-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-900/60 text-purple-300 border border-purple-700/40">
              <Home className="h-5 w-5" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate tracking-tight">
              {user?.company_name || selectedCompany?.name || 'Maganana Microfinance Limited'}
            </h2>
          </div>

          {canCreateBranch && (
            <button
              onClick={() => setIsCreateBranchOpen(true)}
              className="text-purple-300 hover:text-white transition p-1 shrink-0 cursor-pointer active:scale-90"
              title="Unda Tawi Jipya"
            >
              <PlusCircle className="h-7 w-7" />
            </button>
          )}
        </div>

        {/* Cyan Glowing Line Divider (kama kwenye picha) */}
        <div className="relative z-10 h-[2px] w-full rounded-full bg-gradient-to-r from-teal-400 via-cyan-300 to-teal-400 opacity-80" />

        {/* 3. REGION TABS (kama kwenye picha: Tabora) */}
        {allRegions.length > 0 && (
          <div className="relative z-10 flex items-center gap-4 overflow-x-auto pb-1 text-xs font-bold no-scrollbar">
            <button
              onClick={() => setSelectedRegionFilter('')}
              className={`pb-1.5 transition whitespace-nowrap cursor-pointer ${
                !selectedRegionFilter
                  ? 'text-white border-b-2 border-teal-400 font-extrabold'
                  : 'text-purple-300/70 hover:text-purple-200'
              }`}
            >
              Yote ({branches.length})
            </button>
            {allRegions.map((r) => {
              const count = branches.filter(b => b.region === r).length;
              const isSelected = selectedRegionFilter === r || (!selectedRegionFilter && allRegions.length === 1 && activeRegion === r);
              return (
                <button
                  key={r}
                  onClick={() => setSelectedRegionFilter(r)}
                  className={`pb-1.5 transition whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'text-white border-b-2 border-teal-400 font-extrabold'
                      : 'text-purple-300/70 hover:text-purple-200'
                  }`}
                >
                  {r} {count > 1 ? `(${count})` : ''}
                </button>
              );
            })}
          </div>
        )}

        {/* 4. BRANCHES 2-COLUMN GRID (Muundo halisi kutoka kwenye picha) */}
        <div className="relative z-10 flex-1">
          {filteredBranches.length === 0 ? (
            <div className="rounded-2xl border border-purple-800/60 bg-[#241744]/70 p-8 text-center space-y-3 my-6">
              <Building2 className="mx-auto h-10 w-10 text-purple-300 opacity-60" />
              <h3 className="font-extrabold text-sm sm:text-base text-white">
                {branchSearch ? 'Hakuna tawi linalolingana na utafutaji' : 'Bado Hakuna Tawi Lililoundwa'}
              </h3>
              <p className="text-xs text-purple-200/80 max-w-sm mx-auto">
                Bofya alama ya kujumlisha (+) hapo juu kuunda tawi jipya la kampuni yako.
              </p>
              {canCreateBranch && (
                <button
                  onClick={() => setIsCreateBranchOpen(true)}
                  className="rounded-xl bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 text-xs font-bold transition shadow-md cursor-pointer"
                >
                  + Unda Tawi Sasa
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {filteredBranches.map((b) => {
                const bCard = data?.branchCards?.find((c: any) => c.id === b.id);
                const wadaiwa = bCard?.wadaiwa_count ?? bCard?.active_loans_count ?? 0;
                const gawa = formatBranchStat(bCard?.gawa_amount);
                const mapato = formatBranchStat(bCard?.mapato_amount);
                const matumizi = formatBranchStat(bCard?.matumizi_amount);
                const units = b.units_balance ?? 0;

                return (
                  <div
                    key={b.id}
                    onClick={() => {
                      setCurrentBranchId(b.id);
                      setCompanyAdminView('BRANCH_VIEW');
                    }}
                    className="group rounded-2xl overflow-hidden shadow-lg border border-purple-900/60 flex flex-col justify-between transition hover:scale-[1.01] active:scale-[0.98] cursor-pointer bg-[#1c1236]"
                  >
                    {/* Header: Light Peach / Lilac background with Branch Name (Bofya hapa juu kufungua tawi) */}
                    <div className="bg-[#eddfe8] group-hover:bg-[#f6ebf2] transition p-2.5 sm:p-3 text-left">
                      <h3 className="font-bold text-xs sm:text-sm text-slate-900 tracking-tight leading-tight line-clamp-1">
                        {b.name}
                      </h3>
                    </div>

                    {/* Body: Dark background with Wadaiwa, Gawa, Mapato, Matumizi */}
                    <div className="p-2.5 sm:p-3 space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs bg-[#1c1236]">
                      <div className="flex items-center justify-between">
                        <span className="text-white font-medium">Wadaiwa</span>
                        <span className="font-extrabold text-[#f87171] sm:text-sm">
                          {wadaiwa}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-white font-medium">Gawa</span>
                        <span className="font-bold text-white font-mono">
                          {gawa}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-white font-medium">Mapato</span>
                        <span className="font-bold text-white font-mono">
                          {mapato}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-white font-medium">Matumizi</span>
                        <span className="font-bold text-white font-mono">
                          {matumizi}
                        </span>
                      </div>
                    </div>

                    {/* Footer: Purple Strip with "Baki Unit" and number or Red if locked */}
                    <div className={`${units <= 0 ? 'bg-[#991b1b]' : 'bg-[#4c1d95]'} px-2.5 sm:px-3 py-1.5 flex items-center justify-between text-[11px] sm:text-xs`}>
                      <span className={units <= 0 ? 'text-red-200 font-bold' : 'text-purple-200 font-semibold'}>
                        {units <= 0 ? 'Limefungwa' : 'Baki Unit'}
                      </span>
                      <span className="text-white font-mono font-bold text-xs sm:text-sm">
                        {units <= 0 ? '0 Units' : `${units} Units`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MODAL: UNDA TAWI JIPYA LA KAMPUNI */}
        {isCreateBranchOpen && canCreateBranch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-purple-700" />
                    Unda Tawi Jipya la Kampuni
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tawi linaundwa na mwenye kampuni chini ya Units za kampuni yako
                  </p>
                </div>
                <button
                  onClick={() => setIsCreateBranchOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreateBranch} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jina la Tawi *</label>
                  <input
                    type="text"
                    required
                    value={branchForm.name}
                    onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                    placeholder="Mfano: Tawi Kuu au Tawi la Kariakoo"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Mkoa *</label>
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
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
                    >
                      {TANZANIA_REGION_LIST.map((reg) => (
                        <option key={reg} value={reg}>
                          {reg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Wilaya *</label>
                    <select
                      required
                      value={branchForm.district}
                      onChange={(e) => setBranchForm({ ...branchForm, district: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden cursor-pointer"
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
                    <label className="block font-bold text-slate-700 mb-1">Kiwango cha Chini cha Mkopo (TZS)</label>
                    <input
                      type="number"
                      min="1000"
                      required
                      value={branchForm.min_loan}
                      onChange={(e) => setBranchForm({ ...branchForm, min_loan: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Kiwango cha Juu cha Mkopo (TZS)</label>
                    <input
                      type="number"
                      min="1000"
                      required
                      value={branchForm.max_loan}
                      onChange={(e) => setBranchForm({ ...branchForm, max_loan: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kodi ya VAT (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={branchForm.vat_percentage}
                    onChange={(e) => setBranchForm({ ...branchForm, vat_percentage: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono focus:border-purple-600 focus:outline-hidden"
                  />
                </div>

                <div className="rounded-2xl bg-purple-50/70 p-3.5 border border-purple-100 space-y-2">
                  <span className="text-xs font-bold text-purple-950 block">Masharti ya Mikopo kwenye Tawi:</span>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchForm.collateral_required}
                      onChange={(e) => setBranchForm({ ...branchForm, collateral_required: e.target.checked })}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span>Dhamana ya Lazima kabla ya kuidhinisha mkopo</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchForm.guarantor_required}
                      onChange={(e) => setBranchForm({ ...branchForm, guarantor_required: e.target.checked })}
                      className="h-4 w-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span>Mdhamini wa Lazima kabla ya kuidhinisha mkopo</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsCreateBranchOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Ghairi
                  </button>
                  <button
                    type="submit"
                    disabled={submittingBranch}
                    className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {submittingBranch ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    <span>Hifadhi & Fungua Tawi Hili</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // CASE 5: COMPANY ADMIN / STAFF INSIDE AN OPEN BRANCH
  // Requirement: "Kila kitu kiwe kwenye dash bod moja Kila kitu kiingie pahali pake"
  // =========================================================================
  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-200">
      {/* Branch Context Breadcrumb Banner */}
      <div className="bg-purple-950 text-white p-3.5 sm:p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md border border-purple-800">
        <div className="flex items-center gap-2 text-xs sm:text-sm">
          <span className="text-purple-300 font-semibold">{user?.company_name || 'Kampuni'}</span>
          <span className="text-purple-400">/</span>
          <span className="font-extrabold text-amber-300 bg-purple-900 px-2.5 py-0.5 rounded-lg border border-purple-700">
            Tawi Lililofunguliwa: {currentBranch?.name} ({currentBranch?.units_balance || 0} Units)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setCompanyAdminView('BRANCHES')}
            className="px-3 py-1.5 rounded-xl bg-purple-900 hover:bg-purple-800 text-xs font-bold text-purple-200 hover:text-white transition border border-purple-700 cursor-pointer active:scale-95"
          >
            ← Rudi kwenye Matawi
          </button>
          <button
            onClick={() => setCompanyAdminView('HOME')}
            className="px-3 py-1.5 rounded-xl bg-purple-900/60 hover:bg-purple-800 text-xs font-bold text-purple-300 hover:text-white transition border border-purple-800 cursor-pointer active:scale-95"
          >
            Dashibodi Kuu
          </button>
        </div>
      </div>

      {/* 1. HERO HEADER WITH PURPLE WAVE GRADIENT */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2b0754] via-[#4a157d] to-[#6b21a8] text-white shadow-xl shadow-purple-950/20">
        <div className="pointer-events-none absolute inset-0 opacity-15">
          <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="dash_dots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="3" cy="3" r="1.5" fill="currentColor" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#dash_dots)" />
          </svg>
        </div>

        <div className="relative p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-md text-white font-extrabold text-lg sm:text-xl shadow-inner border border-white/20">
                {userInitials}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight">
                    Habari, {user?.full_name?.split(' ')[0] || 'Msimamizi'}
                  </h1>
                  <span className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 border border-amber-300/30">
                    <ShieldCheck className="h-3 w-3" />
                    {user?.role === 'SUPER_ADMIN' ? 'Msimamizi Mkuu' : 'Msimamizi wa Kampuni'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-purple-200 mt-0.5 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-purple-300" />
                  <span>
                    {isSuperAdmin
                      ? `${selectedCompany?.name || 'Kampuni'} • ${currentBranch?.name || 'Tawi'}`
                      : `${user?.company_name || 'Microfinance Ltd'} • ${currentBranch?.name || 'Tawi la Kariakoo'}`}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="rounded-2xl bg-white/10 px-3.5 py-2 backdrop-blur-xs border border-white/10 text-right">
                <span className="text-[10px] text-purple-200 block font-semibold uppercase tracking-wider">
                  Baki ya Units za Tawi Hili:
                </span>
                <span className="text-sm sm:text-base font-black text-amber-300 font-mono">
                  {currentBranch ? `${currentBranch.units_balance ?? 0} Units` : isSuperAdmin ? `${totalCompanyUnits} Units` : '0 Units'}
                </span>
              </div>
              <button
                onClick={() => fetchDashboardData(true)}
                disabled={refreshing}
                title="Sasisha taarifa"
                className="rounded-2xl bg-white/10 p-2.5 hover:bg-white/20 text-white backdrop-blur-xs border border-white/15 transition active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* DUAL PILL FINANCIAL HIGHLIGHTS */}
          <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center justify-between rounded-2xl bg-emerald-500/15 border border-emerald-400/30 px-4 py-3 backdrop-blur-xs">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-emerald-200 block leading-tight">
                    Baki Kuu (Salio la Fedha):
                  </span>
                  <span className="text-lg sm:text-xl font-extrabold text-white font-mono">
                    TZS {formatMoney(bakiKuu)}
                  </span>
                </div>
              </div>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-emerald-400/20 text-[10px] font-extrabold text-emerald-300">
                Pesa Taslimu
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-amber-500/15 border border-amber-400/30 px-4 py-3 backdrop-blur-xs">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold text-amber-200 block leading-tight">
                    Jumla ya Madeni ya Wateja:
                  </span>
                  <span className="text-lg sm:text-xl font-extrabold text-white font-mono">
                    TZS {formatMoney(jumlaYaMadeni)}
                  </span>
                </div>
              </div>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-400/20 text-[10px] font-extrabold text-amber-300">
                Mikopo Hai
              </span>
            </div>
          </div>
        </div>

        {/* Curved Wave Bottom SVG */}
        <div className="w-full overflow-hidden leading-none text-slate-50">
          <svg
            className="w-full h-5 sm:h-7 block"
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
          >
            <path
              d="M0,0 C150,90 350,-40 500,40 C650,120 900,10 1200,30 L1200,120 L0,120 Z"
              fill="currentColor"
            />
          </svg>
        </div>
      </div>

      {/* 2. DATE FILTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-purple-100 shadow-xs">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-purple-700" />
          <span className="text-xs font-bold text-slate-700">Tarehe ya Ripoti:</span>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-purple-600 focus:outline-hidden"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSelectedDate(new Date().toISOString().split('T')[0])}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              selectedDate === new Date().toISOString().split('T')[0]
                ? 'bg-purple-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Leo
          </button>
          <button
            onClick={() => {
              const d = new Date();
              d.setDate(d.getDate() - 1);
              setSelectedDate(d.toISOString().split('T')[0]);
            }}
            className="rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition"
          >
            Jana
          </button>
        </div>
      </div>

      {/* 3. DAILY TARGET & COLLECTIONS SECTION */}
      <div className="rounded-3xl bg-white p-5 sm:p-6 border border-purple-100 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              Mwenendo wa Makusanyo ya Tarehe {selectedDate}
            </h2>
            <p className="text-xs text-slate-500">
              Kulinganisha kiwango cha mategemeo, kiasi kilichokusanywa na kiasi ambacho bado hakijarejeshwa
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className="text-xs font-bold text-slate-600">Utekelezaji:</span>
            <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-extrabold text-purple-900">
              {collectionPercentage}%
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-purple-700 to-emerald-500 transition-all duration-500"
            style={{ width: `${collectionPercentage}%` }}
          />
        </div>

        {/* 3 Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
          <div className="rounded-2xl bg-purple-50/70 p-4 border border-purple-100">
            <span className="text-xs font-bold text-purple-800 block">
              1. Mategemeo ya Leo:
            </span>
            <p className="text-lg sm:text-xl font-extrabold text-purple-950 font-mono mt-1">
              TZS {formatMoney(mategemeoLeo)}
            </p>
            <span className="text-[11px] text-purple-600 block mt-0.5">
              Jumla ya marejesho yanayopaswa kulipwa
            </span>
          </div>

          <div className="rounded-2xl bg-emerald-50/70 p-4 border border-emerald-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-800">
                2. Marejesho Yaliyopokelewa:
              </span>
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-emerald-950 font-mono mt-1">
              TZS {formatMoney(marejeshoLeo)}
            </p>
            <span className="text-[11px] text-emerald-700 block mt-0.5">
              Fedha iliyoingia kwenye hazina leo
            </span>
          </div>

          <div className="rounded-2xl bg-rose-50/70 p-4 border border-rose-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-800">
                3. Isiyorejeshwa Leo:
              </span>
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-rose-950 font-mono mt-1">
              TZS {formatMoney(isiyorejeshwaLeo)}
            </p>
            <span className="text-[11px] text-rose-700 block mt-0.5">
              Kiasi kilichobaki kukusanywa
            </span>
          </div>
        </div>
      </div>

      {/* 4. OPERATIONAL SUMMARY KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-4 border border-purple-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Wateja Waliosajiliwa</span>
            <div className="h-8 w-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
            {data?.watejaJumla || 0}
          </p>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            Jumla ya wateja wa kampuni
          </span>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-purple-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Mikopo Hai (Active)</span>
            <div className="h-8 w-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <CreditCard className="h-4 w-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
            {data?.mikopoHaiCount || 0}
          </p>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            Wateja wanaodaiwa mikopo
          </span>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-purple-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Mapato Mengine ya Leo</span>
            <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg font-black text-emerald-700 font-mono mt-2 truncate">
            TZS {formatMoney(data?.mapatoMengineLeo || 0)}
          </p>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            Ada za fomu, usajili na faini
          </span>
        </div>

        <div className="rounded-2xl bg-white p-4 border border-purple-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Matumizi ya Leo</span>
            <div className="h-8 w-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <p className="text-base sm:text-lg font-black text-rose-700 font-mono mt-2 truncate">
            TZS {formatMoney(data?.matumiziLeo || 0)}
          </p>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            Gharama za uendeshaji
          </span>
        </div>
      </div>

      {/* 5. OVERDUE DEBTORS ALERT */}
      {Number(data?.overdueCount || 0) > 0 && (
        <div className="rounded-3xl bg-amber-50 border border-amber-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-amber-950 text-sm sm:text-base">
                Kikumbusho: Kuna Mikopo Iliyopitiliza Muda (Wadaiwa Sugu)
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Kuna mikopo <strong>{data?.overdueCount}</strong> yenye thamani ya{' '}
                <strong>TZS {formatMoney(data?.overdueAmount)}</strong> ambayo imepita tarehe ya marejesho.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('debtors')}
            className="flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-extrabold text-white transition self-start sm:self-auto shrink-0 shadow-xs cursor-pointer"
          >
            <span>Tazama Ripoti ya Wadaiwa</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 6. HALI YA MATAWI YA KAMPUNI */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="h-5 w-5 text-purple-700" />
            Matawi ya Kampuni ({branches.length})
          </h2>
          <span className="text-xs text-slate-500 font-medium">
            Bofya tawi kubadili muktadha na kufanya kazi za tawi hilo
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {branches.map((b) => {
            const isSelected = currentBranchId === b.id;
            return (
              <div
                key={b.id}
                className={`rounded-2xl bg-white p-5 border transition shadow-xs flex flex-col justify-between ${
                  isSelected
                    ? 'border-purple-600 ring-2 ring-purple-600/15'
                    : 'border-purple-100 hover:border-purple-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-extrabold text-base text-slate-900">{b.name}</h3>
                      <p className="text-xs text-slate-500 font-medium">
                        {b.region}, {b.district}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-xs font-extrabold border ${
                        b.units_balance > 10
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : b.units_balance > 0
                          ? 'bg-amber-50 text-amber-700 border-amber-300'
                          : 'bg-red-50 text-red-700 border-red-300'
                      }`}
                    >
                      {b.units_balance} Units
                    </span>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Kiwango cha Chini:</span>
                      <strong className="font-mono text-slate-800">
                        TZS {Number(b.min_loan).toLocaleString()}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Kiwango cha Juu:</span>
                      <strong className="font-mono text-slate-800">
                        TZS {Number(b.max_loan).toLocaleString()}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400 font-medium">
                    {isSelected ? 'Tawi Lililochaguliwa' : 'Muktadha wa Tawi'}
                  </span>
                  <button
                    onClick={() => {
                      setCurrentBranchId(b.id);
                    }}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      isSelected
                        ? 'bg-purple-100 text-purple-900 border border-purple-200'
                        : 'bg-purple-900 hover:bg-purple-800 text-white shadow-xs'
                    }`}
                  >
                    <span>{isSelected ? 'Uko Ndani' : 'Fungua Tawi'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 7. SEHEMU YA KAZI YA TAWI (BRANCH WORKSTATIONS) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-700" />
              Sehemu ya Kazi ya Tawi ({currentBranch?.name || 'Tawi'})
            </h2>
            <p className="text-xs text-slate-500">
              Njia ya kazi: Login &gt; Kampuni &gt; Tawi &gt; Dashboard ya Tawi &gt; Sehemu ya Kazi
            </p>
          </div>
          <span className="text-xs font-bold text-purple-900 bg-purple-100 px-3 py-1 rounded-full self-start sm:self-auto">
            Muktadha wa Sasa: {currentBranch?.name}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Workstation 1: Wateja */}
          <div className="rounded-3xl bg-white p-5 border border-purple-100 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-2xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                  <Users className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-100">
                  {data?.watejaJumla || 0} Wateja
                </span>
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">1. Kituo cha Wateja</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sajili mteja mpya, weka dhamana, wadhamini na dhibiti wasifu wao.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setIsRegisterCustomerOpen(true)}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-purple-900 hover:bg-purple-800 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-sm transition active:scale-98 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Sajili Mteja Mpya kwenye {currentBranch?.name || 'Tawi'}</span>
              </button>
              <button
                onClick={() => onNavigate('customers')}
                className="w-full flex items-center justify-center gap-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 px-3 py-2 text-xs font-bold transition cursor-pointer"
              >
                <span>Orodha ya Wateja wa Tawi</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Workstation 2: Mikopo */}
          <div className="rounded-3xl bg-white p-5 border border-purple-100 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-2xl bg-blue-100 text-blue-800 flex items-center justify-center font-bold">
                  <CreditCard className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-100">
                  {data?.mikopoHaiCount || 0} Hai
                </span>
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">2. Kituo cha Mikopo</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Idhinisha mikopo mipya, piga hesabu za marejesho na rekodi bidhaa.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => onNavigate('loans')}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-sm transition active:scale-98 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Toa Mkopo Mpya</span>
              </button>
              <button
                onClick={() => onNavigate('loans')}
                className="w-full flex items-center justify-center gap-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 px-3 py-2 text-xs font-bold transition cursor-pointer"
              >
                <span>Simamia Mikopo ya Tawi</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Workstation 3: Malipo & Marejesho */}
          <div className="rounded-3xl bg-white p-5 border border-purple-100 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <ArrowDownLeft className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100">
                  Leo: TZS {formatMoney(marejeshoLeo)}
                </span>
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">3. Malipo & Marejesho</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pokea marejesho ya mikopo, faini za ucheleweshaji na toa risiti za kidijitali.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => onNavigate('repayments')}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-sm transition active:scale-98 cursor-pointer"
              >
                <ArrowDownLeft className="h-4 w-4" />
                <span>Pokea Malipo / Rejesho</span>
              </button>
              <button
                onClick={() => onNavigate('transactions')}
                className="w-full flex items-center justify-center gap-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 px-3 py-2 text-xs font-bold transition cursor-pointer"
              >
                <span>Miamala ya Fedha</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Workstation 4: Matumizi & Mapato */}
          <div className="rounded-3xl bg-white p-5 border border-purple-100 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-2xl bg-rose-100 text-rose-800 flex items-center justify-center font-bold">
                  <TrendingDown className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-100">
                  Baki: TZS {formatMoney(bakiKuu)}
                </span>
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">4. Matumizi & Mapato</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rekodi gharama za uendeshaji, ada za fomu na usajili, na fuatilia salio kuu.
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => onNavigate('expenses')}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-rose-800 hover:bg-rose-700 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-sm transition active:scale-98 cursor-pointer"
              >
                <TrendingDown className="h-4 w-4" />
                <span>Rekodi Matumizi</span>
              </button>
              <button
                onClick={() => onNavigate('income')}
                className="w-full flex items-center justify-center gap-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200 px-3 py-2 text-xs font-bold transition cursor-pointer"
              >
                <span>Rekodi Mapato Mengine</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Njia za Mkato za Ziada za Tawi */}
        <div className="rounded-2xl bg-white p-4 border border-purple-100 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-extrabold text-slate-700">Ripoti & Zana za Ziada za Tawi Hili:</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onNavigate('debtors')}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold transition cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-amber-700" />
                <span>Wadaiwa Sugu ({data?.overdueCount || 0})</span>
              </button>
              <button
                onClick={() => onNavigate('bakikuu')}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold transition cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5 text-purple-700" />
                <span>BakiKuu & Hazina</span>
              </button>
              <button
                onClick={() => onNavigate('staff')}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition cursor-pointer"
              >
                <UserCheck className="h-3.5 w-3.5 text-slate-600" />
                <span>Watumishi wa Tawi</span>
              </button>
              <button
                onClick={() => onNavigate('messages')}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-slate-600" />
                <span>Tuma SMS kwa Wateja</span>
              </button>
              <button
                onClick={() => onNavigate('audit_logs')}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold transition cursor-pointer"
              >
                <History className="h-3.5 w-3.5 text-slate-600" />
                <span>Kumbukumbu</span>
              </button>
            </div>
          </div>
        </div>


      </div>

      {/* MODAL: ONGEZA UNITS KWA KAMPUNI (SUPER ADMIN ONLY) */}
      {isAddUnitsOpen && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-purple-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Layers className="h-5 w-5 text-purple-700" />
                  Ongeza Units kwa Kampuni
                </h3>
                <p className="text-xs text-slate-500">
                  Mmiliki wa mfumo ana units na kampuni (gawia siku za matumizi kwa kampuni)
                </p>
              </div>
              <button
                onClick={() => setIsAddUnitsOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddUnits} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Chagua Kampuni Inayoongezewa Units *
                </label>
                <select
                  required
                  value={targetCompanyId}
                  onChange={(e) => setTargetCompanyId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} • Salio: {c.units_balance ?? c.total_units ?? 0} Units
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Idadi ya Units za Kuongeza *
                </label>
                <div className="flex gap-2 mb-2">
                  {['30', '60', '90', '180'].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setUnitsToAdd(val)}
                      className={`flex-1 rounded-xl py-1.5 text-xs font-bold border transition ${
                        unitsToAdd === val
                          ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-purple-50'
                      }`}
                    >
                      +{val}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="1"
                  required
                  value={unitsToAdd}
                  onChange={(e) => setUnitsToAdd(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              {/* Calculation Preview */}
              <div className="rounded-2xl bg-purple-50 p-3.5 border border-purple-100 flex items-center justify-between text-xs font-bold">
                <div>
                  <span className="text-slate-500 block text-[11px]">Salio la Sasa:</span>
                  <span className="font-mono text-slate-800">{currentTargetBalance} Units</span>
                </div>
                <ChevronRight className="h-4 w-4 text-purple-400" />
                <div className="text-right">
                  <span className="text-purple-700 block text-[11px]">Salio Jipya:</span>
                  <span className="font-mono text-purple-950 font-black text-sm">{newProjectedBalance} Units</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Maelezo / Kumbukumbu ya Malipo (Hiari)
                </label>
                <input
                  type="text"
                  value={unitNotes}
                  onChange={(e) => setUnitNotes(e.target.value)}
                  placeholder="mfano: Malipo ya mwezi Novemba kupitia M-Pesa"
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddUnitsOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingUnits}
                  className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50"
                >
                  {submittingUnits ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>Ongeza Units Sasa</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SAJILI MTEJA MPYA KWENYE TAWI HILI */}
      {isRegisterCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="relative w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl border border-purple-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Users className="h-5 w-5 text-purple-700" />
                  Sajili Mteja Mpya — {currentBranch?.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Mteja anasajiliwa ndani ya tawi la {currentBranch?.name} pekee ili kuepusha kuchanganya matawi
                </p>
              </div>
              <button
                onClick={() => setIsRegisterCustomerOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterCustomer} className="space-y-4 text-xs">
              {/* Locked Branch Indicator */}
              <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-purple-700 shrink-0" />
                  <span className="font-extrabold text-xs text-purple-950">
                    Tawi: {currentBranch?.name} ({currentBranch?.region}, {currentBranch?.district})
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-800 bg-purple-200/70 px-2.5 py-0.5 rounded-lg flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Tawi Lililofungwa
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jina la Kwanza *</label>
                  <input
                    type="text"
                    required
                    value={customerForm.first_name}
                    onChange={(e) => setCustomerForm({ ...customerForm, first_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jina la Kati</label>
                  <input
                    type="text"
                    value={customerForm.middle_name}
                    onChange={(e) => setCustomerForm({ ...customerForm, middle_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jina la Ukoo *</label>
                  <input
                    type="text"
                    required
                    value={customerForm.last_name}
                    onChange={(e) => setCustomerForm({ ...customerForm, last_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Lakabu / Jina Maarufu</label>
                  <input
                    type="text"
                    value={customerForm.nickname}
                    onChange={(e) => setCustomerForm({ ...customerForm, nickname: e.target.value })}
                    placeholder="Mfano: Mama Samia"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Namba ya Simu *</label>
                  <input
                    type="tel"
                    required
                    value={customerForm.phone}
                    onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                    placeholder="07XXXXXXXX"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">WhatsApp Ipo?</label>
                  <select
                    value={customerForm.has_whatsapp ? 'true' : 'false'}
                    onChange={(e) => setCustomerForm({ ...customerForm, has_whatsapp: e.target.value === 'true' })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  >
                    <option value="true">Ndiyo (Ipo)</option>
                    <option value="false">Hapana</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jinsia *</label>
                  <select
                    value={customerForm.gender}
                    onChange={(e) => setCustomerForm({ ...customerForm, gender: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  >
                    <option value="ME">Mwanaume (ME)</option>
                    <option value="KE">Mwanamke (KE)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kazi / Biashara *</label>
                  <input
                    type="text"
                    required
                    value={customerForm.occupation}
                    onChange={(e) => setCustomerForm({ ...customerForm, occupation: e.target.value })}
                    placeholder="Mfano: Muuza Duka, Fundi, Mkulima"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mtaa / Kijiji *</label>
                  <input
                    type="text"
                    required
                    value={customerForm.street}
                    onChange={(e) => setCustomerForm({ ...customerForm, street: e.target.value })}
                    placeholder="Mfano: Kariakoo, Mtaa wa Kongo"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Namba ya Nyumba (Hiari)</label>
                  <input
                    type="text"
                    value={customerForm.house_number}
                    onChange={(e) => setCustomerForm({ ...customerForm, house_number: e.target.value })}
                    placeholder="Mfano: Nyumba 45"
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-semibold focus:border-purple-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Kiasi cha Mkopo Kinachoombwa (Hiari - TZS)</label>
                <input
                  type="number"
                  min="0"
                  value={customerForm.requested_amount}
                  onChange={(e) => setCustomerForm({ ...customerForm, requested_amount: e.target.value })}
                  placeholder="Mfano: 300000"
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono font-bold focus:border-purple-600 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRegisterCustomerOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={submittingCustomer}
                  className="flex items-center gap-1.5 rounded-xl bg-purple-900 px-5 py-2.5 font-bold text-white hover:bg-purple-800 transition shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {submittingCustomer ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>Hifadhi Mteja kwenye Tawi Hili</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

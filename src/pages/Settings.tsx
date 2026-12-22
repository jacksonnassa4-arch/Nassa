import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Save,
  Plus,
  Building2,
  Tag,
  CreditCard,
  Wallet,
  Smartphone,
  Landmark,
  CheckCircle2,
  Copy,
  Check,
  PlusCircle,
  Trash2,
  HelpCircle,
  ArrowLeft,
  ChevronRight,
  Lock
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';

// Orodha ya njia kuu za malipo Tanzania
interface PaymentChannelConfig {
  key: string;
  name: string;
  provider: string;
  type: 'MOBILE' | 'BANK' | 'CASH' | 'OTHER';
  color: string;
  badgeBg: string;
  badgeText: string;
  iconType: 'mobile' | 'bank' | 'cash';
  defaultLabel: string;
  placeholderTill?: string;
  placeholderAccount?: string;
}

const STANDARD_PAYMENT_CHANNELS: PaymentChannelConfig[] = [
  {
    key: 'CASH',
    name: 'Fedha Taslimu (Cash)',
    provider: 'Kaunta / Ofisini',
    type: 'CASH',
    color: 'emerald',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-800',
    iconType: 'cash',
    defaultLabel: 'Taslimu Kaunta ya Ofisi'
  },
  {
    key: 'MPESA',
    name: 'Vodacom M-Pesa',
    provider: 'Vodacom Tanzania',
    type: 'MOBILE',
    color: 'red',
    badgeBg: 'bg-red-100',
    badgeText: 'text-red-800',
    iconType: 'mobile',
    defaultLabel: 'Lipa kwa M-Pesa',
    placeholderTill: 'Mfano: Lipa Namba 5678123 au 0754 000 111'
  },
  {
    key: 'TIGO_PESA',
    name: 'Tigo Pesa (Mixx by Yas)',
    provider: 'Yas (Tigo)',
    type: 'MOBILE',
    color: 'blue',
    badgeBg: 'bg-blue-100',
    badgeText: 'text-blue-800',
    iconType: 'mobile',
    defaultLabel: 'Lipa kwa Tigo Pesa',
    placeholderTill: 'Mfano: Lipa Namba 4321098 au 0713 000 222'
  },
  {
    key: 'AIRTEL_MONEY',
    name: 'Airtel Money',
    provider: 'Airtel Tanzania',
    type: 'MOBILE',
    color: 'amber',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-800',
    iconType: 'mobile',
    defaultLabel: 'Lipa kwa Airtel Money',
    placeholderTill: 'Mfano: Lipa Namba 9876543 au 0685 000 333'
  },
  {
    key: 'HALOPESA',
    name: 'HaloPesa',
    provider: 'Halotel Tanzania',
    type: 'MOBILE',
    color: 'orange',
    badgeBg: 'bg-orange-100',
    badgeText: 'text-orange-800',
    iconType: 'mobile',
    defaultLabel: 'Lipa kwa HaloPesa',
    placeholderTill: 'Mfano: Lipa Namba au Simu 0622 000 444'
  },
  {
    key: 'TPESA',
    name: 'T-Pesa',
    provider: 'TTCL Tanzania',
    type: 'MOBILE',
    color: 'teal',
    badgeBg: 'bg-teal-100',
    badgeText: 'text-teal-800',
    iconType: 'mobile',
    defaultLabel: 'Lipa kwa T-Pesa',
    placeholderTill: 'Mfano: Simu / Lipa 0732 000 555'
  },
  {
    key: 'NMB',
    name: 'Benki ya NMB (NMB Bank)',
    provider: 'NMB Bank Plc',
    type: 'BANK',
    color: 'indigo',
    badgeBg: 'bg-indigo-100',
    badgeText: 'text-indigo-800',
    iconType: 'bank',
    defaultLabel: 'Akaunti ya Benki NMB',
    placeholderAccount: 'Mfano: 20110034567'
  },
  {
    key: 'CRDB',
    name: 'Benki ya CRDB (CRDB Bank)',
    provider: 'CRDB Bank Plc',
    type: 'BANK',
    color: 'green',
    badgeBg: 'bg-green-100',
    badgeText: 'text-green-800',
    iconType: 'bank',
    defaultLabel: 'Akaunti ya Benki CRDB',
    placeholderAccount: 'Mfano: 0150234567890'
  },
  {
    key: 'NBC',
    name: 'Benki ya NBC (NBC Bank)',
    provider: 'National Bank of Commerce',
    type: 'BANK',
    color: 'sky',
    badgeBg: 'bg-sky-100',
    badgeText: 'text-sky-800',
    iconType: 'bank',
    defaultLabel: 'Akaunti ya Benki NBC',
    placeholderAccount: 'Mfano: 01110300456'
  }
];

export const Settings: React.FC = () => {
  const { currentBranchId, setCurrentBranchId, branches, refreshBranches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const [activeTab, setActiveTab] = useState<'BRANCH_RULES' | 'PAYMENTS' | 'CATEGORIES'>('PAYMENTS');
  const [categories, setCategories] = useState<any[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');

  // Branch settings state
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);
  const [branchForm, setBranchForm] = useState({
    name: '',
    region: '',
    district: '',
    min_loan: 50000,
    max_loan: 3000000,
    vat_percentage: 0,
    collateral_required: true,
    guarantor_required: true
  });

  // Payment methods state
  const [enabledMethods, setEnabledMethods] = useState<string[]>(['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL_MONEY']);
  const [paymentDetails, setPaymentDetails] = useState<Record<string, {
    account_number?: string;
    till_number?: string;
    phone?: string;
    account_name?: string;
    bank_name?: string;
    branch_name?: string;
    instructions?: string;
  }>>({});

  // Custom channels state
  const [customChannels, setCustomChannels] = useState<{ id: string; name: string; details: string; account_name: string }[]>([]);
  const [newCustomName, setNewCustomName] = useState('');
  const [newCustomDetails, setNewCustomDetails] = useState('');
  const [newCustomAccountName, setNewCustomAccountName] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sync state when selected branch changes
  useEffect(() => {
    if (currentBranch) {
      setBranchForm({
        name: currentBranch.name || '',
        region: currentBranch.region || '',
        district: currentBranch.district || '',
        min_loan: currentBranch.min_loan || 50000,
        max_loan: currentBranch.max_loan || 3000000,
        vat_percentage: currentBranch.vat_percentage || 0,
        collateral_required: currentBranch.collateral_required ?? true,
        guarantor_required: currentBranch.guarantor_required ?? true
      });

      // Normalize payment methods
      const rawMethods = currentBranch.payment_methods || ['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL_MONEY'];
      const normalized = rawMethods.map(m => m.replace(/ /g, '_'));
      setEnabledMethods(normalized);

      // Payment details
      if (currentBranch.payment_details && typeof currentBranch.payment_details === 'object') {
        setPaymentDetails(currentBranch.payment_details);
        if (currentBranch.payment_details.CUSTOM_CHANNELS && Array.isArray(currentBranch.payment_details.CUSTOM_CHANNELS)) {
          setCustomChannels(currentBranch.payment_details.CUSTOM_CHANNELS);
        } else {
          setCustomChannels([]);
        }
      } else {
        // Defaults if empty
        setPaymentDetails({
          CASH: { instructions: 'Malipo ya fedha taslimu ofisini kwa mhasibu / kaunta' },
          MPESA: { till_number: '', account_name: currentBranch.name ? `Ofisi ya ${currentBranch.name}` : '' },
          TIGO_PESA: { till_number: '', account_name: currentBranch.name ? `Ofisi ya ${currentBranch.name}` : '' },
          AIRTEL_MONEY: { till_number: '', account_name: currentBranch.name ? `Ofisi ya ${currentBranch.name}` : '' }
        });
        setCustomChannels([]);
      }
    }
  }, [currentBranchId, branches]);

  const loadCategories = async () => {
    try {
      const cats = await api.getCategories();
      setCategories(cats);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const toggleMethod = (key: string) => {
    if (enabledMethods.includes(key)) {
      if (enabledMethods.length === 1) {
        setSettingsError('Lazima angalau njia moja ya malipo iwepo ofisini.');
        return;
      }
      setEnabledMethods(enabledMethods.filter(m => m !== key));
    } else {
      setEnabledMethods([...enabledMethods, key]);
    }
  };

  const updateDetailField = (key: string, field: string, value: string) => {
    setPaymentDetails(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: value
      }
    }));
  };

  const handleAddCustomChannel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomName.trim()) return;

    const newChannel = {
      id: `custom_${Date.now()}`,
      name: newCustomName.trim(),
      details: newCustomDetails.trim(),
      account_name: newCustomAccountName.trim()
    };

    setCustomChannels([...customChannels, newChannel]);
    setNewCustomName('');
    setNewCustomDetails('');
    setNewCustomAccountName('');
  };

  const handleRemoveCustomChannel = (id: string) => {
    setCustomChannels(customChannels.filter(c => c.id !== id));
  };

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentBranchId) {
      setSettingsError('Tafadhali ingia ndani ya tawi husika kwanza.');
      return;
    }
    const targetBranch = currentBranchId;
    setSaving(true);
    setSettingsError(null);
    try {
      // Package details including custom channels
      const fullPaymentDetails = {
        ...paymentDetails,
        CUSTOM_CHANNELS: customChannels
      };

      await api.updateBranch(targetBranch, {
        ...branchForm,
        payment_methods: enabledMethods,
        payment_details: fullPaymentDetails
      });

      await refreshBranches();
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 5000);
    } catch (err: any) {
      setSettingsError(err.message || 'Kuhifadhi mipangilio ya tawi kumeshindikana.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSettingsError(null);
    try {
      await api.addCategory({ name: newCatName.trim(), type: newCatType });
      setNewCatName('');
      loadCategories();
    } catch (err: any) {
      setSettingsError(err.message || 'Hitilafu wakati wa kuongeza kitengo.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <SettingsIcon className="h-6 w-6 text-purple-700" />
            Mpangilio wa Tawi na Mfumo (Branch & System Settings)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Sanidi njia za malipo zinazotumika ofisini, vigezo vya mikopo, masharti ya dhamana na vitengo vya mapato/matumizi
          </p>
        </div>

        {/* Locked Branch Indicator (no branch switching dropdown inside a branch) */}
        {currentBranchId && currentBranch && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 bg-purple-50/80 px-3 py-2 rounded-xl border border-purple-200">
              <Building2 className="h-4 w-4 text-purple-700 shrink-0" />
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 flex items-center gap-1">
                  <Lock className="h-2.5 w-2.5" /> Tawi Linalosanidiwa:
                </span>
                <span className="text-xs font-extrabold text-slate-900">
                  {currentBranch.name} ({currentBranch.region})
                </span>
              </div>
            </div>
            {availableBranches.length > 1 && (
              <button
                onClick={() => setCurrentBranchId('')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Toka Tawi</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!currentBranchId || !currentBranch ? (
        <div className="bg-white p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-purple-900">
            <Building2 className="h-5 w-5 text-purple-700" />
            <h3 className="font-extrabold text-sm sm:text-base">Chagua Tawi la Kuingia Ndani Yake</h3>
          </div>
          <p className="text-xs text-slate-500">
            Ili kuepuka kuchanganya mipangilio ya malipo au vigezo vya matawi, tafadhali ingia ndani ya chumba cha tawi unalotaka kusanidi kwanza:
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

      {savedSuccess && (
        <div className="rounded-2xl bg-emerald-50 p-4 text-xs font-bold text-emerald-800 border border-emerald-200 flex items-center gap-2 shadow-xs animate-in fade-in">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>✓ Mipangilio ya tawi na njia za malipo ya ofisi zimehifadhiwa kikamilifu kwenye database!</span>
        </div>
      )}

      {settingsError && (
        <div className="rounded-2xl bg-red-50 p-4 text-xs font-bold text-red-800 border border-red-200 flex items-center gap-2 shadow-xs animate-in fade-in">
          <HelpCircle className="h-5 w-5 text-red-600 shrink-0" />
          <span>{settingsError}</span>
        </div>
      )}

      {/* Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('PAYMENTS')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'PAYMENTS'
              ? 'bg-purple-700 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <CreditCard className="h-4 w-4" />
          Njia za Malipo Zinazotumika Ofisini ({enabledMethods.length})
        </button>

        <button
          onClick={() => setActiveTab('BRANCH_RULES')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'BRANCH_RULES'
              ? 'bg-purple-700 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Building2 className="h-4 w-4" />
          Vigezo vya Mikopo & Dhamana
        </button>

        <button
          onClick={() => setActiveTab('CATEGORIES')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'CATEGORIES'
              ? 'bg-purple-700 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Tag className="h-4 w-4" />
          Vitengo vya Mapato & Matumizi
        </button>
      </div>

      {/* TAB 1: NJIA ZA MALIPO ZINAZOTUMIKA OFISINI */}
      {activeTab === 'PAYMENTS' && (
        <div className="space-y-6">
          {/* Header Explanation Banner */}
          <div className="bg-gradient-to-r from-purple-900 to-indigo-900 text-white p-5 rounded-2xl shadow-sm border border-purple-800">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-purple-200 bg-purple-800/80 px-2 py-0.5 rounded-md inline-block">
                  Mpangilio wa Tawi: {currentBranch?.name || 'Tawi'}
                </span>
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  Njia za Malipo Zinazotumika Ofisini (Office Payment Methods)
                </h2>
                <p className="text-xs text-purple-200 max-w-2xl">
                  Chagua na weka namba za Lipa (Till / Lipa Namba), namba za akaunti ya benki, au namba za simu zinazotumika na ofisi hii kupokelea marejesho ya wateja au kulipa matumizi. Njia hizi zitaonekana moja kwa moja wakati wa kupokea malipo.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleSaveAll()}
                disabled={saving}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2.5 text-xs font-black text-white shadow-md transition disabled:opacity-50 shrink-0 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Inahifadhi...' : 'Hifadhi Njia za Malipo'}
              </button>
            </div>
          </div>

          {/* Payment Methods Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STANDARD_PAYMENT_CHANNELS.map((channel) => {
              const isEnabled = enabledMethods.includes(channel.key);
              const details = paymentDetails[channel.key] || {};

              return (
                <div
                  key={channel.key}
                  className={`rounded-2xl p-4 transition border ${
                    isEnabled
                      ? 'bg-white border-purple-300 shadow-sm ring-1 ring-purple-100'
                      : 'bg-slate-50 border-slate-200 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className={`p-2 rounded-xl ${
                        channel.type === 'CASH'
                          ? 'bg-emerald-100 text-emerald-700'
                          : channel.type === 'BANK'
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {channel.iconType === 'cash' ? (
                          <Wallet className="h-5 w-5" />
                        ) : channel.iconType === 'bank' ? (
                          <Landmark className="h-5 w-5" />
                        ) : (
                          <Smartphone className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <h3 className="font-extrabold text-xs text-slate-900">{channel.name}</h3>
                        <span className="text-[10px] text-slate-500">{channel.provider}</span>
                      </div>
                    </div>

                    {/* Enable / Disable Toggle */}
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={() => toggleMethod(channel.key)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-700"></div>
                    </label>
                  </div>

                  {/* Channel Details Input when Enabled */}
                  {isEnabled ? (
                    <div className="mt-3 space-y-2.5 text-xs">
                      {channel.type === 'CASH' ? (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            Maelezo ya Kaunta / Ofisi:
                          </label>
                          <input
                            type="text"
                            value={details.instructions || 'Malipo ya fedha taslimu ofisini kwa kaunta'}
                            onChange={(e) => updateDetailField(channel.key, 'instructions', e.target.value)}
                            placeholder="Mfano: Dirisha la Mhasibu / Kaunta"
                            className="w-full rounded-xl border border-slate-300 p-2 text-xs focus:border-purple-600 font-medium"
                          />
                        </div>
                      ) : channel.type === 'BANK' ? (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              Namba ya Akaunti ya Benki (A/C No) *
                            </label>
                            <input
                              type="text"
                              value={details.account_number || ''}
                              onChange={(e) => updateDetailField(channel.key, 'account_number', e.target.value)}
                              placeholder={channel.placeholderAccount}
                              className="w-full rounded-xl border border-slate-300 p-2 text-xs font-mono font-bold focus:border-purple-600"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              Jina la Akaunti (Account Name)
                            </label>
                            <input
                              type="text"
                              value={details.account_name || ''}
                              onChange={(e) => updateDetailField(channel.key, 'account_name', e.target.value)}
                              placeholder="Mfano: Microfinance Ltd - Tawi hili"
                              className="w-full rounded-xl border border-slate-300 p-2 text-xs font-semibold focus:border-purple-600"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              Tawi la Benki (Bank Branch)
                            </label>
                            <input
                              type="text"
                              value={details.branch_name || ''}
                              onChange={(e) => updateDetailField(channel.key, 'branch_name', e.target.value)}
                              placeholder="Mfano: Tawi la Clock Tower au Kariakoo"
                              className="w-full rounded-xl border border-slate-300 p-2 text-xs focus:border-purple-600"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              Lipa Namba (Till) au Namba ya Simu *
                            </label>
                            <input
                              type="text"
                              value={details.till_number || details.phone || ''}
                              onChange={(e) => updateDetailField(channel.key, 'till_number', e.target.value)}
                              placeholder={channel.placeholderTill}
                              className="w-full rounded-xl border border-slate-300 p-2 text-xs font-mono font-bold focus:border-purple-600"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 mb-1">
                              Jina la Usajili wa Akaunti (Account Name)
                            </label>
                            <input
                              type="text"
                              value={details.account_name || ''}
                              onChange={(e) => updateDetailField(channel.key, 'account_name', e.target.value)}
                              placeholder="Mfano: Kopa Microfinance - Tawi hili"
                              className="w-full rounded-xl border border-slate-300 p-2 text-xs font-semibold focus:border-purple-600"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 text-[11px] text-slate-400 italic">
                      Haitumiki katika tawi hili. Bofya swichi kuwasha.
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Custom Office Payment Channels */}
          <div className="bg-white p-6 rounded-2xl border border-purple-100 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <PlusCircle className="h-4 w-4 text-purple-700" />
                  Njia Nyingine / Maalum za Malipo ya Ofisi (Custom Payment Channels)
                </h3>
                <p className="text-xs text-slate-500">
                  Kama ofisi ina akaunti ya benki nyingine (k.m. Stanbic, KCB, Azania) au njia ya ziada, unaweza kuiongeza hapa.
                </p>
              </div>
            </div>

            {/* Add Custom Channel Form */}
            <form onSubmit={handleAddCustomChannel} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                placeholder="Jina la Benki au Njia (k.m. KCB Bank)"
                value={newCustomName}
                onChange={(e) => setNewCustomName(e.target.value)}
                className="rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-purple-600"
              />
              <input
                type="text"
                placeholder="Namba ya Akaunti / Lipa"
                value={newCustomDetails}
                onChange={(e) => setNewCustomDetails(e.target.value)}
                className="rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600"
              />
              <input
                type="text"
                placeholder="Jina la Akaunti (Mmiliki)"
                value={newCustomAccountName}
                onChange={(e) => setNewCustomAccountName(e.target.value)}
                className="rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
              />
              <button
                type="submit"
                className="rounded-xl bg-purple-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Ongeza Njia ya Ziada
              </button>
            </form>

            {/* List of Custom Channels */}
            {customChannels.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {customChannels.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/50 flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <span className="font-extrabold text-xs text-purple-950 block">{c.name}</span>
                      <span className="font-mono text-xs font-bold text-slate-800 block">Namba: {c.details || 'Bila Namba'}</span>
                      {c.account_name && (
                        <span className="text-[11px] text-slate-600 block">Jina: {c.account_name}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomChannel(c.id)}
                      className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Preview Card: How it looks to Staff & Customers */}
          <div className="bg-gradient-to-br from-slate-900 to-purple-950 text-white p-6 rounded-2xl shadow-lg border border-purple-900/60 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-purple-800/60 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                  Muonekano wa Malipo ya Tawi (Preview Card)
                </span>
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  Njia Rasmi za Malipo ya Tawi la: {currentBranch?.name || 'Tawi Hili'}
                </h3>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Inatumika kwenye Risiti & Marejesho
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {enabledMethods.map((mKey) => {
                const conf = STANDARD_PAYMENT_CHANNELS.find(c => c.key === mKey);
                const dt = paymentDetails[mKey] || {};
                const num = dt.till_number || dt.phone || dt.account_number;

                return (
                  <div key={mKey} className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/10 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-purple-200">{conf?.name || mKey}</span>
                      {num && (
                        <button
                          type="button"
                          onClick={() => handleCopy(num, mKey)}
                          className="text-purple-300 hover:text-white transition p-1 cursor-pointer"
                          title="Nakili namba"
                        >
                          {copiedKey === mKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                    {mKey === 'CASH' ? (
                      <div className="text-[11px] text-emerald-300 font-medium">Fedha Taslimu Kaunta</div>
                    ) : num ? (
                      <div>
                        <div className="font-mono text-xs font-black text-white">{num}</div>
                        {dt.account_name && (
                          <div className="text-[10px] text-slate-300 truncate">{dt.account_name}</div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-300 italic">Bado haijawekewa namba</div>
                    )}
                  </div>
                );
              })}

              {customChannels.map((c) => (
                <div key={c.id} className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/10 space-y-1">
                  <div className="font-bold text-purple-200">{c.name}</div>
                  <div className="font-mono text-xs font-black text-white">{c.details}</div>
                  {c.account_name && (
                    <div className="text-[10px] text-slate-300 truncate">{c.account_name}</div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => handleSaveAll()}
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 px-5 py-2.5 text-xs font-black text-white shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Inahifadhi...' : 'Hifadhi Mipangilio Yote ya Tawi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VIGEZO VYA MIKOPO & DHAMANA */}
      {activeTab === 'BRANCH_RULES' && (
        <div className="bg-white p-6 rounded-2xl border border-purple-100 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Building2 className="h-5 w-5 text-purple-700" />
                Vigezo na Masharti ya Mikopo ya Tawi: {currentBranch?.name}
              </h2>
              <p className="text-xs text-slate-500">
                Weka viwango vya chini na juu vya mikopo inayotolewa katika tawi hili, VAT na masharti ya dhamana
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveAll} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Tawi *</label>
              <input
                type="text"
                required
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-semibold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mkoa *</label>
                <input
                  type="text"
                  required
                  value={branchForm.region}
                  onChange={(e) => setBranchForm({ ...branchForm, region: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Wilaya *</label>
                <input
                  type="text"
                  required
                  value={branchForm.district}
                  onChange={(e) => setBranchForm({ ...branchForm, district: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Chini cha Mkopo (TZS) *</label>
                <input
                  type="number"
                  required
                  value={branchForm.min_loan}
                  onChange={(e) => setBranchForm({ ...branchForm, min_loan: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kiwango cha Juu cha Mkopo (TZS) *</label>
                <input
                  type="number"
                  required
                  value={branchForm.max_loan}
                  onChange={(e) => setBranchForm({ ...branchForm, max_loan: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono font-bold focus:border-purple-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kodi ya Ongezeko la Thamani (VAT %)</label>
                <input
                  type="number"
                  value={branchForm.vat_percentage}
                  onChange={(e) => setBranchForm({ ...branchForm, vat_percentage: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Muda wa Kufunga Siku (Cutoff)</label>
                <input
                  type="text"
                  disabled
                  value="Saa 6:00 Usiku (Midnight Cutoff)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-500 font-semibold"
                />
              </div>
            </div>

            {/* Collateral & Guarantor rules */}
            <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3">
              <span className="text-xs font-bold text-purple-900 block">Kanuni za Dhamana & Wadhamini:</span>
              <label className="flex items-center gap-2.5 text-xs text-slate-800 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={branchForm.collateral_required}
                  onChange={(e) => setBranchForm({ ...branchForm, collateral_required: e.target.checked })}
                  className="rounded text-purple-700 focus:ring-purple-600 h-4 w-4"
                />
                <span className="font-semibold">Lazima mteja awe na Dhamana kabla ya mkopo kuidhinishwa</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-800 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={branchForm.guarantor_required}
                  onChange={(e) => setBranchForm({ ...branchForm, guarantor_required: e.target.checked })}
                  className="rounded text-purple-700 focus:ring-purple-600 h-4 w-4"
                />
                <span className="font-semibold">Lazima mteja awe na angalau Mdhamini mmoja kabla ya mkopo kuidhinishwa</span>
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center justify-center gap-2 rounded-xl bg-purple-700 px-6 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition disabled:opacity-50 cursor-pointer shadow-md"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Inahifadhi...' : 'Hifadhi Vigezo vya Tawi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: VITENGO VYA MAPATO & MATUMIZI */}
      {activeTab === 'CATEGORIES' && (
        <div className="bg-white p-6 rounded-2xl border border-purple-100 shadow-xs space-y-4">
          <div>
            <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Tag className="h-5 w-5 text-purple-700" />
              Vitengo vya Mapato & Matumizi ya Ofisi
            </h2>
            <p className="text-xs text-slate-500">
              Ongeza na simamia vitengo vinavyotumika kurekodi mapato mengine na matumizi ya ofisi
            </p>
          </div>

          <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              placeholder="Jina la kitengo kipya (k.m. Kodi ya Pango, Posho, Vocha, Chai)..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
            />
            <select
              value={newCatType}
              onChange={(e) => setNewCatType(e.target.value as any)}
              className="rounded-xl border border-slate-300 p-2.5 text-xs font-bold"
            >
              <option value="EXPENSE">Matumizi (Expense)</option>
              <option value="INCOME">Mapato (Income)</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-800 transition cursor-pointer"
            >
              + Ongeza Kitengo
            </button>
          </form>

          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-xs pt-2">
            {categories.map((c) => (
              <div key={c.id} className="py-2.5 flex justify-between items-center">
                <span className="font-semibold text-slate-800">{c.name}</span>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  c.type === 'INCOME' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {c.type === 'INCOME' ? 'Mapato' : 'Matumizi'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};

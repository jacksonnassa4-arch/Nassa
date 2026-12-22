import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  MessageSquare,
  Shield,
  UserCheck,
  CreditCard,
  History,
  AlertTriangle,
  X,
  CheckCircle2,
  Calendar,
  Building2,
  Eye,
  FileText,
  Lock,
  ArrowRight,
  ChevronRight,
  Camera,
  Image as ImageIcon,
  RotateCw,
  Check,
  ArrowLeft,
  ChevronRight as ChevronRightIcon
} from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Customer, LoanProduct } from '../types.ts';

interface CustomersProps {
  onOpenRepaymentForLoan?: (loanId: string) => void;
  onOpenMessageForCustomer?: (customer: Customer) => void;
}

export const Customers: React.FC<CustomersProps> = ({ onOpenRepaymentForLoan, onOpenMessageForCustomer }) => {
  const { currentBranchId, setCurrentBranchId, branches, user, selectedCompanyId } = useAuth();
  const availableBranches = (user?.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;
  const currentBranch = availableBranches.find(b => b.id === currentBranchId) || branches.find(b => b.id === currentBranchId);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'Wote' | 'Wapya' | 'Pitishwa' | 'Maliza'>('Wote');
  const [searchQuery, setSearchQuery] = useState('');
  const [tabCounts, setTabCounts] = useState({ wote: 0, wapya: 0, pitishwa: 0, maliza: 0 });

  const [loanProducts, setLoanProducts] = useState<LoanProduct[]>([]);
  const [loanOfficers, setLoanOfficers] = useState<any[]>([]);

  const canRegisterCustomer = user?.role === 'SUPER_ADMIN' ||
    user?.role === 'COMPANY_ADMIN' ||
    Boolean(user?.permissions?.includes('REGISTER_CUSTOMERS'));

  // Register Modal state - Exact fields matching user screenshot
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [regData, setRegData] = useState({
    full_name: '',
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
    product_id: '',
    loan_officer_id: user?.id || '',
    kopa_kiasi: '',
    start_date: new Date().toISOString().split('T')[0],
    branch_id: currentBranchId || '',
    photo_url: '',
  });

  // Photo Source & Capture Modal state (Select source: Camera / Gallery)
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [photoSource, setPhotoSource] = useState<'SELECT' | 'CAMERA' | 'PREVIEW'>('SELECT');
  const [tempPhoto, setTempPhoto] = useState<string | null>(null);
  const [photoRotation, setPhotoRotation] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [duplicateMatches, setDuplicateMatches] = useState<any[]>([]);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Selected Profile Modal state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<any | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileTab, setProfileTab] = useState<'PROFILE' | 'DHAMANA' | 'WADHAMINI' | 'MIAMALA'>('PROFILE');

  // Quick Repay Modal from Profile (+ Lipa)
  const [isQuickRepayOpen, setIsQuickRepayOpen] = useState(false);
  const [quickRepayAmount, setQuickRepayAmount] = useState('');
  const [quickRepayMethod, setQuickRepayMethod] = useState('CASH');
  const [quickRepayNotes, setQuickRepayNotes] = useState('');
  const [quickRepaySubmitting, setQuickRepaySubmitting] = useState(false);
  const [quickRepayError, setQuickRepayError] = useState<string | null>(null);

  // Quick Message Modal from Profile (Ujumbe)
  const [isQuickMessageOpen, setIsQuickMessageOpen] = useState(false);
  const [quickMessageText, setQuickMessageText] = useState('');

  // Add Collateral & Guarantor state inside profile
  const [isAddCollateralOpen, setIsAddCollateralOpen] = useState(false);
  const [colData, setColData] = useState({ name: '', description: '', estimated_value: '' });
  const [isAddGuarantorOpen, setIsAddGuarantorOpen] = useState(false);
  const [guaData, setGuaData] = useState({ full_name: '', phone: '', has_whatsapp: true, street: '', district: '', occupation: '', relationship: '' });

  const fetchTabCounts = async () => {
    try {
      const counts = await api.getCustomerCounts(currentBranchId || undefined);
      setTabCounts(counts);
    } catch (err) {
      console.error('Failed to fetch customer counts:', err);
    }
  };

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await api.getCustomers({
        branchId: currentBranchId || undefined,
        tab: activeTab === 'Wote' ? undefined : activeTab,
        search: searchQuery || undefined,
      });
      setCustomers(Array.isArray(res) ? res : []);
      fetchTabCounts();
    } catch (err) {
      console.error('Failed to fetch customers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [currentBranchId, activeTab]);

  // Hakikisha saa 6 usiku ikifika na siku kubadilika, orodha inajisasisha kiotomatiki
  useEffect(() => {
    let lastDate = new Date().toDateString();
    const interval = setInterval(() => {
      const currentDate = new Date().toDateString();
      if (currentDate !== lastDate) {
        lastDate = currentDate;
        fetchCustomers();
        fetchTabCounts();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [currentBranchId, activeTab, searchQuery]);

  useEffect(() => {
    api.getLoanProducts().then(res => {
      if (Array.isArray(res)) setLoanProducts(res);
    }).catch(console.error);

    api.getUsers().then(res => {
      if (Array.isArray(res)) setLoanOfficers(res);
    }).catch(console.error);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCustomers();
  };

  // Check duplicate phone/name
  const handlePhoneBlur = async () => {
    if (regData.phone.trim().length >= 9) {
      setCheckingDuplicate(true);
      try {
        const res = await api.checkCustomerDuplicate(regData.phone, regData.full_name, '');
        setDuplicateMatches(res.duplicates || []);
      } catch (err) {
        console.error(err);
      } finally {
        setCheckingDuplicate(false);
      }
    }
  };

  // Camera handling
  const startCamera = async () => {
    setPhotoSource('CAMERA');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      }).catch(async () => {
        return await navigator.mediaDevices.getUserMedia({ video: true });
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(console.error);
      }
    } catch (err) {
      console.error('Camera access failed, falling back to gallery input:', err);
      galleryInputRef.current?.click();
    }
  };

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const compressDataUrl = (sourceUrl: string, maxDim = 160, maxLen = 14000): Promise<string> => {
    return new Promise((resolve) => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxDim) * scale));
        const h = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        for (const q of [0.7, 0.55, 0.4, 0.25]) {
          const out = canvas.toDataURL('image/jpeg', q);
          if (out.length <= maxLen) {
            resolve(out);
            return;
          }
        }
        resolve('');
      };
      img.onerror = () => resolve('');
      img.src = sourceUrl;
    });
  };

  const capturePhoto = async () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const rawUrl = canvas.toDataURL('image/jpeg', 0.8);
        stopCamera();
        const compressed = await compressDataUrl(rawUrl);
        setTempPhoto(compressed || rawUrl);
        setPhotoRotation(0);
        setPhotoSource('PREVIEW');
      }
    }
  };

  const handleGallerySelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const rawUrl = event.target?.result as string;
        const compressed = await compressDataUrl(rawUrl);
        setTempPhoto(compressed || rawUrl);
        setPhotoRotation(0);
        setPhotoSource('PREVIEW');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRotatePhoto = () => {
    if (!tempPhoto) return;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((90 * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        const rotated = canvas.toDataURL('image/jpeg', 0.75);
        const compressed = await compressDataUrl(rotated);
        setTempPhoto(compressed || rotated);
      }
    };
    img.src = tempPhoto;
  };

  const handleSavePhoto = async () => {
    if (tempPhoto) {
      const compressed = tempPhoto.length <= 14000 ? tempPhoto : await compressDataUrl(tempPhoto);
      setRegData(prev => ({ ...prev, photo_url: compressed }));
    }
    stopCamera();
    setIsPhotoModalOpen(false);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setSubmitting(true);

    const targetBranch = currentBranchId;
    if (!targetBranch) {
      setRegError('Tafadhali ingia ndani ya tawi husika kwanza kabla ya kusajili mteja.');
      setSubmitting(false);
      return;
    }

    try {
      await api.createCustomer({
        ...regData,
        branch_id: targetBranch,
        principal_amount: regData.kopa_kiasi ? Number(regData.kopa_kiasi) : undefined,
      });
      setIsRegisterOpen(false);
      const custName = regData.full_name || `${regData.first_name} ${regData.last_name}`;
      const branchObj = availableBranches.find(b => b.id === targetBranch);
      setRegData({
        full_name: '',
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
        product_id: '',
        loan_officer_id: user?.id || '',
        kopa_kiasi: '',
        start_date: new Date().toISOString().split('T')[0],
        branch_id: targetBranch,
        photo_url: '',
      });
      setDuplicateMatches([]);
      setSuccessMessage(`Mteja "${custName}" amesajiliwa kikamilifu ndani ya tawi la ${branchObj?.name || 'tawi husika'}!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      fetchCustomers();
      fetchTabCounts();
    } catch (err: any) {
      setRegError(err.message || 'Usajili ulishindikana. Tafadhali hakiki taarifa zako.');
    } finally {
      setSubmitting(false);
    }
  };

  // View Customer Profile
  const openCustomerProfile = async (id: string) => {
    setSelectedCustomerId(id);
    setProfileTab('PROFILE');
    setProfileLoading(true);
    setProfileError(null);
    try {
      const data = await api.getCustomer(id);
      setProfileData(data);
    } catch (err: any) {
      setProfileError(err.message || 'Imeshindikana kufungua wasifu wa mteja.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleOpenQuickRepay = () => {
    if (!profileData) return;
    const activeLoan = profileData.loans?.find((l: any) => l.status === 'ACTIVE') || profileData.loans?.[0];
    if (!activeLoan) {
      alert('Mteja hana mkopo unaoendelea wa kufanyia marejesho.');
      return;
    }
    const defaultAmount = Number(activeLoan.remaining_balance) > 0 ? String(activeLoan.remaining_balance) : '0';
    setQuickRepayAmount(defaultAmount);
    setQuickRepayMethod('CASH');
    setQuickRepayNotes('');
    setQuickRepayError(null);
    setIsQuickRepayOpen(true);
  };

  const handleQuickRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileData) return;
    const activeLoan = profileData.loans?.find((l: any) => l.status === 'ACTIVE') || profileData.loans?.[0];
    if (!activeLoan) return;

    const amt = Number(quickRepayAmount);
    if (isNaN(amt) || amt <= 0) {
      setQuickRepayError('Tafadhali weka kiasi sahihi cha fedha.');
      return;
    }

    setQuickRepaySubmitting(true);
    setQuickRepayError(null);
    try {
      await api.recordRepayment({
        loan_id: activeLoan.id,
        amount: amt,
        payment_method: quickRepayMethod,
        transaction_type: 'REJESHO',
        details: quickRepayNotes || `Marejesho ya haraka ya mteja ${profileData.first_name} ${profileData.last_name}`,
      });
      setIsQuickRepayOpen(false);
      setSuccessMessage(`Malipo ya TZS ${amt.toLocaleString()} yamerekodiwa kikamilifu!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      await openCustomerProfile(profileData.id);
      fetchCustomers();
      fetchTabCounts();
    } catch (err: any) {
      setQuickRepayError(err.message || 'Hitilafu wakati wa kurekodi malipo.');
    } finally {
      setQuickRepaySubmitting(false);
    }
  };

  const handleOpenQuickMessage = () => {
    if (!profileData) return;
    const activeLoan = profileData.loans?.find((l: any) => l.status === 'ACTIVE') || profileData.loans?.[0];
    const remDebt = activeLoan ? Number(activeLoan.remaining_balance || 0) : Number(profileData.totals?.outstandingBalance || 0);
    const remFormatted = Number(remDebt).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const msg = `Habari ndugu ${profileData.first_name} ${profileData.last_name}, hii ni taarifa ya kumbukumbu ya mkopo wako. Baki ya deni lako ni TZS ${remFormatted}. Tafadhali fanya marejesho kwa wakati. Asante!`;
    setQuickMessageText(msg);
    setIsQuickMessageOpen(true);
  };

  const handleAddCollateral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId || !colData.name || !colData.estimated_value) return;
    setProfileError(null);
    try {
      await api.addCollateral(selectedCustomerId, {
        name: colData.name,
        description: colData.description,
        estimated_value: Number(colData.estimated_value)
      });
      setIsAddCollateralOpen(false);
      const cName = colData.name;
      setColData({ name: '', description: '', estimated_value: '' });
      setSuccessMessage(`Dhamana ya "${cName}" imehifadhiwa kikamilifu kwenye database!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      openCustomerProfile(selectedCustomerId);
    } catch (err: any) {
      setProfileError(err.message || 'Hitilafu wakati wa kuhifadhi dhamana.');
    }
  };

  const handleAddGuarantor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId || !guaData.full_name || !guaData.phone) return;
    setProfileError(null);
    try {
      await api.addGuarantor(selectedCustomerId, {
        ...guaData,
        has_whatsapp: guaData.has_whatsapp === true
      });
      setIsAddGuarantorOpen(false);
      const gName = guaData.full_name;
      setGuaData({ full_name: '', phone: '', has_whatsapp: true, street: '', district: '', occupation: '', relationship: '' });
      setSuccessMessage(`Mdhamini "${gName}" amehifadhiwa kikamilifu kwenye database!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      openCustomerProfile(selectedCustomerId);
    } catch (err: any) {
      setProfileError(err.message || 'Hitilafu wakati wa kuhifadhi mdhamini.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Prominent Success / Error Notifications */}
      {successMessage && (
        <div className="rounded-2xl bg-emerald-500/15 border-2 border-emerald-500/40 p-4 text-emerald-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{successMessage}</p>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-800 hover:text-emerald-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {profileError && (
        <div className="rounded-2xl bg-red-500/15 border-2 border-red-500/40 p-4 text-red-950 shadow-sm flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold shrink-0">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{profileError}</p>
          </div>
          <button onClick={() => setProfileError(null)} className="text-red-800 hover:text-red-950">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Tawi la Sasa - Chumba cha Tawi (Hakuna kuruka tawi jingine bila kurudi nje kwanza) */}
      {currentBranch ? (
        <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-purple-100 shadow-2xs text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold shrink-0">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-900 text-sm truncate">
                  {currentBranch.name}
                </span>
                <span className="font-mono font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200 text-[11px] shrink-0">
                  {currentBranch.units_balance} Units
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Uko ndani ya chumba cha tawi hili. Data zote zinalindwa kwa tawi hili pekee.
              </p>
            </div>
          </div>

          <button
            onClick={() => setCurrentBranchId('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition text-xs cursor-pointer active:scale-95 shrink-0"
            title="Toka nje ya tawi hili ili kuchagua tawi jingine"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Toka Tawi (Rudi Nje)</span>
          </button>
        </div>
      ) : (
        <div className="bg-white p-5 rounded-3xl border border-purple-100 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-purple-900">
            <Building2 className="h-5 w-5 text-purple-700" />
            <h3 className="font-extrabold text-sm sm:text-base">Chagua Tawi la Kuingia Ndani Yake</h3>
          </div>
          <p className="text-xs text-slate-500">
            Kwa usalama wa kutochanganya data za wateja, lazima uingie ndani ya chumba cha tawi maalum kwanza:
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
                  <div className="text-[11px] text-purple-700 font-semibold">{b.units_balance} Units zilizobaki</div>
                </div>
                <ChevronRight className="h-4 w-4 text-purple-600 shrink-0 ml-2" />
              </button>
            ))}
          </div>
        </div>
      )}

          {currentBranchId && (
          <>
          {/* Search Bar & Add Button */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      fetchCustomers();
                    }
                  }}
                  placeholder="Search here.."
                  className="w-full rounded-full border border-slate-300 pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600"
                />
              </div>
              {canRegisterCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentBranchId) {
                      setProfileError('Ili kusajili mteja lazima uingie kwenye tawi husika kwanza ili kuepusha kuchanganya wateja kwenye matawi ambayo sio yao.');
                      return;
                    }
                    setRegData(prev => ({ ...prev, branch_id: currentBranchId }));
                    setRegError(null);
                    setIsRegisterOpen(true);
                  }}
                  className="h-10 w-10 rounded-full border border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-700 flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
                  title="Ongeza Mteja Mpya"
                >
                  <Plus className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Tabs with Count Badges (Matching Image 1) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none border-t border-slate-100 pt-2.5">
              {[
                { key: 'Wote', label: 'Wote', count: tabCounts.wote },
                { key: 'Wapya', label: 'Wapya', count: tabCounts.wapya },
                { key: 'Pitishwa', label: 'Pitishwa', count: tabCounts.pitishwa },
                { key: 'Maliza', label: 'Maliza', count: tabCounts.maliza },
              ].map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key as any)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-purple-50 text-purple-900 border border-purple-200 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#8c3b3b] text-white text-[10px] font-extrabold flex items-center justify-center">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
              <span className="text-slate-400 font-bold text-xs px-1 select-none">&gt;&gt;</span>
            </div>
          </div>

          {/* Customer List (Matching Image 1 Rows) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-slate-400 font-semibold text-sm">
                Inapakia wateja wa {currentBranch?.name}...
              </div>
            ) : customers.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-2">
                <Users className="mx-auto h-12 w-12 text-slate-300 mb-2" />
                <p className="font-semibold text-sm text-slate-600">Hakuna wateja waliosajiliwa kwenye tawi la {currentBranch?.name}.</p>
                <p className="text-xs text-slate-400">Bofya kitufe cha (+) hapo juu kusajili mteja wa kwanza.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {customers.map((c) => {
                  const loanAmount = Number(c.loan_amount || c.current_debt || 0);
                  const loanFormatted = loanAmount.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                  const duration = c.loan_duration_days || 30;

                  // Amekamilisha kulipa mkopo mzima (baki deni ni 0 au status MALIZA)
                  const isPaidOff = c.status === 'MALIZA' || (loanAmount > 0 && Number(c.loan_remaining_balance || 0) <= 0);

                  // Uamuzi wa mzunguko wa marejesho (kila siku, kila wiki, wiki 2, au kwa mwezi)
                  const frequency = (c.loan_repayment_frequency || 'DAILY').toUpperCase();
                  const isDaily = frequency === 'DAILY' || frequency === 'KILA SIKU';
                  const isWeekly = frequency === 'WEEKLY' || frequency === 'KILA WIKI';
                  const isBiweekly = frequency === 'BIWEEKLY' || frequency === 'WIKI MBILI' || frequency === 'WIKI 2';
                  const isMonthly = frequency === 'MONTHLY' || frequency === 'KWA MWEZI' || frequency === 'MWEZI';
                  const freqLabel = isWeekly ? 'Kila wiki' : isBiweekly ? 'Wiki 2' : isMonthly ? 'Kwa mwezi' : 'Kila siku';

                  const paidToday = Number(c.paid_today || 0);
                  const paidInCycle = Number(c.paid_in_cycle || 0);

                  // Je amelipa kwa kipindi cha sasa kulingana na aina ya mkopo wake?
                  // Ikiwa ni kila siku -> inakagua marejesho ya leo (yakifika saa 6 usiku yanageuka kuwa 0 mpaka alipe tena)
                  // Ikiwa ni kila wiki/wiki mbili/mwezi -> inakagua marejesho ya mzunguko wa sasa
                  const hasPaidPeriod = isDaily ? (paidToday > 0) : (paidInCycle > 0);
                  const hasActiveLoan = loanAmount > 0 && !isPaidOff;

                  // AMELIPA au HAJALIPA:
                  const isAmelipa = isPaidOff || (hasActiveLoan && hasPaidPeriod);

                  // Kiasi kinachotokea juu kulia:
                  // Ikiwa amekamilisha mkopo -> jumla aliyolipa
                  // Ikiwa amelipa leo / katika mzunguko huu -> kiasi alicholipa leo / kwenye mzunguko
                  // Ikiwa hajalipa leo / kwenye mzunguko huu (saa 6 usiku imebadili siku) -> 0.0
                  const displayRepaid = isPaidOff
                    ? Number(c.loan_paid_amount || 0)
                    : (hasPaidPeriod ? (isDaily ? paidToday : paidInCycle) : 0);

                  const repaidFormatted = displayRepaid.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

                  return (
                    <div
                      key={c.id}
                      onClick={() => openCustomerProfile(c.id)}
                      className="p-3.5 hover:bg-purple-50/30 transition cursor-pointer flex items-center justify-between gap-3"
                    >
                      {/* Avatar & Left details */}
                      <div className="flex items-center gap-3.5 min-w-0">
                        {c.photo_url ? (
                          <img
                            src={c.photo_url}
                            alt={`${c.first_name} ${c.last_name}`}
                            className="h-12 w-12 rounded-full object-cover shrink-0 border border-slate-200 shadow-2xs"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-full bg-purple-100 text-purple-900 font-bold flex items-center justify-center text-xs shrink-0 border border-purple-200 shadow-2xs">
                            {c.first_name[0]}{c.last_name[0]}
                          </div>
                        )}

                        <div className="min-w-0 space-y-0.5">
                          <h4 className="text-sm font-bold text-slate-900 truncate">
                            {c.first_name} {c.middle_name ? `${c.middle_name} ` : ''}{c.last_name}
                          </h4>
                          <div className="text-xs font-bold text-rose-600 tracking-tight">
                            {loanFormatted}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {c.street || c.branch_name}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-emerald-600">
                              Siku {duration} {frequency !== 'DAILY' && `• ${freqLabel}`}
                            </span>
                            {isPaidOff ? (
                              <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                WAMEKAMILISHA
                              </span>
                            ) : hasPaidPeriod ? (
                              <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                {isDaily ? 'AMELIPA LEO' : 'WAMEPUNGUZA'}
                              </span>
                            ) : hasActiveLoan ? (
                              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200">
                                {isDaily ? 'HAJALIPA LEO' : 'WADAIWA'}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Right Repayment Status */}
                      <div className="text-right shrink-0">
                        <div className={`text-sm font-extrabold tracking-tight ${isAmelipa ? 'text-emerald-600' : 'text-slate-500'}`}>
                          {repaidFormatted}
                        </div>
                        <div className={`text-xs font-black tracking-wide ${isAmelipa ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isAmelipa ? 'AMELIPA' : 'HAJALIPA'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          </>
          )}

      {/* MODAL: ONGEZA MTEJA MPYA */}
      {isRegisterOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-md rounded-3xl bg-white shadow-2xl overflow-hidden my-4 border border-slate-200">
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-2">
              <h3 className="text-lg font-extrabold text-[#3b2b73]">Ongeza Mteja Mpya</h3>
              <button
                onClick={() => setIsRegisterOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="p-6 pt-2 space-y-3.5 max-h-[85vh] overflow-y-auto">
              {regError && (
                <div className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700 border border-red-200">
                  {regError}
                </div>
              )}

              {/* Duplicate check warning */}
              {duplicateMatches.length > 0 && (
                <div className="rounded-xl bg-amber-50 p-3.5 border border-amber-300 text-amber-900 text-xs space-y-1.5 animate-in fade-in">
                  <div className="flex items-center gap-2 font-bold text-amber-800">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>Tahadhari ya Wateja Wanaofanana:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {duplicateMatches.map((m: any) => (
                      <li key={m.id}>
                        <strong>{m.first_name} {m.last_name}</strong> - Simu: {m.phone} ({m.street})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Tawi la Mteja (Locked to current active branch - hakuna kuchagua tawi lingine hapa) */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="h-4 w-4 text-purple-700 shrink-0" />
                  <span className="text-xs font-bold text-purple-950 truncate">
                    Tawi: {currentBranch?.name}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-purple-800 bg-purple-200/70 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0">
                  <Lock className="h-3 w-3" /> Tawi Hili
                </span>
              </div>

              {/* 1. Majina matatu ya Mteja */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Majina matatu ya Mteja
                </label>
                <input
                  type="text"
                  required
                  placeholder="Jina kamili la Mteja"
                  value={regData.full_name}
                  onChange={(e) => setRegData({ ...regData, full_name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                />
              </div>

              {/* 2. Jina Maarufu ( Sio lazima ) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Jina Maarufu ( Sio lazima )
                </label>
                <input
                  type="text"
                  placeholder="Mfano : MAMA JUMA"
                  value={regData.nickname}
                  onChange={(e) => setRegData({ ...regData, nickname: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                />
              </div>

              {/* 3. Namba ya simu ( Muhimu ) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Namba ya simu ( Muhimu )
                </label>
                <input
                  type="tel"
                  required
                  placeholder="Namba ya Simu"
                  value={regData.phone}
                  onBlur={handlePhoneBlur}
                  onChange={(e) => setRegData({ ...regData, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                />
              </div>

              {/* 4. Je, Hii Namba ipo whatsapp ? */}
              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="checkbox"
                  id="has_whatsapp"
                  checked={regData.has_whatsapp}
                  onChange={(e) => setRegData({ ...regData, has_whatsapp: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <label htmlFor="has_whatsapp" className="text-xs font-semibold text-rose-500 cursor-pointer">
                  Je, Hii Namba ipo whatsapp ?
                </label>
              </div>

              {/* 5. Mtaa Anapois & Nyumba Namb */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <input
                    type="text"
                    required
                    placeholder="Mtaa Anapois"
                    value={regData.street}
                    onChange={(e) => setRegData({ ...regData, street: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="Nyumba Namb"
                    value={regData.house_number}
                    onChange={(e) => setRegData({ ...regData, house_number: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                  />
                </div>
              </div>

              {/* 6. Kazi ya Mteja */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Kazi ya Mteja
                </label>
                <input
                  type="text"
                  required
                  placeholder="Kazi anayofanya"
                  value={regData.occupation}
                  onChange={(e) => setRegData({ ...regData, occupation: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                />
              </div>

              {/* 7. Radio Buttons: Mwanaume / Mwanamke */}
              <div className="flex items-center gap-6 py-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                  <input
                    type="radio"
                    name="gender"
                    value="ME"
                    checked={regData.gender === 'ME'}
                    onChange={() => setRegData({ ...regData, gender: 'ME' })}
                    className="h-4 w-4 text-purple-600 focus:ring-purple-500"
                  />
                  <span>Mwanaume</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                  <input
                    type="radio"
                    name="gender"
                    value="KE"
                    checked={regData.gender === 'KE'}
                    onChange={() => setRegData({ ...regData, gender: 'KE' })}
                    className="h-4 w-4 text-purple-600 focus:ring-purple-500"
                  />
                  <span>Mwanamke</span>
                </label>
              </div>

              {/* 8. Aina ya Mkopo ( Loan Product ) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Aina ya Mkopo ( Loan Product )
                </label>
                <select
                  value={regData.product_id}
                  onChange={(e) => setRegData({ ...regData, product_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-600 bg-white"
                >
                  <option value="">- Chagua Aina ya Mkopo -</option>
                  {loanProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.duration_days} Days, {p.interest_rate}%)
                    </option>
                  ))}
                </select>
              </div>

              {/* 9. Afisa Mkopo ( Loan Officer ) */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Afisa Mkopo ( Loan Officer )
                </label>
                <select
                  value={regData.loan_officer_id}
                  onChange={(e) => setRegData({ ...regData, loan_officer_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-600 bg-white"
                >
                  <option value="">- Chagua Afisa Mkopo -</option>
                  {loanOfficers.map((off) => (
                    <option key={off.id} value={off.id}>
                      {off.full_name || off.username} ({off.role})
                    </option>
                  ))}
                </select>
              </div>

              {/* 10. Kopa Kiasi */}
              <div>
                <input
                  type="number"
                  placeholder="Kopa Kiasi"
                  value={regData.kopa_kiasi}
                  onChange={(e) => setRegData({ ...regData, kopa_kiasi: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                />
              </div>

              {/* 11. Mkataba Unaanza Rasmi Tarehe Ngapi ? */}
              <div>
                <label className="block text-xs font-medium text-purple-900 mb-1">
                  Mkataba Unaanza Rasmi Tarehe Ngapi ?
                </label>
                <input
                  type="date"
                  value={regData.start_date}
                  onChange={(e) => setRegData({ ...regData, start_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-600 bg-slate-50 font-bold"
                />
              </div>

              {/* 12. Picha ya Mteja */}
              <div>
                <label className="block text-xs font-bold text-purple-900 mb-1">
                  Picha ya Mteja
                </label>
                <div
                  onClick={() => {
                    setTempPhoto(regData.photo_url || null);
                    setPhotoSource('SELECT');
                    setIsPhotoModalOpen(true);
                  }}
                  className="w-full h-36 rounded-xl border border-dashed border-slate-300 bg-slate-100 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-200/70 transition overflow-hidden relative group"
                >
                  {regData.photo_url ? (
                    <div className="relative w-full h-full">
                      <img src={regData.photo_url} alt="Mteja" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition">
                        Bofya kubadilisha picha
                      </div>
                    </div>
                  ) : (
                    <div className="text-center text-slate-400 p-4">
                      <div className="h-10 w-10 mx-auto rounded-full bg-slate-200 flex items-center justify-center text-slate-500 mb-1">
                        <Camera className="h-5 w-5" />
                      </div>
                      <span className="text-xs font-medium text-slate-500">
                        Bofya kupiga picha au kuchagua kwenye simu
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* 13. Solid Purple Submit Button: Hifadhi */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-full bg-[#3b2b73] hover:bg-[#302161] active:scale-98 text-white font-bold text-sm shadow-md transition cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Inahifadhi...' : 'Hifadhi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PHOTO SOURCE CHOOSER & CAPTURE (Matching Image 3) */}
      {isPhotoModalOpen && (
        <div className="fixed inset-0 z-60 flex flex-col bg-slate-900/95 backdrop-blur-xs">
          {/* Top Bar with Left Arrow, Rotate, and Hifadhi */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#3b2b73] text-white shrink-0 shadow-md">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setIsPhotoModalOpen(false);
              }}
              className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleRotatePhoto}
                disabled={!tempPhoto}
                className="flex items-center gap-1.5 text-xs font-bold hover:text-purple-200 disabled:opacity-40 transition cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
                <span>Rotate</span>
              </button>

              <button
                type="button"
                onClick={handleSavePhoto}
                disabled={!tempPhoto}
                className="flex items-center gap-1.5 text-xs font-bold bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg disabled:opacity-40 transition cursor-pointer"
              >
                <Check className="h-4 w-4" />
                <span>Hifadhi</span>
              </button>
            </div>
          </div>

          {/* Modal Content */}
          <div className="flex-1 flex items-center justify-center p-4 relative">
            {photoSource === 'SELECT' && (
              <div className="w-full max-w-xs rounded-2xl bg-white shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95">
                <h4 className="text-base font-bold text-slate-800">Select source</h4>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="w-full text-left py-2.5 px-3 rounded-xl hover:bg-purple-50 text-sm font-semibold text-slate-700 flex items-center gap-3 transition cursor-pointer"
                  >
                    <Camera className="h-5 w-5 text-purple-700" />
                    <span>Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="w-full text-left py-2.5 px-3 rounded-xl hover:bg-purple-50 text-sm font-semibold text-slate-700 flex items-center gap-3 transition cursor-pointer"
                  >
                    <ImageIcon className="h-5 w-5 text-purple-700" />
                    <span>Gallery</span>
                  </button>
                </div>
              </div>
            )}

            {photoSource === 'CAMERA' && (
              <div className="flex flex-col items-center gap-4 w-full max-w-md animate-in fade-in">
                <div className="w-full h-80 rounded-2xl overflow-hidden bg-black shadow-2xl relative">
                  <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="px-6 py-2.5 rounded-full bg-purple-600 text-white font-bold text-sm shadow-lg hover:bg-purple-700 active:scale-95 transition cursor-pointer"
                  >
                    Piga Picha (Snap)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setPhotoSource('SELECT');
                    }}
                    className="px-4 py-2.5 rounded-full bg-slate-700 text-white font-semibold text-sm hover:bg-slate-600 transition cursor-pointer"
                  >
                    Rudi
                  </button>
                </div>
              </div>
            )}

            {photoSource === 'PREVIEW' && tempPhoto && (
              <div className="flex flex-col items-center justify-center max-w-md w-full animate-in fade-in">
                <img
                  src={tempPhoto}
                  alt="Preview"
                  style={{ transform: `rotate(${photoRotation}deg)` }}
                  className="max-h-[60vh] max-w-full rounded-2xl object-contain shadow-2xl transition-transform duration-200"
                />
                <button
                  type="button"
                  onClick={() => setPhotoSource('SELECT')}
                  className="mt-4 text-xs font-semibold text-purple-200 hover:text-white underline cursor-pointer"
                >
                  Badili chanzo (Camera / Gallery)
                </button>
              </div>
            )}
          </div>

          <input
            type="file"
            ref={galleryInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleGallerySelect}
          />
        </div>
      )}

      {/* MODAL: CUSTOMER PROFILE (WASIFU WA MTEJA KAMA KWENYE PICHA YA SIMU) */}
      {selectedCustomerId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
          {profileLoading ? (
            <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl">
              <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-purple-600 border-t-transparent mb-3" />
              <p className="text-xs font-bold text-slate-700">Inapakia wasifu wa mteja...</p>
            </div>
          ) : profileError ? (
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
              <AlertTriangle className="mx-auto h-10 w-10 text-rose-500 mb-2" />
              <p className="text-xs font-bold text-rose-700">{profileError}</p>
              <button
                onClick={() => setSelectedCustomerId(null)}
                className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                Funga
              </button>
            </div>
          ) : profileData && (() => {
            const activeLoan = profileData?.loans?.find((l: any) => l.status === 'ACTIVE') || profileData?.loans?.[0];
            const totalDebt = activeLoan ? Number(activeLoan.total_payable || activeLoan.principal || 0) : Number(profileData?.totals?.totalDebt || 0);
            const paidAmount = activeLoan ? Number(activeLoan.paid_amount || 0) : Number(profileData?.totals?.totalPaid || 0);
            const remainingBalance = activeLoan ? Number(activeLoan.remaining_balance || 0) : Number(profileData?.totals?.outstandingBalance || 0);

            const loanStartDate = activeLoan?.start_date 
              ? activeLoan.start_date.split('T')[0] 
              : (profileData?.created_at ? profileData.created_at.split('T')[0] : '2026-10-27');

            const loanDueDate = activeLoan?.due_date 
              ? activeLoan.due_date.split('T')[0] 
              : (activeLoan?.duration_days 
                  ? new Date(new Date(loanStartDate).getTime() + activeLoan.duration_days * 86400000).toISOString().split('T')[0] 
                  : '2026-11-26');

            let remainingDays = 0;
            if (loanDueDate) {
              try {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const due = new Date(loanDueDate);
                due.setHours(0, 0, 0, 0);
                const diffTime = due.getTime() - today.getTime();
                remainingDays = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
              } catch {
                remainingDays = 30;
              }
            } else if (activeLoan?.duration_days) {
              remainingDays = activeLoan.duration_days;
            }

            const isCleared = remainingBalance <= 0 && totalDebt > 0;
            const paidTodayProfile = Number(profileData?.paid_today || profileData?.totals?.totalPaidToday || 0);
            const paidCycleProfile = Number(profileData?.paid_in_cycle || profileData?.totals?.totalPaidInCycle || 0);
            const profileFreq = (profileData?.loan_repayment_frequency || activeLoan?.repayment_frequency || 'DAILY').toUpperCase();
            const isDailyProfile = profileFreq === 'DAILY' || profileFreq === 'KILA SIKU';
            const hasPaidPeriodProfile = isDailyProfile ? (paidTodayProfile > 0) : (paidCycleProfile > 0);
            const hasRepaid = isCleared || hasPaidPeriodProfile;
            const debtGroup = isCleared 
              ? 'WAMEKAMILISHA' 
              : (hasPaidPeriodProfile 
                  ? (isDailyProfile ? 'AMELIPA LEO (WAMEPUNGUZA)' : 'WAMEPUNGUZA DENI') 
                  : (totalDebt > 0 ? 'HAJALIPA LEO (WADAIWA)' : 'HAKUNA DENI'));
            const loanOfficerName = profileData?.loan_officer_name || profileData?.loan_officer_username || activeLoan?.approved_by || user?.username || 'moti';
            const livingPlace = profileData?.street || profileData?.house_number || 'waitume';
            const occupation = profileData?.occupation || 'Boda boda';
            const nickname = profileData?.nickname || profileData?.first_name || 'Said';
            const customerPhoto = profileData?.photo_url || '/assets/aistudio/IMG_20261027_142914_050_d5d08df0.jpg';

            const fmtAmount = (val: number | string | undefined | null) => {
              const num = Number(val || 0);
              return num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
            };

            return (
              <div className="relative w-full max-w-[420px] rounded-[32px] bg-[#ece7f9] shadow-2xl overflow-hidden my-auto max-h-[96vh] flex flex-col border border-purple-200/70 select-none">
                
                {/* TOP HEADER NAVIGATION & TABS */}
                <div className="bg-gradient-to-b from-[#cfc1f7] via-[#ded4f8] to-[#ece7f9] pt-3 px-4 pb-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => setSelectedCustomerId(null)}
                      className="p-1.5 -ml-1.5 rounded-full hover:bg-black/5 active:scale-95 text-[#2d2260] transition"
                      title="Rudi kwenye orodha"
                    >
                      <ArrowLeft className="w-6 h-6 stroke-[2.5]" />
                    </button>

                    {/* Quick navigation pills */}
                    <div className="flex items-center gap-1 bg-white/70 backdrop-blur-xs p-1 rounded-full text-[11px] font-bold text-[#34286e] shadow-2xs">
                      <button
                        onClick={() => setProfileTab('PROFILE')}
                        className={`px-2.5 py-0.5 rounded-full transition ${profileTab === 'PROFILE' ? 'bg-[#483794] text-white shadow-xs' : 'hover:bg-purple-100'}`}
                      >
                        Wasifu
                      </button>
                      <button
                        onClick={() => setProfileTab('DHAMANA')}
                        className={`px-2.5 py-0.5 rounded-full transition ${profileTab === 'DHAMANA' ? 'bg-[#483794] text-white shadow-xs' : 'hover:bg-purple-100'}`}
                      >
                        Dhamana ({profileData.collaterals?.length || 0})
                      </button>
                      <button
                        onClick={() => setProfileTab('WADHAMINI')}
                        className={`px-2.5 py-0.5 rounded-full transition ${profileTab === 'WADHAMINI' ? 'bg-[#483794] text-white shadow-xs' : 'hover:bg-purple-100'}`}
                      >
                        Wadhamini ({profileData.guarantors?.length || 0})
                      </button>
                    </div>
                  </div>

                  {/* CUSTOMER PORTRAIT AVATAR & NAME (EXACTLY MATCHING SCREENSHOT) */}
                  {profileTab === 'PROFILE' && (
                    <div className="pt-1 pb-1 text-center">
                      <div className="relative mx-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-white shadow-md overflow-hidden bg-purple-200">
                        <img
                          src={customerPhoto}
                          alt={`${profileData.first_name} ${profileData.last_name}`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                        <div className="absolute inset-0 -z-10 bg-gradient-to-tr from-purple-700 to-indigo-600 text-white font-black text-2xl flex items-center justify-center">
                          {profileData.first_name?.[0]}{profileData.last_name?.[0]}
                        </div>
                      </div>

                      {/* Customer Full Name: Bold Uppercase */}
                      <h2 className="text-center font-extrabold text-[#2a1f59] text-base sm:text-lg tracking-wide uppercase mt-2.5 px-2">
                        {profileData.first_name} {profileData.middle_name ? `${profileData.middle_name} ` : ''}{profileData.last_name}
                      </h2>

                      {/* Customer Nickname: Medium Subtitle */}
                      <p className="text-center text-xs sm:text-sm font-semibold text-[#5a4e8c] mt-0.5">
                        {nickname}
                      </p>
                    </div>
                  )}
                </div>

                {/* MAIN BODY: VIEW SWITCHER */}
                <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-3">
                  
                  {/* TAB 1: WASIFU MKUU (SCREENSHOT UI) */}
                  {profileTab === 'PROFILE' && (
                    <div className="space-y-3">
                      
                      {/* 3-Column Financial Card (White container with Deni Kamili, Kilicholipwa, Baki Deni) */}
                      <div className="rounded-2xl bg-white p-3.5 shadow-xs border border-purple-100/80">
                        <div className="grid grid-cols-3 text-center divide-x divide-slate-100">
                          <div className="px-1">
                            <div className="text-xs sm:text-[15px] font-black text-[#281f57] tracking-tight">
                              {fmtAmount(totalDebt)}
                            </div>
                            <div className="text-[10px] sm:text-[11px] font-medium text-slate-400 mt-0.5">
                              Deni Kamili
                            </div>
                          </div>

                          <div className="px-1">
                            <div className={`text-xs sm:text-[15px] font-black tracking-tight ${hasRepaid ? 'text-emerald-600' : 'text-[#281f57]'}`}>
                              {fmtAmount(paidAmount)}
                            </div>
                            <div className="text-[10px] sm:text-[11px] font-medium text-slate-400 mt-0.5">
                              Kilicholipwa
                            </div>
                          </div>

                          <div className="px-1">
                            <div className={`text-xs sm:text-[15px] font-black tracking-tight ${isCleared ? 'text-emerald-600' : 'text-[#281f57]'}`}>
                              {fmtAmount(remainingBalance)}
                            </div>
                            <div className="text-[10px] sm:text-[11px] font-medium text-slate-400 mt-0.5">
                              Baki Deni
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Alternating Information Rows (7 items from screenshot) */}
                      <div className="rounded-xl overflow-hidden bg-white/70 border border-purple-100/90 shadow-2xs divide-y divide-purple-50 text-xs">
                        {/* 1. Anapoishi */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-[#fbfaff]">
                          <span className="font-normal text-slate-500">Anapoishi</span>
                          <span className="font-bold text-[#2d2260]">{livingPlace}</span>
                        </div>

                        {/* 2. Kazi yake */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                          <span className="font-normal text-slate-500">Kazi yake</span>
                          <span className="font-bold text-[#2d2260]">{occupation}</span>
                        </div>

                        {/* 3. Kundi la deni */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-[#fbfaff]">
                          <span className="font-normal text-slate-500">Kundi la deni</span>
                          <span className={`font-extrabold uppercase tracking-wide ${hasRepaid || isCleared ? 'text-emerald-600' : 'text-[#ea5d5d]'}`}>
                            {debtGroup}
                          </span>
                        </div>

                        {/* 4. Tarehe ya Kukopa */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                          <span className="font-normal text-slate-500">Tarehe ya Kukopa</span>
                          <span className="font-bold text-[#2d2260]">{loanStartDate}</span>
                        </div>

                        {/* 5. Mwisho wa malipo */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-[#fbfaff]">
                          <span className="font-normal text-slate-500">Mwisho wa malipo</span>
                          <span className="font-bold text-[#2d2260]">{loanDueDate}</span>
                        </div>

                        {/* 6. Baki Siku */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-white">
                          <span className="font-normal text-slate-500">Baki Siku</span>
                          <span className="font-extrabold text-[#ea5d5d]">{remainingDays}</span>
                        </div>

                        {/* 7. Afis Mkopo */}
                        <div className="flex items-center justify-between px-4 py-2.5 bg-[#fbfaff]">
                          <span className="font-normal text-slate-500">Afis Mkopo</span>
                          <span className="font-bold text-[#2d2260]">{loanOfficerName}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: DHAMANA (COLLATERALS) */}
                  {profileTab === 'DHAMANA' && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-sm text-[#2a1f59] flex items-center gap-1.5">
                          <Shield className="h-4 w-4 text-purple-700" />
                          Dhamana Zilizorekodiwa
                        </h4>
                        <button
                          onClick={() => setIsAddCollateralOpen(true)}
                          className="px-3 py-1 rounded-lg bg-[#483794] text-white text-xs font-bold hover:bg-purple-800 transition shadow-2xs"
                        >
                          + Weka Dhamana
                        </button>
                      </div>

                      {profileData.collaterals?.length === 0 ? (
                        <div className="rounded-2xl bg-white p-6 text-center border border-purple-100 text-xs text-slate-400">
                          Hakuna dhamana iliyowekwa bado kwa mteja huyu.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {profileData.collaterals.map((c: any) => (
                            <div key={c.id} className="rounded-xl bg-white p-3.5 border border-purple-100 shadow-2xs text-xs space-y-1">
                              <div className="flex justify-between items-center font-bold text-slate-900">
                                <span>{c.name}</span>
                                <span className="text-purple-800 font-mono font-extrabold">TZS {Number(c.estimated_value).toLocaleString()}</span>
                              </div>
                              {c.description && <p className="text-slate-500 text-[11px]">{c.description}</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: WADHAMINI (GUARANTORS) */}
                  {profileTab === 'WADHAMINI' && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-sm text-[#2a1f59] flex items-center gap-1.5">
                          <UserCheck className="h-4 w-4 text-purple-700" />
                          Wadhamini wa Mteja
                        </h4>
                        <button
                          onClick={() => setIsAddGuarantorOpen(true)}
                          className="px-3 py-1 rounded-lg bg-[#483794] text-white text-xs font-bold hover:bg-purple-800 transition shadow-2xs"
                        >
                          + Weka Mdhamini
                        </button>
                      </div>

                      {profileData.guarantors?.length === 0 ? (
                        <div className="rounded-2xl bg-white p-6 text-center border border-purple-100 text-xs text-slate-400">
                          Hakuna mdhamini aliyerekodiwa bado kwa mteja huyu.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {profileData.guarantors.map((g: any) => (
                            <div key={g.id} className="rounded-xl bg-white p-3.5 border border-purple-100 shadow-2xs text-xs space-y-1">
                              <div className="flex justify-between items-center font-bold text-slate-900">
                                <span>{g.full_name} ({g.relationship || 'Mdhamini'})</span>
                                <a href={`tel:${g.phone}`} className="text-purple-700 font-mono underline">{g.phone}</a>
                              </div>
                              <p className="text-slate-500 text-[11px]">
                                {g.occupation || 'Kazi haikuelezwa'} • {g.street || ''} {g.district || ''}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: MIAMALA NA MIKOPO (TRANSACTIONS) */}
                  {profileTab === 'MIAMALA' && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-sm text-[#2a1f59] flex items-center gap-1.5">
                          <FileText className="h-4 w-4 text-purple-700" />
                          Miamala na Historia ya Marejesho
                        </h4>
                        <button
                          onClick={() => setProfileTab('PROFILE')}
                          className="text-xs font-bold text-purple-700 hover:underline"
                        >
                          ← Rudi Wasifu
                        </button>
                      </div>

                      {/* Repayments History */}
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold text-slate-600 uppercase">Marejesho Yaliyopokelewa</span>
                        {profileData.repayments?.length === 0 ? (
                          <div className="rounded-xl bg-white p-4 text-center border border-purple-100 text-xs text-slate-400">
                            Hakuna marejesho yaliyofanyika bado.
                          </div>
                        ) : (
                          <div className="divide-y divide-purple-50 rounded-xl bg-white border border-purple-100 overflow-hidden text-xs">
                            {profileData.repayments.map((r: any) => (
                              <div key={r.id} className="p-3 flex justify-between items-center">
                                <div>
                                  <span className="font-mono font-bold text-[#2e2360]">{r.receipt_no}</span>
                                  <span className="text-slate-400 ml-2">{new Date(r.created_at).toLocaleDateString('sw-TZ')}</span>
                                  <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-medium">{r.payment_method}</span>
                                </div>
                                <div className="font-mono font-black text-emerald-700 text-xs">
                                  TZS {Number(r.amount).toLocaleString()}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Loans History */}
                      <div className="space-y-2 pt-2">
                        <span className="text-[11px] font-bold text-slate-600 uppercase">Mikopo Yote ya Mteja</span>
                        {profileData.loans?.map((loan: any) => (
                          <div key={loan.id} className="rounded-xl bg-white p-3 border border-purple-100 text-xs space-y-1">
                            <div className="flex justify-between items-center font-bold">
                              <span className="font-mono text-[#2e2360]">{loan.reference_no}</span>
                              <span className={`px-2 py-0.5 rounded text-[10px] ${loan.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                                {loan.status}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 pt-1 text-[11px] text-slate-600">
                              <div>Mkopo: <span className="font-mono font-bold text-slate-900">TZS {Number(loan.principal).toLocaleString()}</span></div>
                              <div>Kulipwa: <span className="font-mono font-bold text-slate-900">TZS {Number(loan.total_payable).toLocaleString()}</span></div>
                              <div>Baki: <span className="font-mono font-bold text-rose-600">TZS {Number(loan.remaining_balance).toLocaleString()}</span></div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>

                {/* BOTTOM ACTION BAR (EXACT 2x2 GRID IN DEEP ROYAL PURPLE CONTAINER) */}
                <div className="mt-auto bg-[#4a3994] text-white p-3 sm:p-4 rounded-b-[32px] shrink-0 shadow-lg">
                  <div className="grid grid-cols-2 gap-2.5">
                    
                    {/* Top-Left: + Lipa */}
                    <button
                      type="button"
                      onClick={handleOpenQuickRepay}
                      className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition text-white font-bold text-xs sm:text-sm shadow-2xs"
                    >
                      <span className="text-lg leading-none font-black">+</span>
                      <span>Lipa</span>
                    </button>

                    {/* Top-Right: 📰 Miamala */}
                    <button
                      type="button"
                      onClick={() => setProfileTab(profileTab === 'MIAMALA' ? 'PROFILE' : 'MIAMALA')}
                      className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl transition text-white font-bold text-xs sm:text-sm shadow-2xs ${
                        profileTab === 'MIAMALA' ? 'bg-white/25 ring-2 ring-white/30' : 'bg-white/10 hover:bg-white/20 active:scale-95'
                      }`}
                    >
                      <FileText className="w-4 h-4 text-purple-200" />
                      <span>Miamala</span>
                    </button>

                    {/* Bottom-Left: 📞 Simu */}
                    <a
                      href={`tel:${profileData.phone}`}
                      className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition text-white font-bold text-xs sm:text-sm shadow-2xs text-center"
                    >
                      <Phone className="w-4 h-4 text-purple-200" />
                      <span>Simu</span>
                    </a>

                    {/* Bottom-Right: 💬 Ujumbe */}
                    <button
                      type="button"
                      onClick={handleOpenQuickMessage}
                      className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition text-white font-bold text-xs sm:text-sm shadow-2xs"
                    >
                      <MessageSquare className="w-4 h-4 text-purple-200" />
                      <span>Ujumbe</span>
                    </button>

                  </div>
                </div>

              </div>
            );
          })()}
        </div>
      )}

      {/* MODAL: QUICK REPAYMENT (+ Lipa from Profile) */}
      {isQuickRepayOpen && profileData && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-purple-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-base text-[#2e2360]">Weka Marejesho (+ Lipa)</h3>
                <p className="text-xs text-slate-500">{profileData.first_name} {profileData.last_name}</p>
              </div>
              <button
                onClick={() => setIsQuickRepayOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {quickRepayError && (
              <div className="mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {quickRepayError}
              </div>
            )}

            <form onSubmit={handleQuickRepaySubmit} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kiasi cha Kulipa (TZS) *</label>
                <input
                  type="number"
                  required
                  min="100"
                  step="100"
                  value={quickRepayAmount}
                  onChange={(e) => setQuickRepayAmount(e.target.value)}
                  placeholder="Mfano: 15000"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold font-mono text-slate-800 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Njia ya Malipo *</label>
                <select
                  value={quickRepayMethod}
                  onChange={(e) => setQuickRepayMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-purple-600"
                >
                  <option value="CASH">Pesa Taslimu (Cash)</option>
                  <option value="M-PESA">Vodacom M-Pesa</option>
                  <option value="TIGO PESA">Tigo Pesa</option>
                  <option value="AIRTEL MONEY">Airtel Money</option>
                  <option value="HALOPESA">Halopesa</option>
                  <option value="BANK">Benki (Bank Deposit)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Maelezo / Namba ya Risiti</label>
                <input
                  type="text"
                  value={quickRepayNotes}
                  onChange={(e) => setQuickRepayNotes(e.target.value)}
                  placeholder="Kumbukumbu au namba ya muamala"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsQuickRepayOpen(false)}
                  className="flex-1 rounded-xl bg-slate-100 hover:bg-slate-200 py-2.5 text-xs font-bold text-slate-700 transition"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  disabled={quickRepaySubmitting}
                  className="flex-1 rounded-xl bg-[#483794] hover:bg-purple-800 py-2.5 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  {quickRepaySubmitting ? 'Inarekodi...' : 'Kamilisha Malipo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: QUICK MESSAGE (Ujumbe from Profile) */}
      {isQuickMessageOpen && profileData && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-purple-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-extrabold text-base text-[#2e2360]">Tuma Ujumbe kwa Mteja</h3>
                <p className="text-xs text-slate-500">{profileData.first_name} ({profileData.phone})</p>
              </div>
              <button
                onClick={() => setIsQuickMessageOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ujumbe:</label>
                <textarea
                  rows={4}
                  value={quickMessageText}
                  onChange={(e) => setQuickMessageText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-800 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {/* Send via WhatsApp */}
                <button
                  type="button"
                  onClick={() => {
                    const phoneClean = profileData.phone.replace(/\D/g, '');
                    const waNum = phoneClean.startsWith('0') ? '255' + phoneClean.slice(1) : phoneClean;
                    window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(quickMessageText)}`, '_blank');
                    setIsQuickMessageOpen(false);
                  }}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  WhatsApp
                </button>

                {/* Send via SMS */}
                <a
                  href={`sms:${profileData.phone}?body=${encodeURIComponent(quickMessageText)}`}
                  onClick={() => setIsQuickMessageOpen(false)}
                  className="rounded-xl bg-[#483794] hover:bg-purple-800 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 transition text-center"
                >
                  <Phone className="w-3.5 h-3.5" />
                  SMS ya Simu
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD COLLATERAL */}
      {isAddCollateralOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 mb-4">Weka Dhamana ya Mteja</h3>
            <form onSubmit={handleAddCollateral} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Dhamana *</label>
                <input
                  type="text"
                  required
                  value={colData.name}
                  onChange={(e) => setColData({ ...colData, name: e.target.value })}
                  placeholder="Mfano: Pikipiki Boxer MC892DFG"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Thamani Inayokadiriwa (TZS) *</label>
                <input
                  type="number"
                  required
                  value={colData.estimated_value}
                  onChange={(e) => setColData({ ...colData, estimated_value: e.target.value })}
                  placeholder="1800000"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Maelezo ya Ziada</label>
                <textarea
                  value={colData.description}
                  onChange={(e) => setColData({ ...colData, description: e.target.value })}
                  placeholder="Rangi nyekundu, kadi ipo ofisini..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  rows={2}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddCollateralOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800"
                >
                  Hifadhi Dhamana
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD GUARANTOR */}
      {isAddGuarantorOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 mb-4">Weka Mdhamini Mpya</h3>
            <form onSubmit={handleAddGuarantor} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jina Kamili *</label>
                <input
                  type="text"
                  required
                  value={guaData.full_name}
                  onChange={(e) => setGuaData({ ...guaData, full_name: e.target.value })}
                  placeholder="Mfano: Juma Salum Mbwana"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Simu *</label>
                  <input
                    type="tel"
                    required
                    value={guaData.phone}
                    onChange={(e) => setGuaData({ ...guaData, phone: e.target.value })}
                    placeholder="07XXXXXXXX"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Uhusiano *</label>
                  <input
                    type="text"
                    required
                    value={guaData.relationship}
                    onChange={(e) => setGuaData({ ...guaData, relationship: e.target.value })}
                    placeholder="Kaka / Mke / Mzazi"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mtaa</label>
                  <input
                    type="text"
                    value={guaData.street}
                    onChange={(e) => setGuaData({ ...guaData, street: e.target.value })}
                    placeholder="Kariakoo"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kazi</label>
                  <input
                    type="text"
                    value={guaData.occupation}
                    onChange={(e) => setGuaData({ ...guaData, occupation: e.target.value })}
                    placeholder="Mfanyabiashara"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddGuarantorOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Ghairi
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-800"
                >
                  Hifadhi Mdhamini
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

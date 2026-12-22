import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase.ts';
import { User, Branch, Company } from '../types.ts';
import { api, resolveSignedInUser } from '../api.ts';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  branches: Branch[];
  currentBranchId: string;
  setCurrentBranchId: (id: string) => void;
  companies: Company[];
  selectedCompanyId: string | null;
  setSelectedCompanyId: (id: string | null) => void;
  selectedCompany: Company | null;
  refreshCompanies: () => Promise<void>;
  refreshBranches: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, fullName?: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  checkEmailVerifiedAndContinue: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  retryAuthResolution: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  reminderMessage: string | null;
  clearReminder: () => void;
  unlinkedEmail: string | null;
  unverifiedEmail: string | null;
  authError: string | null;
  authNotice: string | null;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapFirebaseAuthError(err: any, fallback: string): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Dirisha la kuingia kwa Google lilifungwa kabla ya kukamilika. Tafadhali jaribu tena.';
    case 'auth/popup-blocked':
      return 'Kivinjari kimezuia dirisha la Google. Tafadhali ruhusu pop-ups na ujaribu tena.';
    case 'auth/invalid-email':
      return 'Barua pepe uliyoingiza si sahihi.';
    case 'auth/user-disabled':
      return 'Akaunti hii imefungwa. Wasiliana na msimamizi wako.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Barua pepe au nenosiri si sahihi. Kama bado hujaweka nenosiri, chagua "Jisajili / Unda Nenosiri" kwanza.';
    case 'auth/email-already-in-use':
      return 'Barua pepe hii tayari ina akaunti. Chagua "Ingia" badala ya kufungua akaunti mpya.';
    case 'auth/weak-password':
      return 'Nenosiri lazima liwe na angalau herufi 6.';
    case 'auth/too-many-requests':
      return 'Majaribio mengi sana kwa muda mfupi. Subiri dakika chache kisha jaribu tena.';
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'Kuingia kwa Barua pepe na Nenosiri bado hakujawashwa kwenye Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/network-request-failed':
      return 'Tatizo la mtandao. Hakikisha una intaneti kisha ujaribu tena.';
    case 'auth/unauthorized-domain':
      return 'Kikoa hiki hakijaidhinishwa kwenye Firebase Auth. Wasiliana na msimamizi.';
    default:
      return `${fallback}${code ? ` (${code})` : ''}`;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyIdState] = useState<string | null>(() => {
    return localStorage.getItem('microfinance_selected_company') || null;
  });
  const [currentBranchId, setCurrentBranchIdState] = useState<string>(() => {
    return localStorage.getItem('microfinance_current_branch') || '';
  });
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);
  const [unlinkedEmail, setUnlinkedEmail] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const setCurrentBranchId = (id: string) => {
    setCurrentBranchIdState(id);
    if (id) {
      localStorage.setItem('microfinance_current_branch', id);
    } else {
      localStorage.removeItem('microfinance_current_branch');
    }
  };

  const setSelectedCompanyId = (id: string | null) => {
    setSelectedCompanyIdState(id);
    if (id) {
      localStorage.setItem('microfinance_selected_company', id);
    } else {
      localStorage.removeItem('microfinance_selected_company');
    }
  };

  const fetchCompanies = async () => {
    try {
      const cList = await api.getCompanies();
      setCompanies(cList);
    } catch (err) {
      console.error('Failed to fetch companies:', err);
    }
  };

  const fetchBranches = async (userData?: User) => {
    try {
      const bList = await api.getBranches();
      setBranches(bList);
      if (bList.length > 0) {
        const storedBranch = localStorage.getItem('microfinance_current_branch') || '';
        const currentExists = bList.some(b => b.id === storedBranch);
        if (bList.length === 1) {
          setCurrentBranchId(bList[0].id);
        } else if (storedBranch && !currentExists) {
          setCurrentBranchId('');
        } else if (
          userData &&
          userData.role !== 'COMPANY_ADMIN' &&
          !userData.can_see_all_branches &&
          userData.branch_ids?.length === 1
        ) {
          setCurrentBranchId(userData.branch_ids[0]);
        }
      }
    } catch (err) {
      console.error('Failed to fetch branches:', err);
    }
  };

  const refreshCompanies = async () => {
    await fetchCompanies();
  };

  const refreshBranches = async () => {
    await fetchBranches(user || undefined);
  };

  const hydrateUserSession = useCallback(async () => {
    setAuthError(null);
    setUnlinkedEmail(null);
    setUnverifiedEmail(null);
    if (!auth.currentUser) {
      setUser(null);
      setBranches([]);
      setCompanies([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await resolveSignedInUser();
      if (res.status === 'OK' && res.user) {
        setUser(res.user);
        setUnlinkedEmail(null);
        setUnverifiedEmail(null);
        setAuthNotice(null);
        await Promise.all([fetchBranches(res.user), fetchCompanies()]);
        if (res.reminderMessage) {
          setReminderMessage(res.reminderMessage);
          setTimeout(() => setReminderMessage(null), 5000);
        }
      } else if (res.status === 'UNVERIFIED_EMAIL') {
        setUser(null);
        setUnverifiedEmail(res.email || auth.currentUser.email || '');
      } else if (res.status === 'UNLINKED') {
        setUser(null);
        setUnlinkedEmail(res.email || auth.currentUser.email || '');
      } else if (res.status === 'INACTIVE') {
        setUser(null);
        setAuthError('Akaunti yako imesimamishwa. Wasiliana na Msimamizi wa Kampuni yako.');
      } else {
        setUser(null);
      }
    } catch (err: any) {
      console.error('Auth resolution error:', err);
      let friendlyMsg = err?.message || 'Imeshindikana kuthibitisha akaunti yako. Tafadhali jaribu tena.';
      if (typeof friendlyMsg === 'string' && friendlyMsg.startsWith('{')) {
        try {
          const parsed = JSON.parse(friendlyMsg);
          const rawErr = String(parsed?.error || '');
          if (rawErr.includes('offline') || rawErr.includes('unavailable') || rawErr.includes('reach Cloud Firestore')) {
            friendlyMsg = 'Imeshindikana kuunganisha na seva ya Firebase. Hakikisha una intaneti nzuri kisha ujaribu tena.';
          } else if (rawErr.includes('permission') || rawErr.includes('PERMISSION_DENIED')) {
            friendlyMsg = 'Ruhusa ya kusoma taarifa za akaunti imekataliwa. Tafadhali jaribu kutoka na kuingia tena.';
          } else {
            friendlyMsg = 'Kuna hitilafu ya muda kwenye muunganisho wa mfumo. Tafadhali jaribu tena.';
          }
        } catch {
          // Keep original string if not JSON
        }
      }
      setAuthError(friendlyMsg);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setBranches([]);
        setCompanies([]);
        setUnlinkedEmail(null);
        setUnverifiedEmail(null);
        setLoading(false);
        return;
      }
      await hydrateUserSession();
    });
    return () => unsub();
  }, [hydrateUserSession]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setUnlinkedEmail(null);
    setUnverifiedEmail(null);
    try {
      const prevUid = auth.currentUser?.uid || null;
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && cred.user.uid === prevUid) {
        await hydrateUserSession();
      }
    } catch (err: any) {
      console.error('Google sign-in error:', err?.code, err);
      setAuthError(mapFirebaseAuthError(err, 'Kuingia kwa Google kumeshindikana'));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setUnlinkedEmail(null);
    setUnverifiedEmail(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Tafadhali jaza barua pepe na nenosiri.');
      return;
    }
    try {
      const prevUid = auth.currentUser?.uid || null;
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (cred.user && !cred.user.emailVerified) {
        try {
          await sendEmailVerification(cred.user);
          setAuthNotice(`Kiungo cha uthibitisho kimetumwa kwenda ${cleanEmail}.`);
        } catch {
          // Ignore rate limit if already sent recently
        }
      }
      if (cred.user && cred.user.uid === prevUid) {
        await hydrateUserSession();
      }
    } catch (err: any) {
      console.error('Email sign-in error:', err?.code, err);
      setAuthError(mapFirebaseAuthError(err, 'Kuingia kumeshindikana'));
    }
  };

  const registerWithEmail = async (email: string, password: string, fullName?: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setUnlinkedEmail(null);
    setUnverifiedEmail(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Tafadhali jaza barua pepe na nenosiri.');
      return;
    }
    if (password.length < 6) {
      setAuthError('Nenosiri lazima liwe na angalau herufi 6.');
      return;
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (fullName?.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 120) }).catch(() => {});
      }
      await sendEmailVerification(cred.user);
      setAuthNotice(`Akaunti imeundwa! Tumetuma kiungo cha uthibitisho kwenye ${cleanEmail}.`);
    } catch (err: any) {
      console.error('Email registration error:', err?.code, err);
      setAuthError(mapFirebaseAuthError(err, 'Usajili umeshindikana'));
    }
  };

  const resendVerificationEmail = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (!auth.currentUser) {
      setAuthError('Hakuna akaunti iliyoingia sasa hivi.');
      return;
    }
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice(`Kiungo kipya cha uthibitisho kimetumwa kwenda ${auth.currentUser.email}. Angalia Inbox au Spam.`);
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err, 'Imeshindikana kutuma barua pepe ya uthibitisho'));
    }
  };

  const checkEmailVerifiedAndContinue = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (!auth.currentUser) {
      setAuthError('Tafadhali ingia tena.');
      return;
    }
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (!auth.currentUser.emailVerified) {
        setAuthError('Barua pepe bado haijathibitishwa. Fungua kiungo tulichokutumia kwenye email kisha ujaribu tena.');
        return;
      }
      await hydrateUserSession();
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err, 'Imeshindikana kukagua uthibitisho'));
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    setAuthNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Tafadhali andika barua pepe sahihi kwanza ili tukutumie kiungo cha kubadili nenosiri.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthNotice(`Tumetuma maelekezo ya kuweka nenosiri jipya kwenda ${cleanEmail}. Angalia Inbox au Spam.`);
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err, 'Imeshindikana kutuma maelekezo ya nenosiri'));
    }
  };

  const retryAuthResolution = async () => {
    await hydrateUserSession();
  };

  const refreshUser = async () => {
    await hydrateUserSession();
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out error:', err);
    }
    setUser(null);
    setBranches([]);
    setCompanies([]);
    setCurrentBranchId('');
    setSelectedCompanyId(null);
    setUnlinkedEmail(null);
    setUnverifiedEmail(null);
    setAuthError(null);
    setAuthNotice(null);
  };

  const clearReminder = () => {
    setReminderMessage(null);
  };

  const selectedCompany =
    companies.find(c => c.id === selectedCompanyId) ||
    (user?.company_id ? companies.find(c => c.id === user.company_id) : null) ||
    null;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        branches,
        currentBranchId,
        setCurrentBranchId,
        companies,
        selectedCompanyId,
        setSelectedCompanyId,
        selectedCompany,
        refreshCompanies,
        refreshBranches,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        checkEmailVerifiedAndContinue,
        sendPasswordReset,
        retryAuthResolution,
        logout,
        refreshUser,
        reminderMessage,
        clearReminder,
        unlinkedEmail,
        unverifiedEmail,
        authError,
        authNotice,
        clearAuthMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

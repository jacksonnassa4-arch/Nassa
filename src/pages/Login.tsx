import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  LogOut,
  MailCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  UserPlus,
  LogIn,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const Login: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    checkEmailVerifiedAndContinue,
    sendPasswordReset,
    logout,
    retryAuthResolution,
    unlinkedEmail,
    unverifiedEmail,
    authError,
    authNotice,
    clearAuthMessages,
  } = useAuth();

  const [mode, setMode] = useState<'SIGN_IN' | 'SIGN_UP'>('SIGN_IN');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const displayedError = localError || authError;

  const switchMode = (nextMode: 'SIGN_IN' | 'SIGN_UP') => {
    setMode(nextMode);
    setLocalError(null);
    clearAuthMessages();
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthMessages();

    if (mode === 'SIGN_UP') {
      if (password !== confirmPassword) {
        setLocalError('Nenosiri na uthibitisho wake havifanani.');
        return;
      }
      setSubmitting(true);
      try {
        await registerWithEmail(email, password, fullName);
      } finally {
        setSubmitting(false);
      }
    } else {
      setSubmitting(true);
      try {
        await signInWithEmail(email, password);
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handlePasswordReset = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await retryAuthResolution();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerified = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await checkEmailVerifiedAndContinue();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-gradient-to-br from-purple-900 via-purple-800 to-indigo-950 p-4 sm:p-6">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-purple-900 shadow-xl font-extrabold text-2xl tracking-tighter ring-4 ring-purple-400/30">
            MF
          </div>
          <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Microfinance
          </h1>
          <p className="mt-1.5 text-sm text-purple-200">
            Mfumo wa Usimamizi wa Mikopo na Fedha Mtandaoni
          </p>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl bg-white p-6 sm:p-8 shadow-2xl ring-1 ring-black/5">
          {unverifiedEmail ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-2xl bg-indigo-50 border border-indigo-200 p-4 text-indigo-950">
                <MailCheck className="h-6 w-6 shrink-0 text-indigo-600 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed">
                  <h2 className="text-sm font-extrabold text-indigo-950">
                    Thibitisha Barua Pepe Yako
                  </h2>
                  <p>
                    Tumetuma kiungo cha uthibitisho kwenda{' '}
                    <strong className="font-mono">{unverifiedEmail}</strong>.
                  </p>
                  <p className="text-indigo-800 font-semibold pt-1">
                    Fungua barua pepe yako (angalia pia folda ya Spam), bonyeza kiungo hicho, kisha ubofye kitufe cha bluu hapo chini kuendelea.
                  </p>
                </div>
              </div>

              {displayedError && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 p-3.5 text-xs text-red-700 border border-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{displayedError}</span>
                </div>
              )}

              {authNotice && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50 p-3.5 text-xs text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  <span>{authNotice}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCheckVerified}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-700 py-3 px-4 text-sm font-bold text-white shadow-md hover:bg-purple-800 transition disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${submitting ? 'animate-spin' : ''}`} />
                  <span>Nimeshathibitisha Barua Pepe (Endelea)</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResendVerification}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-200 bg-purple-50 py-2.5 px-4 text-xs font-bold text-purple-900 hover:bg-purple-100 transition disabled:opacity-50 cursor-pointer"
                >
                  <Mail className="h-4 w-4" />
                  <span>Tuma Tena Barua Pepe ya Uthibitisho</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Rudi / Badili Akaunti</span>
                </button>
              </div>
            </div>
          ) : unlinkedEmail ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-900">
                <MailCheck className="h-6 w-6 shrink-0 text-amber-600 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed">
                  <h2 className="text-sm font-extrabold text-amber-950">
                    Akaunti Bado Haijaunganishwa na Kampuni
                  </h2>
                  <p>
                    Umeingia kwa barua pepe ya <strong className="font-mono">{unlinkedEmail}</strong>, lakini
                    barua pepe hii bado haijasajiliwa na Msimamizi wa Kampuni yako au Msimamizi Mkuu.
                  </p>
                  <p className="text-amber-800 font-semibold pt-1">
                    Mwombe msimamizi wako akuongeze kwenye orodha ya Watumishi au Kampuni akitumia barua pepe hii.
                  </p>
                </div>
              </div>

              {displayedError && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 p-3.5 text-xs text-red-700 border border-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{displayedError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRetry}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-700 py-3 px-4 text-sm font-bold text-white shadow-md hover:bg-purple-800 transition disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${submitting ? 'animate-spin' : ''}`} />
                  <span>Angalia Tena (Nimeshasajiliwa)</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Badili Akaunti</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Kuingia Kwenye Mfumo</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Ingia kwa Barua pepe na Nenosiri lako au tumia akaunti ya Google.
                </p>
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => switchMode('SIGN_IN')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition cursor-pointer ${
                    mode === 'SIGN_IN'
                      ? 'bg-white text-purple-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Ingia</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('SIGN_UP')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition cursor-pointer ${
                    mode === 'SIGN_UP'
                      ? 'bg-white text-purple-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Unda Nenosiri</span>
                </button>
              </div>

              {displayedError && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 p-3.5 text-xs text-red-700 border border-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{displayedError}</span>
                </div>
              )}

              {authNotice && (
                <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50 p-3.5 text-xs text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  <span>{authNotice}</span>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                {mode === 'SIGN_UP' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Jina Kamili
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder="Mfano: Jackson Nassa"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Barua Pepe (Email)
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="jacksonnassa4@gmail.com"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Neno la Siri (Password)
                    </label>
                    {mode === 'SIGN_IN' && (
                      <button
                        type="button"
                        onClick={handlePasswordReset}
                        disabled={submitting}
                        className="text-[11px] font-bold text-purple-700 hover:text-purple-900 cursor-pointer"
                      >
                        Umesahau nenosiri?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'SIGN_UP' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Angalau herufi 6"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(s => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={showPassword ? 'Ficha nenosiri' : 'Onyesha nenosiri'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'SIGN_UP' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Thibitisha Neno la Siri
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                        placeholder="Rudia nenosiri"
                        className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-600 focus:outline-hidden focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-purple-800 py-3 px-4 text-sm font-bold text-white shadow-md hover:bg-purple-900 focus:outline-hidden focus:ring-2 focus:ring-purple-600 active:scale-98 transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : null}
                  <span>
                    {mode === 'SIGN_UP'
                      ? 'Sajili & Tuma Kiungo cha Uthibitisho'
                      : 'Ingia kwa Barua Pepe'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  au
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-white py-3 px-4 text-sm font-bold text-slate-800 shadow-xs hover:bg-slate-50 hover:border-purple-400 focus:outline-hidden focus:ring-2 focus:ring-purple-600 active:scale-98 transition disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.23 1.15-3.25 0-6.01-2.19-7-5.15H.98v3.14C3 21.14 7.18 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5 13.99c-.25-.72-.39-1.49-.39-2.29s.14-1.57.39-2.29V6.27H.98A11.96 11.96 0 0 0 0 11.7c0 1.93.46 3.76 1.28 5.43l3.72-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.18 0 3 2.86.98 7.01l3.72 3.14c.99-2.96 3.75-5.39 7.3-5.39Z"
                  />
                </svg>
                <span>Ingia kwa Akaunti ya Google</span>
              </button>

              <div className="rounded-2xl bg-purple-50/70 border border-purple-100 p-3.5 text-[11px] text-purple-900 space-y-1">
                <p className="font-bold">Kwa Mara ya Kwanza (Nenosiri):</p>
                <p className="text-purple-800/90 leading-relaxed">
                  Chagua <strong>Unda Nenosiri</strong>, ingiza barua pepe yako (mfano{' '}
                  <span className="font-mono font-bold">jacksonnassa4@gmail.com</span>) na nenosiri jipya, kisha thibitisha kupitia kiungo kitakachotumwa kwenye email yako.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Security Notice */}
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-purple-300">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Data zote zinalindwa mtandaoni kwa usalama wa Firebase Cloud.</span>
        </div>
      </div>
    </div>
  );
};

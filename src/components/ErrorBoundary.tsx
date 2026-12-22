import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Hitilafu isiyotarajiwa imetokea.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isQuotaError =
      this.state.errorMessage.includes('Quota exceeded') ||
      this.state.errorMessage.includes('Free daily');

    const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full rounded-3xl bg-white p-7 border border-rose-200 shadow-xl text-center space-y-4">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">
            {isQuotaError ? 'Kikomo cha Matumizi ya Bure Kimefikiwa' : 'Hitilafu Imetokea Kwenye Mfumo'}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed break-words">
            {isQuotaError
              ? 'Kikomo cha bure cha siku cha Firestore kimefikiwa. Kitarejea kesho (saa sita usiku Pacific), au unaweza kuboresha kifurushi chako kwenye Firebase Console.'
              : this.state.errorMessage}
          </p>
          {isQuotaError && (
            <a
              href={upgradeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-xs font-bold text-purple-700 underline"
            >
              Fungua Firebase Console
            </a>
          )}
          <button
            onClick={() => window.location.reload()}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-purple-800 hover:bg-purple-900 text-white py-3 px-4 text-xs font-bold transition cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Pakia Upya Mfumo
          </button>
        </div>
      </div>
    );
  }
}

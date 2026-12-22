/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { Login } from './pages/Login.tsx';
import { Navbar } from './components/Navbar.tsx';
import { UnitReminderBanner } from './components/UnitReminderBanner.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Customers } from './pages/Customers.tsx';
import { Loans } from './pages/Loans.tsx';
import { Repayments } from './pages/Repayments.tsx';
import { Transactions } from './pages/Transactions.tsx';
import { Income } from './pages/Income.tsx';
import { Expenses } from './pages/Expenses.tsx';
import { BakiKuu } from './pages/BakiKuu.tsx';
import { DebtorsReport } from './pages/DebtorsReport.tsx';
import { Staff } from './pages/Staff.tsx';
import { Corrections } from './pages/Corrections.tsx';
import { UnitsBranches } from './pages/UnitsBranches.tsx';
import { Messages } from './pages/Messages.tsx';
import { Mahesabu } from './pages/Mahesabu.tsx';
import { CrossCompanySearch } from './pages/CrossCompanySearch.tsx';
import { Settings } from './pages/Settings.tsx';
import { AuditLogs } from './pages/AuditLogs.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ArrowLeft, Home, Lock } from 'lucide-react';
import { api } from './api.ts';
import { Customer } from './types.ts';

const MainApp: React.FC = () => {
  const { user, loading, reminderMessage, clearReminder } = useAuth();
  const [currentPage, setCurrentPage] = useState('dashboard');
  const [pageHistory, setPageHistory] = useState<string[]>(['dashboard']);
  const [targetLoanIdForRepayment, setTargetLoanIdForRepayment] = useState<string | null>(null);
  const [targetCustomerForMessage, setTargetCustomerForMessage] = useState<Customer | null>(null);
  const [pendingCorrectionsCount, setPendingCorrectionsCount] = useState(0);

  const PAGE_PERMISSIONS: Record<string, string[]> = {
    customers: ['VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS'],
    loans: ['APPROVE_LOANS', 'VIEW_CUSTOMERS'],
    repayments: ['RECEIVE_REPAYMENTS', 'RECEIVE_FINES'],
    transactions: ['VIEW_TRANSACTIONS'],
    income: ['VIEW_INCOME', 'ADD_INCOME'],
    expenses: ['VIEW_EXPENSES', 'ADD_EXPENSES'],
    bakikuu: ['VIEW_BAKIKUU'],
    debtors: ['VIEW_REPORTS'],
    staff: ['ADD_STAFF', 'MANAGE_PERMISSIONS'],
    corrections: ['REQUEST_DELETE_TRANSACTION', 'APPROVE_CORRECTIONS'],
    units_branches: ['MANAGE_BRANCHES'],
    messages: ['MANAGE_SETTINGS'],
    mahesabu: ['VIEW_REPORTS', 'VIEW_BAKIKUU'],
    settings: ['MANAGE_SETTINGS', 'MANAGE_BRANCHES'],
    audit_logs: ['VIEW_REPORTS'],
  };

  const isPageAuthorized = (page: string) => {
    if (!user) return false;
    if (page === 'dashboard') return true;
    if (user.role === 'SUPER_ADMIN') {
      return ['dashboard', 'units_branches', 'cross_search', 'audit_logs', 'settings'].includes(page);
    }
    if (page === 'cross_search') return false; // Super admin only
    if (user.role === 'COMPANY_ADMIN') return true;
    const requiredPerms = PAGE_PERMISSIONS[page];
    if (!requiredPerms) return true;
    return requiredPerms.some(p => user.permissions?.includes(p));
  };

  const navigateTo = (page: string) => {
    if (page === currentPage) return;
    if (page !== 'repayments') setTargetLoanIdForRepayment(null);
    if (page !== 'messages') setTargetCustomerForMessage(null);
    setPageHistory(prev => [...prev, page]);
    setCurrentPage(page);
    try {
      window.history.pushState({ page }, '', '');
    } catch (e) {
      // Ignore
    }
  };

  const handleBack = () => {
    if (pageHistory.length > 1) {
      const updated = [...pageHistory];
      updated.pop(); // remove current page
      const prevPage = updated[updated.length - 1] || 'dashboard';
      setPageHistory(updated);
      setCurrentPage(prevPage);
    } else {
      setCurrentPage('dashboard');
      setPageHistory(['dashboard']);
    }
  };

  // Hardware/phone and browser back button support
  useEffect(() => {
    try {
      window.history.replaceState({ page: 'dashboard' }, '', '');
    } catch (e) {}

    const handlePopState = (e: PopStateEvent) => {
      if (e.state && e.state.page) {
        setCurrentPage(e.state.page);
        setPageHistory(prev => {
          if (prev.length > 1) {
            return prev.slice(0, -1);
          }
          return [e.state.page];
        });
      } else {
        handleBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const getPageTitle = (page: string) => {
    switch (page) {
      case 'dashboard': return 'Dashibodi';
      case 'customers': return 'Wateja';
      case 'loans': return 'Mikopo';
      case 'repayments': return 'Marejesho & Faini';
      case 'transactions': return 'Miamala';
      case 'income': return 'Mapato';
      case 'expenses': return 'Matumizi';
      case 'bakikuu': return 'BakiKuu';
      case 'debtors': return 'Ripoti ya Wadaiwa';
      case 'staff': return 'Watumishi';
      case 'corrections': return 'Marekebisho';
      case 'units_branches': return 'Matawi & Units';
      case 'messages': return 'Ujumbe (SMS)';
      case 'mahesabu': return 'Mahesabu';
      case 'cross_search': return 'Ukaguzi wa Wateja';
      case 'settings': return 'Mpangilio';
      case 'audit_logs': return 'Kumbukumbu';
      default: return page;
    }
  };

  const fetchPendingCorrections = async () => {
    if (!user) return;
    try {
      const res = await api.getCorrections();
      const pending = res.filter((r: any) => r.status === 'PENDING').length;
      setPendingCorrectionsCount(pending);
    } catch (err) {
      // Ignore
    }
  };

  useEffect(() => {
    if (user) {
      fetchPendingCorrections();
    }
  }, [user, currentPage]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-purple-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-purple-400 border-t-transparent" />
          <p className="text-sm font-semibold tracking-wide">Inafungua Mfumo wa Mikopo...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  const handleOpenRepayForLoan = (loanId: string) => {
    setTargetLoanIdForRepayment(loanId);
    navigateTo('repayments');
  };

  const handleOpenMessageForCustomer = (cust: Customer) => {
    setTargetCustomerForMessage(cust);
    navigateTo('messages');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-purple-600 selection:text-white">
      {/* 5-Second Auto-Closing Unit Reminder Banner */}
      <UnitReminderBanner message={reminderMessage} onClose={clearReminder} />

      {/* Main Responsive Header & Navigation */}
      <Navbar
        currentPage={currentPage}
        onSelectPage={navigateTo}
        onBack={handleBack}
        canGoBack={currentPage !== 'dashboard'}
        pendingCorrectionsCount={pendingCorrectionsCount}
      />

      {/* Main View Area */}
      <main className="flex-1 mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8 animate-in fade-in duration-200">
        {/* On-screen Top Back Button Bar for any section other than dashboard */}
        {currentPage !== 'dashboard' && (
          <div className="mb-4 flex items-center justify-between bg-white px-4 py-2.5 rounded-2xl border border-purple-100 shadow-xs">
            <button
              onClick={handleBack}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-900 hover:bg-purple-800 text-white px-3.5 py-2 text-xs sm:text-sm font-bold shadow-xs transition active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>← Rudi Nyuma</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider hidden sm:inline">
                Sehemu:
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-purple-900 bg-purple-50 px-3 py-1 rounded-lg border border-purple-200">
                {getPageTitle(currentPage)}
              </span>
              <button
                onClick={() => navigateTo('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-900 px-3 py-1.5 text-xs font-bold transition ml-1 cursor-pointer active:scale-95"
                title="Nenda Dashibodi Kuu"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashibodi</span>
              </button>
            </div>
          </div>
        )}

        {!isPageAuthorized(currentPage) ? (
          <div className="rounded-3xl bg-white border border-red-200 p-8 text-center max-w-md mx-auto my-12 shadow-sm space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900">Huna Ruhusa ya Kufikia Sehemu Hii</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Akaunti yako haina idhini ya kutumia sehemu hii. Wasiliana na Msimamizi wa Kampuni yako (Admin) ili akuwezeshe ruhusa husika.
            </p>
            <button
              onClick={() => setCurrentPage('dashboard')}
              className="rounded-xl bg-purple-900 text-white px-4 py-2 text-xs font-bold hover:bg-purple-800 transition cursor-pointer"
            >
              Rudi Dashibodi
            </button>
          </div>
        ) : (
          <>
            {currentPage === 'dashboard' && (
              <Dashboard onNavigate={navigateTo} />
            )}
            {currentPage === 'customers' && (
              <Customers
                onOpenRepaymentForLoan={handleOpenRepayForLoan}
                onOpenMessageForCustomer={handleOpenMessageForCustomer}
              />
            )}
            {currentPage === 'loans' && <Loans onSelectRepayForLoan={handleOpenRepayForLoan} />}
            {currentPage === 'repayments' && <Repayments initialLoanId={targetLoanIdForRepayment} />}
            {currentPage === 'transactions' && <Transactions />}
            {currentPage === 'income' && <Income />}
            {currentPage === 'expenses' && <Expenses />}
            {currentPage === 'bakikuu' && <BakiKuu />}
            {currentPage === 'debtors' && (
              <DebtorsReport
                onNavigate={navigateTo}
                onBack={handleBack}
                onOpenRepaymentForLoan={handleOpenRepayForLoan}
              />
            )}
            {currentPage === 'staff' && <Staff />}
            {currentPage === 'corrections' && (
              <Corrections onRefreshPendingCount={fetchPendingCorrections} />
            )}
            {currentPage === 'units_branches' && <UnitsBranches />}
            {currentPage === 'messages' && (
              <Messages initialCustomer={targetCustomerForMessage} />
            )}
            {currentPage === 'mahesabu' && <Mahesabu />}
            {currentPage === 'cross_search' && <CrossCompanySearch />}
            {currentPage === 'settings' && <Settings />}
            {currentPage === 'audit_logs' && <AuditLogs />}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-purple-100 bg-white py-4 text-center text-xs text-slate-400">
        <p>© 2025 Microfinance SaaS • Mfumo Salama wa Kidijitali</p>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

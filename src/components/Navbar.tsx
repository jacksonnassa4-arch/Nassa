import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Wallet,
  ArrowDownLeft,
  Receipt,
  TrendingUp,
  TrendingDown,
  Calculator,
  FileSpreadsheet,
  UserCheck,
  AlertOctagon,
  Layers,
  Settings,
  MessageSquare,
  BarChart3,
  SearchCheck,
  History,
  LogOut,
  Menu,
  X,
  Building2,
  ChevronDown,
  ArrowLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface NavbarProps {
  currentPage: string;
  onSelectPage: (page: string) => void;
  pendingCorrectionsCount?: number;
  onBack?: () => void;
  canGoBack?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentPage,
  onSelectPage,
  pendingCorrectionsCount = 0,
  onBack,
  canGoBack = false,
}) => {
  const { user, branches, currentBranchId, setCurrentBranchId, companies, selectedCompanyId, setSelectedCompanyId, selectedCompany, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) return null;

  // Filter branches by selected company if Super Admin has picked a specific company
  const availableBranches = (user.role === 'SUPER_ADMIN' && selectedCompanyId)
    ? branches.filter(b => b.company_id === selectedCompanyId)
    : branches;

  const currentBranch = availableBranches.find(b => b.id === currentBranchId);

  const navItems = [
    { id: 'dashboard', label: 'Dashibodi', icon: LayoutDashboard, perms: null },
    { id: 'customers', label: 'Wateja', icon: Users, perms: ['VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS'] },
    { id: 'loans', label: 'Mikopo', icon: Wallet, perms: ['APPROVE_LOANS', 'VIEW_CUSTOMERS'] },
    { id: 'repayments', label: 'Marejesho & Faini', icon: ArrowDownLeft, perms: ['RECEIVE_REPAYMENTS', 'RECEIVE_FINES'] },
    { id: 'transactions', label: 'Miamala', icon: Receipt, perms: ['VIEW_TRANSACTIONS'] },
    { id: 'income', label: 'Mapato', icon: TrendingUp, perms: ['VIEW_INCOME', 'ADD_INCOME'] },
    { id: 'expenses', label: 'Matumizi', icon: TrendingDown, perms: ['VIEW_EXPENSES', 'ADD_EXPENSES'] },
    { id: 'bakikuu', label: 'BakiKuu', icon: Calculator, perms: ['VIEW_BAKIKUU'] },
    { id: 'debtors', label: 'Ripoti ya Wadaiwa', icon: FileSpreadsheet, perms: ['VIEW_REPORTS'] },
    { id: 'staff', label: 'Watumishi', icon: UserCheck, perms: ['ADD_STAFF', 'MANAGE_PERMISSIONS'] },
    {
      id: 'corrections',
      label: 'Marekebisho',
      icon: AlertOctagon,
      perms: ['REQUEST_DELETE_TRANSACTION', 'APPROVE_CORRECTIONS'],
      badge: pendingCorrectionsCount > 0 ? pendingCorrectionsCount : null,
      highlight: pendingCorrectionsCount > 0
    },
    {
      id: 'units_branches',
      label: user.role === 'SUPER_ADMIN' ? 'Makampuni & Units' : 'Matawi ya Kampuni',
      icon: user.role === 'SUPER_ADMIN' ? Building2 : Layers,
      perms: user.role === 'SUPER_ADMIN' ? null : ['MANAGE_BRANCHES']
    },
    { id: 'messages', label: 'Ujumbe (SMS)', icon: MessageSquare, perms: ['MANAGE_SETTINGS'] },
    { id: 'mahesabu', label: 'Mahesabu', icon: BarChart3, perms: ['VIEW_REPORTS', 'VIEW_BAKIKUU'] },
    { id: 'cross_search', label: 'Ukaguzi wa Wateja', icon: SearchCheck, superAdminOnly: true },
    { id: 'settings', label: 'Mpangilio', icon: Settings, perms: ['MANAGE_SETTINGS', 'MANAGE_BRANCHES'] },
    { id: 'audit_logs', label: 'Kumbukumbu', icon: History, perms: ['VIEW_REPORTS'] },
  ];

  // Filter strictly based on user permissions
  const superAdminAllowed = ['dashboard', 'units_branches', 'cross_search', 'audit_logs', 'settings'];
  const visibleNav = navItems.filter(item => {
    if (user.role === 'SUPER_ADMIN') {
      return superAdminAllowed.includes(item.id);
    }
    if (item.superAdminOnly) return false;
    if (user.role === 'COMPANY_ADMIN') return true;
    if (!item.perms) return true;
    return item.perms.some(p => user.permissions?.includes(p));
  });

  const getRoleLabel = (role: string) => {
    switch (role) {
      case 'SUPER_ADMIN': return 'Msimamizi Mkuu';
      case 'COMPANY_ADMIN': return 'Msimamizi wa Kampuni';
      case 'BRANCH_ADMIN': return 'Msimamizi wa Tawi';
      case 'STAFF': return 'Afisa / Mtumishi';
      default: return role;
    }
  };

  return (
    <>
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 bg-purple-900 text-white shadow-lg border-b border-purple-800">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          {/* Left: Brand & Back Button */}
          <div className="flex items-center gap-2 sm:gap-3">
            {canGoBack && onBack && (
              <button
                onClick={onBack}
                title="Rudi Nyuma"
                className="flex items-center gap-1.5 rounded-xl bg-purple-800 hover:bg-purple-700 text-white px-2.5 py-1.5 text-xs font-bold border border-purple-600/70 shadow-xs transition active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="text-[11px] font-bold">Rudi</span>
              </button>
            )}
            <div
              onClick={() => {
                if (user.role === 'COMPANY_ADMIN' || user.can_see_all_branches) {
                  setCurrentBranchId('');
                }
                onSelectPage('dashboard');
              }}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-700 text-white font-extrabold shadow-md border border-purple-500/30">
                MF
              </div>
              <div>
                <span className="font-extrabold text-base sm:text-lg tracking-tight block text-white">
                  Microfinance <span className="text-purple-300 font-semibold text-xs sm:text-sm">SaaS</span>
                </span>
              </div>
            </div>
          </div>

          {/* Center: Company Selector (for Super Admin) & Branch Selector */}
          <div className="hidden md:flex items-center gap-2">
            {/* Super Admin Company Selector (only outside branch view) */}
            {user.role === 'SUPER_ADMIN' && companies.length > 0 && (
              currentBranchId ? (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-purple-950/70 rounded-xl px-3 py-1.5 border border-purple-700/70 shadow-xs text-xs font-bold text-white">
                    <Building2 className="h-4 w-4 text-purple-300 shrink-0" />
                    <span>{selectedCompany?.name ? `${selectedCompany.name} • ` : ''}{currentBranch?.name || 'Tawi'}</span>
                  </div>
                  <button
                    onClick={() => {
                      setCurrentBranchId('');
                      onSelectPage('dashboard');
                    }}
                    className="rounded-xl bg-purple-800/90 hover:bg-purple-700 px-3 py-1.5 text-xs font-bold text-purple-100 border border-purple-600/60 transition cursor-pointer flex items-center gap-1"
                    title="Toka nje ya tawi hili"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Toka Tawi</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <div className="relative flex items-center bg-purple-950/70 rounded-xl px-2.5 py-1.5 border border-purple-700/70 shadow-xs">
                    <span className="text-[10px] uppercase font-bold text-purple-300 mr-1.5 shrink-0">Kampuni:</span>
                    <select
                      value={selectedCompanyId || ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        setSelectedCompanyId(val);
                        setCurrentBranchId('');
                      }}
                      className="bg-transparent text-xs font-bold text-white focus:outline-hidden cursor-pointer pr-4"
                    >
                      <option value="" className="text-slate-900">Orodha ya Makampuni Yote</option>
                      {companies.map(c => (
                        <option key={c.id} value={c.id} className="text-slate-900 font-medium">
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="h-3.5 w-3.5 text-purple-300 pointer-events-none absolute right-2" />
                  </div>

                  {selectedCompanyId && (
                    <button
                      onClick={() => {
                        setSelectedCompanyId(null);
                        setCurrentBranchId('');
                        onSelectPage('dashboard');
                      }}
                      className="rounded-lg bg-purple-950/40 px-2 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-800 hover:text-white border border-purple-700/50 transition"
                      title="Rudi Kituo Kikuu cha Makampuni Yote"
                    >
                      Makampuni Yote
                    </button>
                  )}
                </div>
              )
            )}

            {/* Branch Indicator / Room Lock: Inside a branch -> locked badge + Toka Tawi button (no dropdown to jump branches) */}
            {user.role !== 'SUPER_ADMIN' && availableBranches.length > 0 && (
              currentBranchId && currentBranch ? (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-purple-800/80 rounded-xl px-3 py-1.5 border border-purple-700/60 shadow-xs text-xs font-bold text-white">
                    <Building2 className="h-4 w-4 text-purple-300 shrink-0" />
                    <span>{currentBranch.name}</span>
                  </div>
                  {availableBranches.length > 1 && (
                    <button
                      onClick={() => {
                        setCurrentBranchId('');
                        onSelectPage('dashboard');
                      }}
                      className="flex items-center gap-1 rounded-xl bg-purple-950/70 hover:bg-purple-800 px-2.5 py-1.5 border border-purple-700/60 text-xs font-bold text-purple-200 hover:text-white transition cursor-pointer"
                      title="Toka nje ya tawi hili ili kuchagua tawi jingine"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Toka Tawi</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 bg-amber-500/20 rounded-xl px-3 py-1.5 border border-amber-400/40 shadow-xs text-xs font-bold text-amber-100">
                  <Building2 className="h-4 w-4 text-amber-300 shrink-0" />
                  <span>Nje ya Tawi (Chagua Tawi)</span>
                </div>
              )
            )}

            {/* For Super Admin: Quick indicator of companies */}
            {user.role === 'SUPER_ADMIN' && !currentBranchId && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-950/60 border border-purple-700/60 text-xs font-bold text-purple-200">
                <Building2 className="h-3.5 w-3.5 text-purple-400" />
                <span>Makampuni: <strong className="text-white">{companies.length}</strong></span>
              </div>
            )}
          </div>

          {/* Right: User Badge & Logout */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <span className="block text-xs font-bold text-white">{user.full_name}</span>
            </div>
            <button
              onClick={logout}
              title="Toka kwenye mfumo"
              className="flex items-center gap-1.5 rounded-xl bg-purple-800/80 px-3 py-2 text-xs font-bold text-purple-200 hover:bg-purple-700 hover:text-white transition border border-purple-700/50 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Toka</span>
            </button>
          </div>
        </div>

        {/* Mobile Sub-Bar: Locked Branch Indicator + Toka Tawi when inside a branch */}
        <div className="md:hidden flex items-center justify-between bg-purple-950 px-4 py-2 border-t border-purple-800/60 text-xs">
          {user.role !== 'SUPER_ADMIN' ? (
            currentBranchId && currentBranch ? (
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-1.5 text-white font-bold text-xs py-0.5 truncate">
                  <Building2 className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                  <span className="truncate">{currentBranch.name}</span>
                </div>
                {availableBranches.length > 1 && (
                  <button
                    onClick={() => {
                      setCurrentBranchId('');
                      onSelectPage('dashboard');
                    }}
                    className="flex items-center gap-1 text-[11px] font-bold text-purple-200 bg-purple-800/80 px-2 py-0.5 rounded-lg border border-purple-700/60 shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    <span>Toka Tawi</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-amber-200 font-bold text-xs py-0.5">
                <Building2 className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Nje ya Tawi (Chagua Tawi)</span>
              </div>
            )
          ) : (
            <div className="flex items-center justify-between w-full">
              <span className="text-purple-300 font-bold text-[11px] flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                Makampuni: <strong className="text-white">{companies.length}</strong>
              </span>
              <button
                onClick={() => onSelectPage('units_branches')}
                className="text-[11px] font-bold text-purple-200 underline"
              >
                Dhibiti Makampuni & Units
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Mobile Drawer (Menu ya Simu) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-full max-w-xs flex-1 flex-col bg-purple-950 text-white shadow-2xl">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-purple-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-700 text-white font-extrabold shadow-sm">
                  MF
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-sm">Mfumo wa Mikopo</h3>
                  <p className="text-xs text-purple-300 font-medium">{getRoleLabel(user.role)}</p>
                </div>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-purple-300 hover:bg-purple-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Nav list */}
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const isActive = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectPage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                      isActive
                        ? 'bg-purple-600 text-white shadow-md'
                        : 'text-purple-200 hover:bg-purple-800/60 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="h-5 w-5 shrink-0" />
                      <span>{item.label}</span>
                    </div>
                    {item.badge ? (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-extrabold text-white animate-pulse">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            {/* Drawer Footer */}
            <div className="border-t border-purple-800 p-4 space-y-2">
              <button
                onClick={() => {
                  logout();
                  setMobileMenuOpen(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-800/80 px-4 py-2.5 text-sm font-bold text-purple-200 hover:bg-purple-700 hover:text-white transition"
              >
                <LogOut className="h-4 w-4" />
                Toka Kwenye Mfumo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Secondary Sub-navigation Bar */}
      <div className="hidden lg:block bg-purple-800 border-b border-purple-700 shadow-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="flex space-x-1 overflow-x-auto py-1.5 scrollbar-none">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectPage(item.id)}
                  className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition ${
                    isActive
                      ? 'bg-white text-purple-900 shadow-sm'
                      : 'text-purple-100 hover:bg-purple-700 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </>
  );
};

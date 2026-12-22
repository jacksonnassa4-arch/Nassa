import React, { useState, useEffect } from 'react';
import { UserCheck, Plus, Shield, Check, X, Key, Building2 } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { UserRole } from '../types.ts';

const ALL_PERMISSIONS = [
  { key: 'VIEW_CUSTOMERS', label: 'Ona Wateja (View Customers)' },
  { key: 'REGISTER_CUSTOMERS', label: 'Sajili Wateja (Register Customers)' },
  { key: 'EDIT_CUSTOMERS', label: 'Hariri Wateja (Edit Customers)' },
  { key: 'APPROVE_LOANS', label: 'Idhinisha Mikopo (Approve Loans)' },
  { key: 'RECEIVE_REPAYMENTS', label: 'Pokea Marejesho (Receive Repayments)' },
  { key: 'RECEIVE_FINES', label: 'Pokea Faini (Receive Fines)' },
  { key: 'VIEW_TRANSACTIONS', label: 'Ona Miamala (View Transactions)' },
  { key: 'REQUEST_DELETE_TRANSACTION', label: 'Omba Kufuta Muamala (Request Deletion)' },
  { key: 'APPROVE_CORRECTIONS', label: 'Idhinisha Marekebisho (Approve Corrections)' },
  { key: 'VIEW_INCOME', label: 'Ona Mapato (View Income)' },
  { key: 'ADD_INCOME', label: 'Weka Mapato (Add Income)' },
  { key: 'VIEW_EXPENSES', label: 'Ona Matumizi (View Expenses)' },
  { key: 'ADD_EXPENSES', label: 'Weka Matumizi (Add Expenses)' },
  { key: 'VIEW_BAKIKUU', label: 'Ona BakiKuu (View BakiKuu)' },
  { key: 'VIEW_REPORTS', label: 'Ona Ripoti (View Reports)' },
  { key: 'ADD_STAFF', label: 'Ongeza Watumishi (Add Staff)' },
  { key: 'MANAGE_PERMISSIONS', label: 'Simamia Ruhusa (Manage Permissions)' },
  { key: 'MANAGE_BRANCHES', label: 'Simamia Matawi (Manage Branches)' },
  { key: 'MANAGE_LOAN_PRODUCTS', label: 'Simamia Bidhaa za Mkopo (Manage Products)' },
  { key: 'MANAGE_SETTINGS', label: 'Simamia Mipangilio (Manage Settings)' },
  { key: 'MANAGE_UNITS', label: 'Simamia Units (Manage Units)' },
];

export const Staff: React.FC = () => {
  const { branches, user: currentUser } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New staff modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    full_name: '',
    phone: '',
    role: 'STAFF' as UserRole,
    branch_ids: [] as string[],
    can_see_all_branches: false,
    permissions: [
      'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'RECEIVE_REPAYMENTS',
      'VIEW_TRANSACTIONS', 'VIEW_BAKIKUU', 'VIEW_REPORTS'
    ]
  });
  const [error, setError] = useState<string | null>(null);

  // Edit staff modal
  const [editingUser, setEditingUser] = useState<any | null>(null);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await api.getUsers();
      setUsers(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleTogglePermission = (permKey: string) => {
    if (formData.permissions.includes(permKey)) {
      setFormData({ ...formData, permissions: formData.permissions.filter(p => p !== permKey) });
    } else {
      setFormData({ ...formData, permissions: [...formData.permissions, permKey] });
    }
  };

  const handleToggleBranch = (bId: string) => {
    if (formData.branch_ids.includes(bId)) {
      setFormData({ ...formData, branch_ids: formData.branch_ids.filter(id => id !== bId) });
    } else {
      setFormData({ ...formData, branch_ids: [...formData.branch_ids, bId] });
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formData.email.trim() || !formData.email.includes('@')) {
      setError('Tafadhali weka Barua Pepe sahihi ya Google ya mtumishi.');
      return;
    }

    try {
      await api.createUser(formData);
      setIsAddOpen(false);
      setFormData({
        username: '',
        email: '',
        full_name: '',
        phone: '',
        role: 'STAFF',
        branch_ids: [],
        can_see_all_branches: false,
        permissions: ['VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'RECEIVE_REPAYMENTS', 'VIEW_TRANSACTIONS']
      });
      fetchUsers();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await api.updateUser(editingUser.id, {
        full_name: editingUser.full_name,
        phone: editingUser.phone,
        role: editingUser.role,
        branch_ids: editingUser.branch_ids,
        can_see_all_branches: editingUser.can_see_all_branches,
        permissions: editingUser.permissions,
        is_active: editingUser.is_active,
      });
      setEditingUser(null);
      fetchUsers();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <UserCheck className="h-6 w-6 text-purple-700" />
            Watumishi & Ruhusa (Staff & Permissions)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kusajili watumishi, kugawa matawi na kudhibiti mamlaka (Granular RBAC)
          </p>
        </div>
        <button
          onClick={() => setIsAddOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-purple-200 hover:bg-purple-800 transition"
        >
          <Plus className="h-4 w-4" />
          Sajili Mtumishi Mpya
        </button>
      </div>

      {/* Staff Table */}
      <div className="bg-white rounded-2xl border border-purple-100 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 font-semibold text-sm">Inapakia watumishi...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-purple-50/70 border-b border-purple-100 text-xs font-bold uppercase tracking-wider text-purple-900">
                <tr>
                  <th className="py-3.5 px-4">Mtumishi / Jina</th>
                  <th className="py-3.5 px-4">Username</th>
                  <th className="py-3.5 px-4">Cheo (Role)</th>
                  <th className="py-3.5 px-4">Simu</th>
                  <th className="py-3.5 px-4">Matawi Yaliyoidhinishwa</th>
                  <th className="py-3.5 px-4 text-center">Hali</th>
                  <th className="py-3.5 px-4 text-center">Kitendo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-purple-50/40 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900 text-xs">
                      {u.full_name}
                      <span className="block text-[11px] text-slate-400 font-normal">
                        {u.email || u.company_name}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-purple-900 font-bold">{u.username}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-600">{u.phone || '-'}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {u.can_see_all_branches ? (
                        <span className="text-emerald-700 font-bold">Matawi Yote</span>
                      ) : (
                        <span>{u.branch_ids?.length || 0} matawi</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {!u.is_active ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-red-100 text-red-800">
                          Imesimamishwa
                        </span>
                      ) : u.invite_status === 'PENDING' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-800">
                          Anasubiri Google
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                          Inafanya kazi
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => setEditingUser(u)}
                        className="rounded-lg bg-purple-50 px-2.5 py-1 text-xs font-bold text-purple-700 hover:bg-purple-100 transition"
                      >
                        Hariri / Ruhusa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: ADD STAFF */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl overflow-hidden my-6">
            <div className="flex items-center justify-between border-b border-purple-100 bg-purple-900 px-6 py-4 text-white">
              <h3 className="font-bold text-lg">Sajili Mtumishi Mpya</h3>
              <button onClick={() => setIsAddOpen(false)} className="rounded-lg p-1 text-purple-200 hover:bg-purple-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {error && (
                <div className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700 border border-red-200">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jina Kamili *</label>
                  <input
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    placeholder="Mfano: David John Masanja"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Namba ya Simu</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="07XXXXXXXX"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jina la Mtumiaji (Username) *</label>
                  <input
                    type="text"
                    required
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    placeholder="afisa_david"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Barua Pepe ya Google *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="mtumishi@gmail.com"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cheo (Role) *</label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-purple-600"
                >
                  <option value="STAFF">Staff (Afisa wa Kawaida)</option>
                  <option value="BRANCH_ADMIN">Branch Admin (Msimamizi wa Tawi)</option>
                  <option value="COMPANY_ADMIN">Company Admin (Msimamizi Mkuu wa Kampuni)</option>
                </select>
              </div>

              {/* Branch Assignment */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Matawi Yaliyoidhinishwa:</label>
                <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  {branches.map(b => (
                    <label key={b.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.branch_ids.includes(b.id)}
                        onChange={() => handleToggleBranch(b.id)}
                        className="rounded border-slate-300 text-purple-700 focus:ring-purple-600"
                      />
                      <span>{b.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Granular Permissions */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Mamlaka na Ruhusa (Granular Permissions):</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200 max-h-48 overflow-y-auto">
                  {ALL_PERMISSIONS.map(p => (
                    <label key={p.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.permissions.includes(p.key)}
                        onChange={() => handleTogglePermission(p.key)}
                        className="rounded border-slate-300 text-purple-700 focus:ring-purple-600"
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                  Ghairi
                </button>
                <button type="submit" className="rounded-xl bg-purple-700 px-5 py-2 text-xs font-bold text-white hover:bg-purple-800">
                  Sajili Mtumishi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT STAFF & PERMISSIONS */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-2xl bg-white shadow-2xl p-6">
            <h3 className="font-bold text-base text-slate-900 mb-4">
              Hariri Mtumishi: {editingUser.full_name} ({editingUser.username})
            </h3>
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jina Kamili</label>
                  <input
                    type="text"
                    value={editingUser.full_name}
                    onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Namba ya Simu</label>
                  <input
                    type="tel"
                    value={editingUser.phone || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, phone: e.target.value })}
                    placeholder="07XXXXXXXX"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-purple-600"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingUser.is_active}
                    onChange={(e) => setEditingUser({ ...editingUser, is_active: e.target.checked })}
                    className="rounded border-slate-300 text-purple-700"
                  />
                  <span>Akaunti Inafanya Kazi (Active)</span>
                </label>
              </div>

              {/* Permissions list */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Ruhusa za Mtumishi:</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200 max-h-48 overflow-y-auto">
                  {ALL_PERMISSIONS.map(p => {
                    const isChecked = editingUser.permissions?.includes(p.key);
                    return (
                      <label key={p.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            const updated = isChecked
                              ? editingUser.permissions.filter((x: string) => x !== p.key)
                              : [...(editingUser.permissions || []), p.key];
                            setEditingUser({ ...editingUser, permissions: updated });
                          }}
                          className="rounded border-slate-300 text-purple-700 focus:ring-purple-600"
                        />
                        <span>{p.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-xs font-semibold text-slate-600">
                  Ghairi
                </button>
                <button type="submit" className="rounded-xl bg-purple-700 px-5 py-2 text-xs font-bold text-white hover:bg-purple-800">
                  Hifadhi Mabadiliko
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

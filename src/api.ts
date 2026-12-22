import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  limit,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  handleFirestoreError,
  testConnection,
} from './firebase.ts';
import { ReceiptData, User } from './types.ts';

const ALL_COMPANY_ADMIN_PERMS = [
  'VIEW_CUSTOMERS',
  'REGISTER_CUSTOMERS',
  'EDIT_CUSTOMERS',
  'APPROVE_LOANS',
  'RECEIVE_REPAYMENTS',
  'RECEIVE_FINES',
  'VIEW_TRANSACTIONS',
  'REQUEST_DELETE_TRANSACTION',
  'APPROVE_CORRECTIONS',
  'VIEW_INCOME',
  'ADD_INCOME',
  'VIEW_EXPENSES',
  'ADD_EXPENSES',
  'VIEW_BAKIKUU',
  'VIEW_REPORTS',
  'ADD_STAFF',
  'MANAGE_PERMISSIONS',
  'MANAGE_BRANCHES',
  'MANAGE_LOAN_PRODUCTS',
  'MANAGE_SETTINGS',
];

const ALL_SUPER_ADMIN_PERMS = [...ALL_COMPANY_ADMIN_PERMS, 'MANAGE_UNITS'];

// Legacy stubs kept empty so no stale callers break
export function getAuthToken(): string | null {
  return auth.currentUser ? auth.currentUser.uid : null;
}
export function setAuthToken(_token: string) {}
export function clearAuthToken() {}

function tsToIso(val: any): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp || typeof val?.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) return val.toISOString();
  return new Date().toISOString();
}

function getDatePart(val: any): string {
  if (!val) return todayIso();
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Timestamp || typeof val?.toDate === 'function') {
    return val.toDate().toISOString().slice(0, 10);
  }
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return todayIso();
}

function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

function makeId(prefix: string, colName: string): string {
  const autoId = doc(collection(db, colName)).id;
  return `${prefix}_${autoId}`;
}

function cleanBranchParam(branchId?: string | null): string | null {
  if (!branchId) return null;
  const trimmed = String(branchId).trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null' || trimmed === 'all') {
    return null;
  }
  return trimmed;
}

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      result[k] = v;
    }
  }
  return result as T;
}

function computeCycleStartDate(startDateStr: string, frequencyRaw: string, todayStr: string): string {
  const freq = (frequencyRaw || 'DAILY').toUpperCase();
  const today = new Date(`${todayStr}T00:00:00Z`);
  const start = new Date(`${(startDateStr || todayStr).slice(0, 10)}T00:00:00Z`);
  if (isNaN(start.getTime())) return todayStr;
  const diffDays = Math.max(0, Math.floor((today.getTime() - start.getTime()) / 86400000));

  let cycleDays = 1;
  if (['WEEKLY', 'KILA WIKI'].includes(freq)) cycleDays = 7;
  else if (['BIWEEKLY', 'WIKI MBILI', 'WIKI 2'].includes(freq)) cycleDays = 14;
  else if (['MONTHLY', 'KWA MWEZI', 'MWEZI'].includes(freq)) cycleDays = 30;
  else return todayStr;

  const cycleIndex = Math.floor(diffDays / cycleDays);
  const cycleStart = new Date(start.getTime() + cycleIndex * cycleDays * 86400000);
  return cycleStart.toISOString().split('T')[0];
}

function computeInstallmentAmount(totalPayable: number, durationDays: number, frequencyRaw: string): number {
  const freq = (frequencyRaw || 'DAILY').toUpperCase();
  let divisor = Math.max(1, durationDays || 30);
  if (['WEEKLY', 'KILA WIKI'].includes(freq)) {
    divisor = Math.max(1, Math.round(durationDays / 7));
  } else if (['BIWEEKLY', 'WIKI MBILI', 'WIKI 2'].includes(freq)) {
    divisor = Math.max(1, Math.round(durationDays / 14));
  } else if (['MONTHLY', 'KWA MWEZI', 'MWEZI'].includes(freq)) {
    divisor = Math.max(1, Math.round(durationDays / 30));
  }
  return Math.round(totalPayable / divisor);
}

async function getCurrentUserProfile(): Promise<User> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('Hujaingia kwenye mfumo. Tafadhali ingia kwa akaunti yako ya Google.');
  }
  let snap;
  try {
    snap = await getDoc(doc(db, 'users', fbUser.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }
  if (!snap.exists()) {
    throw new Error('Akaunti yako haijaunganishwa na kampuni yoyote.');
  }
  const d = snap.data();
  let phone = '';
  try {
    const pSnap = await getDoc(doc(db, 'users', fbUser.uid, 'private', 'info'));
    if (pSnap.exists()) {
      phone = pSnap.data().phone || '';
    }
  } catch {
    // Optional private read failure falls back to empty
  }
  return {
    id: fbUser.uid,
    username: d.username || '',
    full_name: d.fullName || '',
    phone,
    email: fbUser.email || '',
    role: d.role,
    company_id: d.companyId || null,
    company_name: d.companyName || null,
    branch_ids: Array.isArray(d.branchIds) ? d.branchIds : [],
    can_see_all_branches: Boolean(d.canSeeAllBranches),
    permissions: Array.isArray(d.permissions) ? d.permissions : [],
    is_active: d.isActive !== false,
    invite_status: 'ACTIVE',
  };
}

function assertPermission(user: User, perm: string) {
  if (user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN') return;
  if (!user.permissions?.includes(perm)) {
    throw new Error('Huna ruhusa ya kufanya kitendo hiki. Wasiliana na Msimamizi wa Kampuni yako.');
  }
}

function isUserAllowedBranch(user: User, branchId: string): boolean {
  if (user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.can_see_all_branches) {
    return true;
  }
  return (user.branch_ids || []).includes(branchId);
}

function buildBranchQueryConstraints(user: User, branchId?: string | null) {
  const cleanB = cleanBranchParam(branchId);
  if (user.role === 'SUPER_ADMIN') {
    return cleanB ? [where('branchId', '==', cleanB)] : [];
  }
  if (!user.company_id) {
    return null;
  }
  const constraints = [where('companyId', '==', user.company_id)];
  if (cleanB) {
    if (!isUserAllowedBranch(user, cleanB)) {
      throw new Error('Huna ruhusa ya kufikia data za tawi hili.');
    }
    constraints.push(where('branchId', '==', cleanB));
    return constraints;
  }
  if (user.role !== 'COMPANY_ADMIN' && !user.can_see_all_branches) {
    const bids = user.branch_ids || [];
    if (bids.length === 0) return null;
    if (bids.length === 1) {
      constraints.push(where('branchId', '==', bids[0]));
    } else {
      constraints.push(where('branchId', 'in', bids.slice(0, 10)));
    }
  }
  return constraints;
}

async function fetchAccessibleBranches(user: User, filterCompanyId?: string | null): Promise<any[]> {
  try {
    if (user.role === 'SUPER_ADMIN') {
      const q = filterCompanyId
        ? query(collection(db, 'branches'), where('companyId', '==', filterCompanyId), limit(250))
        : query(collection(db, 'branches'), limit(250));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data());
    }
    if (!user.company_id) return [];
    if (user.role === 'COMPANY_ADMIN' || user.can_see_all_branches) {
      const snap = await getDocs(
        query(collection(db, 'branches'), where('companyId', '==', user.company_id), limit(250))
      );
      return snap.docs.map(d => d.data());
    }
    const bids = user.branch_ids || [];
    if (bids.length === 0) return [];
    const snaps = await Promise.all(bids.map(id => getDoc(doc(db, 'branches', id))));
    return snaps.filter(s => s.exists()).map(s => s.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'branches');
  }
}

async function logAudit(
  user: User,
  action: string,
  details: string,
  entityId?: string,
  branchId?: string,
  branchName?: string,
  companyIdOverride?: string,
  companyNameOverride?: string
) {
  try {
    const logId = makeId('aud', 'auditLogs');
    const cId = companyIdOverride ?? user.company_id ?? '';
    const cName = companyNameOverride ?? user.company_name ?? '';
    const payload = stripUndefined({
      id: logId,
      ...(cId ? { companyId: cId } : {}),
      ...(cName ? { companyName: cName } : {}),
      ...(branchId ? { branchId } : {}),
      ...(branchName ? { branchName } : {}),
      userId: user.id,
      username: (user.username || user.full_name || 'mtumiaji').slice(0, 120),
      action: action.slice(0, 64),
      details: details.slice(0, 490),
      ...(entityId ? { entityId } : {}),
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'auditLogs', logId), payload);
  } catch (err) {
    console.warn('Audit log skipped:', err);
  }
}

async function checkBranchHasUnits(branchId: string): Promise<boolean> {
  const bSnap = await getDoc(doc(db, 'branches', branchId));
  if (!bSnap.exists()) return false;
  const bData = bSnap.data();
  if ((bData.unitsBalance || 0) > 0 && bData.isActive !== false) return true;
  if (bData.companyId) {
    const cSnap = await getDoc(doc(db, 'companies', bData.companyId));
    if (cSnap.exists() && (cSnap.data().unitsBalance || 0) > 0 && bData.isActive !== false) {
      return true;
    }
  }
  return false;
}

export interface AuthResolutionResult {
  status: 'SIGNED_OUT' | 'UNVERIFIED_EMAIL' | 'OK' | 'UNLINKED' | 'INACTIVE';
  user?: User;
  email?: string;
  reminderMessage?: string | null;
}

let inFlightAuthResolution: Promise<AuthResolutionResult> | null = null;
let inFlightAuthUid: string | null = null;

export async function resolveSignedInUser(): Promise<AuthResolutionResult> {
  const fbUser = auth.currentUser;
  if (!fbUser) return { status: 'SIGNED_OUT' };

  if (inFlightAuthResolution && inFlightAuthUid === fbUser.uid) {
    return inFlightAuthResolution;
  }

  inFlightAuthUid = fbUser.uid;
  inFlightAuthResolution = resolveSignedInUserInternal(fbUser).finally(() => {
    inFlightAuthResolution = null;
    inFlightAuthUid = null;
  });
  return inFlightAuthResolution;
}

async function resolveSignedInUserInternal(fbUser: NonNullable<typeof auth.currentUser>): Promise<AuthResolutionResult> {
  await testConnection();
  const emailLower = (fbUser.email || '').trim().toLowerCase();
  if (!fbUser.emailVerified) {
    return { status: 'UNVERIFIED_EMAIL', email: emailLower };
  }
  const isBootstrapAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', fbUser.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }

  if (isBootstrapAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
      if (!adminSnap.exists()) {
        await setDoc(doc(db, 'admins', fbUser.uid), {
          uid: fbUser.uid,
          email: emailLower,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${fbUser.uid}`);
    }
  }

  if (!userSnap.exists()) {
    if (isBootstrapAdmin) {
      try {
        const displayName = (fbUser.displayName || 'Msimamizi Mkuu').trim().slice(0, 120);
        await setDoc(doc(db, 'users', fbUser.uid), {
          id: fbUser.uid,
          username: 'superadmin',
          fullName: displayName.length >= 2 ? displayName : 'Msimamizi Mkuu',
          role: 'SUPER_ADMIN',
          companyId: '',
          branchIds: [],
          canSeeAllBranches: true,
          permissions: ALL_SUPER_ADMIN_PERMS,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
          userId: fbUser.uid,
          email: emailLower,
          phone: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
      }
    } else {
      // Look for an active invite matching the verified Google email
      let inviteSnap;
      try {
        inviteSnap = await getDocs(
          query(
            collection(db, 'staffInvites'),
            where('email', '==', emailLower),
            where('isActive', '==', true),
            limit(5)
          )
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'staffInvites');
      }

      const inviteDoc =
        inviteSnap.docs.find(d => !d.data().claimedUid) || inviteSnap.docs[0];
      if (!inviteDoc) {
        return { status: 'UNLINKED', email: emailLower };
      }

      const inv = inviteDoc.data();
      try {
        const userPayload = stripUndefined({
          id: fbUser.uid,
          inviteId: inviteDoc.id,
          username: inv.username,
          fullName: inv.fullName,
          role: inv.role,
          companyId: inv.companyId,
          ...(inv.companyName ? { companyName: inv.companyName } : {}),
          branchIds: Array.isArray(inv.branchIds) ? inv.branchIds : [],
          canSeeAllBranches: Boolean(inv.canSeeAllBranches),
          permissions: Array.isArray(inv.permissions) ? inv.permissions : [],
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', fbUser.uid), userPayload);
        await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
          userId: fbUser.uid,
          email: emailLower,
          phone: inv.phone || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'staffInvites', inviteDoc.id), {
          claimedUid: fbUser.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
      }
    }

    try {
      userSnap = await getDoc(doc(db, 'users', fbUser.uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
    }
  }

  const d = userSnap.data()!;
  if (d.isActive === false) {
    return { status: 'INACTIVE', email: emailLower };
  }

  let phone = '';
  try {
    const pSnap = await getDoc(doc(db, 'users', fbUser.uid, 'private', 'info'));
    if (pSnap.exists()) {
      phone = pSnap.data().phone || '';
    }
  } catch {
    // Ignore optional read
  }

  let companyName = d.companyName || null;
  if (!companyName && d.companyId) {
    try {
      const cSnap = await getDoc(doc(db, 'companies', d.companyId));
      if (cSnap.exists()) companyName = cSnap.data().name || null;
    } catch {
      // Ignore
    }
  }

  const resolvedUser: User = {
    id: fbUser.uid,
    username: d.username || '',
    full_name: d.fullName || fbUser.displayName || '',
    phone,
    email: emailLower,
    role: d.role,
    company_id: d.companyId || null,
    company_name: companyName,
    branch_ids: Array.isArray(d.branchIds) ? d.branchIds : [],
    can_see_all_branches: Boolean(d.canSeeAllBranches),
    permissions: Array.isArray(d.permissions) ? d.permissions : [],
    is_active: d.isActive !== false,
    invite_status: 'ACTIVE',
  };

  let reminderMessage: string | null = null;
  if (resolvedUser.role !== 'SUPER_ADMIN' && resolvedUser.company_id) {
    try {
      const bList = await fetchAccessibleBranches(resolvedUser);
      const lowBranches = bList.filter(b => b.isActive !== false && Number(b.unitsBalance || 0) <= 5);
      if (lowBranches.length > 0) {
        reminderMessage =
          'Unakumbushwa kulipia malipo ya huduma za mfumo wetu kwa usaidizi zaidi piga 0748275080';
      }
    } catch {
      // Ignore non-critical reminder check
    }
  }

  return { status: 'OK', user: resolvedUser, email: emailLower, reminderMessage };
}

export const api = {
  getSetupStatus: async () => ({ needsSetup: false }),
  getMe: async () => getCurrentUserProfile(),

  // =========================================================================
  // 1. COMPANIES & SUPER ADMIN
  // =========================================================================
  getCompanies: async (params?: { username?: string }) => {
    const user = await getCurrentUserProfile();
    let companyDocs: any[] = [];
    try {
      if (user.role === 'SUPER_ADMIN') {
        const snap = await getDocs(query(collection(db, 'companies'), limit(250)));
        companyDocs = snap.docs.map(d => d.data());
      } else if (user.company_id) {
        const cSnap = await getDoc(doc(db, 'companies', user.company_id));
        if (cSnap.exists()) companyDocs = [cSnap.data()];
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'companies');
    }

    // Fetch branches & users scoped appropriately to enrich counts
    let allBranches: any[] = [];
    let allUsers: any[] = [];
    try {
      if (user.role === 'SUPER_ADMIN') {
        const [bSnap, uSnap] = await Promise.all([
          getDocs(query(collection(db, 'branches'), limit(250))),
          getDocs(query(collection(db, 'users'), limit(250))),
        ]);
        allBranches = bSnap.docs.map(d => d.data());
        allUsers = uSnap.docs.map(d => d.data());
      } else if (user.company_id) {
        allBranches = await fetchAccessibleBranches(user);
        const uSnap = await getDocs(
          query(collection(db, 'users'), where('companyId', '==', user.company_id), limit(250))
        );
        allUsers = uSnap.docs.map(d => d.data());
      }
    } catch {
      // Best-effort enrichment
    }

    let mapped = companyDocs.map(c => {
      const cBranches = allBranches.filter(b => b.companyId === c.id && b.isActive !== false);
      const cUsers = allUsers.filter(u => u.companyId === c.id);
      const cAdmin = cUsers.find(u => u.role === 'COMPANY_ADMIN');
      return {
        id: c.id,
        name: c.name,
        registration_number: c.registrationNumber || '',
        phone: c.phone || '',
        email: c.email || '',
        address: c.address || '',
        region: c.region || '',
        district: c.district || '',
        admin_username: c.adminUsername || cAdmin?.username || '',
        admin_name: c.adminName || cAdmin?.fullName || '',
        admin_phone: c.adminPhone || '',
        admin_email: c.adminEmail || '',
        branch_count: cBranches.length,
        staff_count: cUsers.length,
        units_balance: Number(c.unitsBalance ?? 0),
        total_units: Number(c.unitsBalance ?? 0),
        is_active: c.isActive !== false,
        created_at: tsToIso(c.createdAt),
      };
    });

    if (params?.username?.trim()) {
      const needle = params.username.trim().toLowerCase();
      mapped = mapped.filter(
        c =>
          c.admin_username.toLowerCase().includes(needle) ||
          c.name.toLowerCase().includes(needle) ||
          c.admin_email.toLowerCase().includes(needle)
      );
    }

    mapped.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return mapped;
  },

  createCompany: async (data: any) => {
    const user = await getCurrentUserProfile();
    if (user.role !== 'SUPER_ADMIN') {
      throw new Error('Msimamizi Mkuu pekee ndiye anayeruhusiwa kuunda kampuni mpya.');
    }

    const name = (data.name || '').trim();
    const adminUsername = (data.adminUsername || data.admin_username || '').trim();
    const adminFullName = (data.adminFullName || data.admin_full_name || `${name} Admin`).trim();
    const adminPhone = (data.adminPhone || data.admin_phone || data.phone || '').trim();
    const adminEmail = (data.adminEmail || data.admin_email || data.email || '').trim().toLowerCase();

    if (!name || !adminUsername || !adminEmail || !adminEmail.includes('@')) {
      throw new Error(
        'Tafadhali jaza Jina la Kampuni, Username ya Admin, na Barua Pepe ya Google ya Mwenye Kampuni.'
      );
    }

    const companyId = makeId('comp', 'companies');
    const inviteId = makeId('inv', 'staffInvites');
    const logId = makeId('ulog', 'unitLogs');
    const today = todayIso();

    const batch = writeBatch(db);

    batch.set(
      doc(db, 'companies', companyId),
      stripUndefined({
        id: companyId,
        name,
        ...(data.registration_number ? { registrationNumber: String(data.registration_number).trim() } : {}),
        ...(data.phone ? { phone: String(data.phone).trim() } : {}),
        ...(data.email ? { email: String(data.email).trim() } : {}),
        ...(data.address ? { address: String(data.address).trim() } : {}),
        ...(data.region ? { region: String(data.region).trim() } : {}),
        ...(data.district ? { district: String(data.district).trim() } : {}),
        adminUsername,
        adminName: adminFullName,
        ...(adminPhone ? { adminPhone } : {}),
        adminEmail,
        unitsBalance: 30,
        isActive: true,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    batch.set(doc(db, 'staffInvites', inviteId), {
      id: inviteId,
      email: adminEmail,
      username: adminUsername,
      fullName: adminFullName,
      phone: adminPhone,
      role: 'COMPANY_ADMIN',
      companyId,
      companyName: name,
      branchIds: [],
      canSeeAllBranches: true,
      permissions: ALL_COMPANY_ADMIN_PERMS,
      isActive: true,
      createdBy: user.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'unitLogs', logId), {
      id: logId,
      companyId,
      companyName: name,
      actionType: 'ADD',
      unitsCount: 30,
      balanceBefore: 0,
      balanceAfter: 30,
      dateApplied: today,
      recordedBy: user.username || 'superadmin',
      notes: 'Mizania ya Awali ya Usajili kwa Kampuni',
      createdAt: serverTimestamp(),
    });

    const defaultCats: Array<{ type: 'INCOME' | 'EXPENSE'; name: string }> = [
      { type: 'INCOME', name: 'Ada ya Fomu' },
      { type: 'INCOME', name: 'Ada ya Usajili' },
      { type: 'EXPENSE', name: 'Kodi ya Pango' },
      { type: 'EXPENSE', name: 'Posho na Mishahara' },
      { type: 'EXPENSE', name: 'Stationery na Uchapishaji' },
    ];
    for (const c of defaultCats) {
      const catId = makeId('cat', 'categories');
      batch.set(doc(db, 'categories', catId), {
        id: catId,
        companyId,
        type: c.type,
        name: c.name,
        createdBy: user.id,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}`);
    }

    // LoanProduct rule uses exists() on companies, so create after company commit
    try {
      const prod1Id = makeId('prod', 'loanProducts');
      await setDoc(doc(db, 'loanProducts', prod1Id), {
        id: prod1Id,
        companyId,
        name: 'Mkopo wa Biashara (Siku 30)',
        minAmount: 50000,
        maxAmount: 5000000,
        interestCalculation: 'FLAT',
        interestRate: 15,
        durationDays: 30,
        repaymentFrequency: 'DAILY',
        processingFeePercentage: 2,
        penaltyPerDay: 1000,
        isActive: true,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Default loan product creation notice:', err);
    }

    await logAudit(
      user,
      'CREATE_COMPANY',
      `Imeundwa kampuni mpya: ${name} (Units 30 za mwanzo) • Admin Email: ${adminEmail}`,
      companyId,
      undefined,
      undefined,
      companyId,
      name
    );

    return { success: true, companyId, inviteId };
  },

  // =========================================================================
  // 2. BRANCHES & UNITS
  // =========================================================================
  getBranches: async () => {
    const user = await getCurrentUserProfile();
    const raw = await fetchAccessibleBranches(user);
    return raw
      .map(b => ({
        id: b.id,
        company_id: b.companyId,
        company_name: b.companyName || '',
        name: b.name,
        region: b.region,
        district: b.district,
        min_loan: Number(b.minLoan ?? 50000),
        max_loan: Number(b.maxLoan ?? 5000000),
        vat_percentage: Number(b.vatPercentage ?? 0),
        units_balance: Number(b.unitsBalance ?? 0),
        is_active: b.isActive !== false,
        collateral_required: b.collateralRequired !== false,
        guarantor_required: b.guarantorRequired !== false,
        payment_methods: Array.isArray(b.paymentMethods) ? b.paymentMethods : ['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL MONEY'],
        payment_details: b.paymentDetails || {},
        created_at: tsToIso(b.createdAt),
      }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  createBranch: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_BRANCHES');

    if (user.role === 'SUPER_ADMIN') {
      throw new Error(
        'Mmiliki wa mfumo haundi matawi. Tawi linaundwa na mwenye kampuni (Msimamizi wa Kampuni) akishaingia kwenye akaunti yake.'
      );
    }
    const companyId = user.company_id;
    if (!companyId) {
      throw new Error('Kampuni haikupatikana. Tawi linaundwa chini ya kampuni yako.');
    }

    const name = (data.name || '').trim();
    const region = (data.region || '').trim();
    const district = (data.district || '').trim();
    if (!name || !region || !district) {
      throw new Error('Tafadhali jaza taarifa zote muhimu za tawi (Jina, Mkoa, Wilaya).');
    }

    let companyUnits = 30;
    let companyName = user.company_name || '';
    try {
      const cSnap = await getDoc(doc(db, 'companies', companyId));
      if (cSnap.exists()) {
        companyUnits = Number(cSnap.data().unitsBalance ?? 30);
        companyName = cSnap.data().name || companyName;
      }
    } catch {
      // Fallback
    }

    const branchId = makeId('br', 'branches');
    const paymentMethods =
      Array.isArray(data.payment_methods) && data.payment_methods.length > 0
        ? data.payment_methods
        : ['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL MONEY'];
    const paymentDetails =
      data.payment_details && typeof data.payment_details === 'object' ? data.payment_details : {};

    try {
      await setDoc(
        doc(db, 'branches', branchId),
        stripUndefined({
          id: branchId,
          companyId,
          ...(companyName ? { companyName } : {}),
          name,
          region,
          district,
          minLoan: Number(data.min_loan ?? 50000),
          maxLoan: Number(data.max_loan ?? 5000000),
          vatPercentage: Number(data.vat_percentage ?? 0),
          unitsBalance: companyUnits,
          isActive: companyUnits > 0,
          collateralRequired: data.collateral_required !== false,
          guarantorRequired: data.guarantor_required !== false,
          paymentMethods,
          paymentDetails,
          createdBy: user.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `branches/${branchId}`);
    }

    await logAudit(
      user,
      'CREATE_BRANCH',
      `Tawi jipya limeundwa: "${name}" (${region}, ${district})`,
      branchId,
      branchId,
      name,
      companyId,
      companyName
    );

    return { success: true, branchId };
  },

  updateBranch: async (id: string, data: any) => {
    const user = await getCurrentUserProfile();
    const bRef = doc(db, 'branches', id);
    let bSnap;
    try {
      bSnap = await getDoc(bRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `branches/${id}`);
    }
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const existing = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && existing.companyId !== user.company_id) {
      throw new Error('Huna ruhusa kwenye tawi hili.');
    }

    const updates: Record<string, any> = { updatedAt: serverTimestamp() };
    if (data.name !== undefined) updates.name = String(data.name).trim();
    if (data.region !== undefined) updates.region = String(data.region).trim();
    if (data.district !== undefined) updates.district = String(data.district).trim();
    if (data.min_loan !== undefined) updates.minLoan = Number(data.min_loan);
    if (data.max_loan !== undefined) updates.maxLoan = Number(data.max_loan);
    if (data.vat_percentage !== undefined) updates.vatPercentage = Number(data.vat_percentage);
    if (data.collateral_required !== undefined) updates.collateralRequired = Boolean(data.collateral_required);
    if (data.guarantor_required !== undefined) updates.guarantorRequired = Boolean(data.guarantor_required);
    if (data.is_active !== undefined) updates.isActive = Boolean(data.is_active);
    if (Array.isArray(data.payment_methods)) updates.paymentMethods = data.payment_methods;
    if (data.payment_details && typeof data.payment_details === 'object') {
      updates.paymentDetails = data.payment_details;
    }

    try {
      await updateDoc(bRef, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `branches/${id}`);
    }

    await logAudit(
      user,
      'UPDATE_BRANCH',
      `Mipangilio ya tawi imesasishwa: ${updates.name || existing.name}`,
      id,
      id,
      updates.name || existing.name,
      existing.companyId
    );
    return { success: true };
  },

  deleteBranch: async (id: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_BRANCHES');

    const bSnap = await getDoc(doc(db, 'branches', id));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && branch.companyId !== user.company_id) {
      throw new Error('Huna ruhusa ya kuondoa tawi hili.');
    }

    // Check active loans with balance > 0
    try {
      const loansSnap = await getDocs(
        query(
          collection(db, 'loans'),
          where('companyId', '==', branch.companyId),
          where('branchId', '==', id),
          where('status', '==', 'ACTIVE'),
          limit(50)
        )
      );
      const activeWithDebt = loansSnap.docs.filter(d => Number(d.data().remainingBalance || 0) > 0);
      if (activeWithDebt.length > 0) {
        throw new Error(
          `Huwezi kuondoa tawi lenye mikopo hai (${activeWithDebt.length}). Hakikisha mikopo yote imefungwa kwanza.`
        );
      }
    } catch (err: any) {
      if (err.message?.includes('Huwezi kuondoa tawi')) throw err;
      handleFirestoreError(err, OperationType.LIST, 'loans');
    }

    try {
      await updateDoc(doc(db, 'branches', id), {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `branches/${id}`);
    }

    await logAudit(
      user,
      'DELETE_BRANCH',
      `Tawi limeondolewa/kuzimwa: ${branch.name} (${id})`,
      id,
      id,
      branch.name,
      branch.companyId
    );
    return { success: true, message: 'Tawi limeondolewa kikamilifu.' };
  },

  adjustUnits: async (data: {
    companyId?: string;
    branchId?: string;
    mode?: 'ADD' | 'DEDUCT' | 'SET';
    unitsCount?: number;
    count?: number;
    notes?: string;
  }) => {
    const user = await getCurrentUserProfile();
    if (user.role !== 'SUPER_ADMIN') {
      throw new Error('Msimamizi Mkuu (Super Admin) pekee ndiye anayeweza kurekebisha Units.');
    }

    const mode = ((data.mode || 'ADD') as string).toUpperCase() as 'ADD' | 'DEDUCT' | 'SET';
    const count = Number(data.unitsCount ?? data.count ?? 0);
    if (isNaN(count) || count < 0) {
      throw new Error('Tafadhali weka idadi sahihi ya Units.');
    }
    const today = todayIso();

    if (data.branchId) {
      const bSnap = await getDoc(doc(db, 'branches', data.branchId));
      if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
      const branch = bSnap.data();
      const prev = Number(branch.unitsBalance || 0);
      const next =
        mode === 'DEDUCT' ? Math.max(0, prev - count) : mode === 'SET' ? Math.max(0, count) : prev + count;
      const isBranchActive = next > 0;

      const batch = writeBatch(db);
      batch.update(doc(db, 'branches', branch.id), {
        unitsBalance: next,
        isActive: isBranchActive,
        updatedAt: serverTimestamp(),
      });

      const noteText =
        data.notes ||
        (mode === 'DEDUCT'
          ? `Kupunguza Units ${count} kwa Tawi la "${branch.name}". Salio jipya: ${next} Units`
          : mode === 'SET'
          ? `Kuweka Units kuwa ${count} kwa Tawi la "${branch.name}". Salio jipya: ${next} Units`
          : `Kuongeza Units ${count} kwa Tawi la "${branch.name}". Salio jipya: ${next} Units`);

      const logId = makeId('ulog', 'unitLogs');
      batch.set(
        doc(db, 'unitLogs', logId),
        stripUndefined({
          id: logId,
          companyId: branch.companyId,
          ...(branch.companyName ? { companyName: branch.companyName } : {}),
          branchId: branch.id,
          branchName: branch.name,
          actionType: mode,
          unitsCount: count,
          balanceBefore: prev,
          balanceAfter: next,
          dateApplied: today,
          recordedBy: user.username || 'superadmin',
          notes: noteText.slice(0, 490),
          createdAt: serverTimestamp(),
        })
      );

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `branches/${branch.id}`);
      }

      await logAudit(
        user,
        'ADJUST_BRANCH_UNITS',
        `${noteText} • Hali: ${isBranchActive ? 'Linafanya Kazi' : 'Limefungwa (Units 0)'}`,
        branch.id,
        branch.id,
        branch.name,
        branch.companyId
      );

      return {
        success: true,
        mode,
        targetType: 'BRANCH',
        branchId: branch.id,
        branchName: branch.name,
        previousBalance: prev,
        newBalance: next,
        isActive: isBranchActive,
        message:
          next <= 0
            ? `Units za tawi la "${branch.name}" zimekuwa 0. Tawi limefungwa mara moja.`
            : `Units za tawi la "${branch.name}" zimerekebishwa kuwa ${next} Units.`,
      };
    }

    if (!data.companyId) {
      throw new Error('Tafadhali chagua kampuni au tawi la kurekebishia Units.');
    }

    const cSnap = await getDoc(doc(db, 'companies', data.companyId));
    if (!cSnap.exists()) throw new Error('Kampuni haikupatikana.');
    const company = cSnap.data();
    const prev = Number(company.unitsBalance || 0);
    const next =
      mode === 'DEDUCT' ? Math.max(0, prev - count) : mode === 'SET' ? Math.max(0, count) : prev + count;
    const isCompanyActive = next > 0;

    const bSnap = await getDocs(
      query(collection(db, 'branches'), where('companyId', '==', company.id), limit(250))
    );

    const noteText =
      data.notes ||
      (mode === 'DEDUCT'
        ? `Kupunguza Units ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${next} Units`
        : mode === 'SET'
        ? `Kuweka Units kuwa ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${next} Units`
        : `Kuongeza Units ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${next} Units`);

    const batch = writeBatch(db);
    batch.update(doc(db, 'companies', company.id), {
      unitsBalance: next,
      isActive: isCompanyActive,
      updatedAt: serverTimestamp(),
    });
    for (const bd of bSnap.docs) {
      batch.update(bd.ref, {
        unitsBalance: next,
        isActive: isCompanyActive,
        updatedAt: serverTimestamp(),
      });
    }
    const logId = makeId('ulog', 'unitLogs');
    batch.set(doc(db, 'unitLogs', logId), {
      id: logId,
      companyId: company.id,
      companyName: company.name,
      actionType: mode,
      unitsCount: count,
      balanceBefore: prev,
      balanceAfter: next,
      dateApplied: today,
      recordedBy: user.username || 'superadmin',
      notes: noteText.slice(0, 490),
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `companies/${company.id}`);
    }

    await logAudit(
      user,
      'ADJUST_COMPANY_UNITS',
      `${noteText} • Hali: ${isCompanyActive ? 'Inafanya Kazi' : 'Imefungwa (Units 0)'}`,
      company.id,
      undefined,
      undefined,
      company.id,
      company.name
    );

    return {
      success: true,
      mode,
      targetType: 'COMPANY',
      companyId: company.id,
      companyName: company.name,
      previousBalance: prev,
      newBalance: next,
      isActive: isCompanyActive,
      message:
        next <= 0
          ? `Units za kampuni ya "${company.name}" zimekuwa 0. Matawi yake yamefungwa.`
          : `Units za kampuni ya "${company.name}" zimerekebishwa kuwa ${next} Units.`,
    };
  },

  addUnits: async (data: any) => api.adjustUnits({ ...data, mode: data.mode || 'ADD' }),

  getUnitHistory: async (filter?: string | { branchId?: string; companyId?: string }) => {
    const user = await getCurrentUserProfile();
    const filterObj = typeof filter === 'string' ? { branchId: filter } : filter || {};

    try {
      const constraints: any[] = [];
      if (user.role !== 'SUPER_ADMIN') {
        if (!user.company_id) return [];
        constraints.push(where('companyId', '==', user.company_id));
      } else if (filterObj.companyId) {
        constraints.push(where('companyId', '==', filterObj.companyId));
      }
      if (filterObj.branchId) {
        constraints.push(where('branchId', '==', filterObj.branchId));
      }

      const q = query(collection(db, 'unitLogs'), ...constraints, limit(150));
      const snap = await getDocs(q);
      return snap.docs
        .map(d => {
          const r = d.data();
          return {
            id: r.id,
            company_id: r.companyId,
            company_name: r.companyName || '',
            branch_id: r.branchId || null,
            branch_name: r.branchName || '',
            action_type: r.actionType,
            units_count: Number(r.unitsCount || 0),
            balance_before: Number(r.balanceBefore || 0),
            balance_after: Number(r.balanceAfter || 0),
            date_applied: r.dateApplied,
            recorded_by: r.recordedBy,
            notes: r.notes || '',
            created_at: tsToIso(r.createdAt),
          };
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'unitLogs');
    }
  },

  // =========================================================================
  // 3. DASHBOARD
  // =========================================================================
  getDashboard: async (params?: { branchId?: string; date?: string }) => {
    const user = await getCurrentUserProfile();
    const filterDate = params?.date || todayIso();
    const cleanB = cleanBranchParam(params?.branchId);

    const constraints = buildBranchQueryConstraints(user, cleanB);
    if (!constraints) {
      return {
        wateja: 0,
        mikopoHai: 0,
        jumlaYaMadeni: 0,
        jumlaIliyotolewa: 0,
        marejeshoLeo: 0,
        mapatoLeo: 0,
        matumiziLeo: 0,
        mategemeoLeo: 0,
        isiyorejeshwaLeo: 0,
        wadaiwaSuguCount: 0,
        wadaiwaSuguAmount: 0,
        watumishi: 0,
        bakiKuu: 0,
        branchCards: [],
        filterDate,
      };
    }

    const canCustomers = user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.permissions?.includes('VIEW_CUSTOMERS');
    const canTransactions = user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.permissions?.includes('VIEW_TRANSACTIONS') || user.permissions?.includes('RECEIVE_REPAYMENTS');
    const canIncome = user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.permissions?.includes('VIEW_INCOME') || user.permissions?.includes('VIEW_BAKIKUU');
    const canExpenses = user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.permissions?.includes('VIEW_EXPENSES') || user.permissions?.includes('VIEW_BAKIKUU');
    const canBaki = user.role === 'SUPER_ADMIN' || user.role === 'COMPANY_ADMIN' || user.permissions?.includes('VIEW_BAKIKUU') || user.permissions?.includes('VIEW_REPORTS');

    const [
      customersDocs,
      loansDocs,
      repaymentsDocs,
      incomesDocs,
      expensesDocs,
      bakiDocs,
      branchesList,
      usersSnap,
    ] = await Promise.all([
      canCustomers
        ? getDocs(query(collection(db, 'customers'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => [])
        : Promise.resolve([]),
      getDocs(query(collection(db, 'loans'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => []),
      canTransactions
        ? getDocs(query(collection(db, 'repayments'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => [])
        : Promise.resolve([]),
      canIncome
        ? getDocs(query(collection(db, 'incomes'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => [])
        : Promise.resolve([]),
      canExpenses
        ? getDocs(query(collection(db, 'expenses'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => [])
        : Promise.resolve([]),
      canBaki
        ? getDocs(query(collection(db, 'bakikuuDays'), ...constraints, limit(250))).then(s => s.docs.map(d => d.data())).catch(() => [])
        : Promise.resolve([]),
      fetchAccessibleBranches(user),
      user.company_id
        ? getDocs(query(collection(db, 'users'), where('companyId', '==', user.company_id), limit(250))).catch(() => null)
        : Promise.resolve(null),
    ]);

    const activeLoans = loansDocs.filter(l => l.status === 'ACTIVE');
    const overdueLoans = activeLoans.filter(l => (l.dueDate || '') < filterDate);
    const expectedTodayLoans = activeLoans.filter(l => (l.dueDate || '') === filterDate);

    const activeRepsToday = repaymentsDocs.filter(
      r => !r.isReversed && (r.reportDate || getDatePart(r.createdAt)) === filterDate
    );
    const activeIncToday = incomesDocs.filter(
      i => !i.isReversed && (i.reportDate || getDatePart(i.createdAt)) === filterDate
    );
    const activeExpToday = expensesDocs.filter(
      e => !e.isReversed && (e.reportDate || getDatePart(e.createdAt)) === filterDate
    );

    const marejeshoLeo = activeRepsToday.reduce((s, r) => s + Number(r.amount || 0), 0);
    const mapatoLeo = activeIncToday.reduce((s, i) => s + Number(i.amount || 0), 0);
    const matumiziLeo = activeExpToday.reduce(
      (s, e) => s + Number(e.amount || 0) + Number(e.transferFee || 0),
      0
    );
    const mategemeoLeo = expectedTodayLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0);
    const isiyorejeshwaLeo = Math.max(0, mategemeoLeo - marejeshoLeo);

    // Branch cards overview (only active branches or those matching)
    const branchCards = branchesList
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(b => {
        const bLoans = loansDocs.filter(l => l.branchId === b.id);
        const bActiveLoans = bLoans.filter(l => l.status === 'ACTIVE');
        const debtorCustomerIds = new Set(
          bActiveLoans.filter(l => Number(l.remainingBalance || 0) > 0).map(l => l.customerId)
        );
        const gawaAmount = bLoans
          .filter(l => getDatePart(l.createdAt) === filterDate)
          .reduce((s, l) => s + Number(l.principal || 0), 0);
        const collectionsToday = activeRepsToday
          .filter(r => r.branchId === b.id)
          .reduce((s, r) => s + Number(r.amount || 0), 0);
        const incTodayBranch = activeIncToday
          .filter(i => i.branchId === b.id)
          .reduce((s, i) => s + Number(i.amount || 0), 0);
        const expTodayBranch = activeExpToday
          .filter(e => e.branchId === b.id)
          .reduce((s, e) => s + Number(e.amount || 0), 0);

        return {
          id: b.id,
          name: b.name,
          region: b.region,
          district: b.district,
          units_balance: Number(b.unitsBalance ?? 0),
          is_active: b.isActive !== false,
          wadaiwa_count: debtorCustomerIds.size,
          customer_count: customersDocs.filter(c => c.branchId === b.id).length,
          active_loans_count: bActiveLoans.length,
          outstanding_debt: bActiveLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0),
          gawa_amount: gawaAmount,
          collections_today: collectionsToday,
          mapato_amount: collectionsToday + incTodayBranch,
          matumizi_amount: expTodayBranch,
        };
      });

    // BakiKuu aggregate
    const todayBaki = bakiDocs.filter(d => d.reportDate === filterDate);
    let totalBakiKuu = todayBaki.reduce((s, d) => s + Number(d.closingBalance || 0), 0);
    if (totalBakiKuu === 0 && bakiDocs.length > 0) {
      const latestPerBranch = new Map<string, { date: string; bal: number }>();
      for (const bd of bakiDocs) {
        const cur = latestPerBranch.get(bd.branchId);
        if (!cur || bd.reportDate > cur.date) {
          latestPerBranch.set(bd.branchId, {
            date: bd.reportDate,
            bal: Number(bd.closingBalance || 0),
          });
        }
      }
      totalBakiKuu = Array.from(latestPerBranch.values()).reduce((s, v) => s + v.bal, 0);
    }

    return {
      wateja: customersDocs.length,
      mikopoHai: activeLoans.length,
      jumlaYaMadeni: activeLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0),
      jumlaIliyotolewa: loansDocs.reduce((s, l) => s + Number(l.principal || 0), 0),
      marejeshoLeo,
      mapatoLeo,
      matumiziLeo,
      mategemeoLeo,
      isiyorejeshwaLeo,
      wadaiwaSuguCount: overdueLoans.length,
      wadaiwaSuguAmount: overdueLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0),
      watumishi: usersSnap ? usersSnap.size : 0,
      bakiKuu: totalBakiKuu,
      branchCards,
      filterDate,
    };
  },

  // =========================================================================
  // 4. CUSTOMERS, COLLATERALS & GUARANTORS
  // =========================================================================
  getCustomers: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_CUSTOMERS');

    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) return [];

    let custDocs: any[] = [];
    let loansDocs: any[] = [];
    let repsDocs: any[] = [];
    let prodDocs: any[] = [];
    let branchesList: any[] = [];
    try {
      const [cSnap, lSnap, rSnap, pSnap, bList] = await Promise.all([
        getDocs(query(collection(db, 'customers'), ...constraints, limit(250))),
        getDocs(query(collection(db, 'loans'), ...constraints, limit(250))),
        getDocs(query(collection(db, 'repayments'), ...constraints, limit(250))).catch(() => null),
        user.company_id
          ? getDocs(query(collection(db, 'loanProducts'), where('companyId', '==', user.company_id), limit(100)))
          : Promise.resolve(null),
        fetchAccessibleBranches(user),
      ]);
      custDocs = cSnap.docs.map(d => d.data());
      loansDocs = lSnap.docs.map(d => d.data());
      repsDocs = rSnap ? rSnap.docs.map(d => d.data()) : [];
      prodDocs = pSnap ? pSnap.docs.map(d => d.data()) : [];
      branchesList = bList;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'customers');
    }

    const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
    const prodMap = new Map(prodDocs.map(p => [p.id, p]));
    const today = todayIso();

    let rows = custDocs.map(c => {
      const custLoans = loansDocs
        .filter(l => l.customerId === c.id)
        .sort((a, b) => tsToIso(b.createdAt).localeCompare(tsToIso(a.createdAt)));
      const latestLoan = custLoans[0];
      const activeLoans = custLoans.filter(l => l.status === 'ACTIVE');
      const product = latestLoan ? prodMap.get(latestLoan.productId) : null;
      const repFreq = (product?.repaymentFrequency || 'DAILY').toUpperCase();

      let paidToday = 0;
      let paidInCycle = 0;
      let installmentAmount = 0;

      if (latestLoan) {
        const cycleStart = computeCycleStartDate(latestLoan.startDate || today, repFreq, today);
        const loanReps = repsDocs.filter(r => r.loanId === latestLoan.id && !r.isReversed);
        for (const r of loanReps) {
          const rDate = r.reportDate || getDatePart(r.createdAt);
          if (rDate === today) paidToday += Number(r.amount || 0);
          if (rDate >= cycleStart && rDate <= today) paidInCycle += Number(r.amount || 0);
        }
        installmentAmount = computeInstallmentAmount(
          Number(latestLoan.totalPayable || latestLoan.principal || 0),
          Number(latestLoan.durationDays || 30),
          repFreq
        );
      }

      const isDaily = repFreq === 'DAILY' || repFreq === 'KILA SIKU';
      const hasPaidPeriod = isDaily ? paidToday > 0 : paidInCycle > 0;

      return {
        id: c.id,
        company_id: c.companyId,
        branch_id: c.branchId,
        branch_name: c.branchName || branchMap.get(c.branchId) || '',
        first_name: c.firstName,
        middle_name: c.middleName || '',
        last_name: c.lastName,
        nickname: c.nickname || '',
        phone: c.phone,
        has_whatsapp: Boolean(c.hasWhatsapp),
        street: c.street,
        house_number: c.houseNumber || '',
        occupation: c.occupation,
        gender: c.gender,
        loan_officer_id: c.loanOfficerId || '',
        loan_officer_name: c.loanOfficerName || '',
        photo_url: c.photoUrl || '',
        status: c.status,
        loan_amount: latestLoan ? Number(latestLoan.totalPayable ?? latestLoan.principal ?? 0) : 0,
        loan_duration_days: latestLoan ? Number(latestLoan.durationDays || 30) : 30,
        loan_paid_amount: latestLoan ? Number(latestLoan.paidAmount || 0) : 0,
        loan_remaining_balance: latestLoan ? Number(latestLoan.remainingBalance || 0) : 0,
        loan_status: latestLoan?.status || null,
        loan_reference_no: latestLoan?.referenceNo || null,
        loan_repayment_frequency: repFreq,
        paid_today: paidToday,
        paid_in_cycle: paidInCycle,
        installment_amount: installmentAmount,
        loan_start_date: latestLoan?.startDate || null,
        loan_due_date: latestLoan?.dueDate || null,
        has_paid_today: paidToday > 0,
        has_paid_period: hasPaidPeriod,
        active_loans_count: activeLoans.length,
        current_debt: activeLoans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0),
        created_at: tsToIso(c.createdAt),
      };
    });

    if (params?.tab) {
      if (params.tab === 'Wapya') {
        rows = rows.filter(c => c.status === 'MPYA');
      } else if (params.tab === 'Pitishwa') {
        rows = rows.filter(c => c.status === 'PITISHWA' || c.loan_status === 'ACTIVE');
      } else if (params.tab === 'Maliza') {
        rows = rows.filter(
          c =>
            c.status === 'MALIZA' ||
            c.loan_status === 'PAID' ||
            (c.loan_status && Number(c.loan_remaining_balance) <= 0)
        );
      }
    }

    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      rows = rows.filter(
        c =>
          c.first_name.toLowerCase().includes(q) ||
          c.last_name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.nickname && c.nickname.toLowerCase().includes(q)) ||
          c.street.toLowerCase().includes(q)
      );
    }

    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return rows.slice(0, 150);
  },

  getCustomerCounts: async (branchId?: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_CUSTOMERS');
    const constraints = buildBranchQueryConstraints(user, branchId);
    if (!constraints) return { wote: 0, wapya: 0, pitishwa: 0, maliza: 0 };

    try {
      const snap = await getDocs(query(collection(db, 'customers'), ...constraints, limit(250)));
      const list = snap.docs.map(d => d.data());
      return {
        wote: list.length,
        wapya: list.filter(c => c.status === 'MPYA').length,
        pitishwa: list.filter(c => c.status === 'PITISHWA').length,
        maliza: list.filter(c => c.status === 'MALIZA').length,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'customers');
    }
  },

  checkCustomerDuplicate: async (phone: string, firstName?: string, lastName?: string, branchId?: string) => {
    const cleanPhone = (phone || '').trim();
    if (!cleanPhone) return { duplicates: [] };
    const user = await getCurrentUserProfile();
    const constraints = buildBranchQueryConstraints(user, branchId);
    if (!constraints) return { duplicates: [] };

    try {
      const snap = await getDocs(query(collection(db, 'customers'), ...constraints, limit(250)));
      const fLower = (firstName || '').trim().toLowerCase();
      const lLower = (lastName || '').trim().toLowerCase();
      const matches = snap.docs
        .map(d => d.data())
        .filter(
          c =>
            c.phone === cleanPhone ||
            (fLower && lLower && c.firstName?.toLowerCase() === fLower && c.lastName?.toLowerCase() === lLower)
        )
        .map(c => ({
          id: c.id,
          first_name: c.firstName,
          last_name: c.lastName,
          phone: c.phone,
          street: c.street,
          branch_name: c.branchName || '',
        }));
      return { duplicates: matches };
    } catch {
      return { duplicates: [] };
    }
  },

  getCustomer: async (id: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_CUSTOMERS');

    let cSnap;
    try {
      cSnap = await getDoc(doc(db, 'customers', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `customers/${id}`);
    }
    if (!cSnap.exists()) throw new Error('Mteja hakupatikana.');
    const c = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (c.companyId !== user.company_id || !isUserAllowedBranch(user, c.branchId))) {
      throw new Error('Huna ruhusa ya kufikia taarifa za mteja wa tawi hili.');
    }

    const scopeWhere = [where('companyId', '==', c.companyId), where('branchId', '==', c.branchId)];
    const [bSnap, compSnap, colSnap, guaSnap, loanSnap, repSnap, prodSnap] = await Promise.all([
      getDoc(doc(db, 'branches', c.branchId)).catch(() => null),
      getDoc(doc(db, 'companies', c.companyId)).catch(() => null),
      getDocs(query(collection(db, 'collaterals'), ...scopeWhere, where('customerId', '==', id), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'guarantors'), ...scopeWhere, where('customerId', '==', id), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'loans'), ...scopeWhere, where('customerId', '==', id), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'repayments'), ...scopeWhere, where('customerId', '==', id), limit(150))).catch(() => null),
      getDocs(query(collection(db, 'loanProducts'), where('companyId', '==', c.companyId), limit(100))).catch(() => null),
    ]);

    const branchData = bSnap?.exists() ? bSnap.data() : null;
    const compData = compSnap?.exists() ? compSnap.data() : null;
    const prodMap = new Map((prodSnap?.docs || []).map(p => [p.id, p.data()]));

    const allReps = (repSnap?.docs || [])
      .map(d => d.data())
      .sort((a, b) => tsToIso(b.createdAt).localeCompare(tsToIso(a.createdAt)));

    const today = todayIso();
    const loans = (loanSnap?.docs || [])
      .map(d => d.data())
      .sort((a, b) => tsToIso(b.createdAt).localeCompare(tsToIso(a.createdAt)))
      .map(l => {
        const prod = prodMap.get(l.productId);
        const repFreq = (prod?.repaymentFrequency || 'DAILY').toUpperCase();
        const cycleStart = computeCycleStartDate(l.startDate || today, repFreq, today);
        let paidToday = 0;
        let paidInCycle = 0;
        for (const r of allReps) {
          if (r.loanId === l.id && !r.isReversed) {
            const rDate = r.reportDate || getDatePart(r.createdAt);
            if (rDate === today) paidToday += Number(r.amount || 0);
            if (rDate >= cycleStart && rDate <= today) paidInCycle += Number(r.amount || 0);
          }
        }
        return {
          id: l.id,
          reference_no: l.referenceNo,
          customer_id: l.customerId,
          product_id: l.productId,
          product_name: l.productName || prod?.name || 'Mkopo',
          repayment_frequency: repFreq,
          principal: Number(l.principal || 0),
          interest_rate: Number(l.interestRate || 0),
          interest_calculation: l.interestCalculation,
          interest_amount: Number(l.interestAmount || 0),
          processing_fee: Number(l.processingFee || 0),
          total_payable: Number(l.totalPayable || 0),
          paid_amount: Number(l.paidAmount || 0),
          remaining_balance: Number(l.remainingBalance || 0),
          duration_days: Number(l.durationDays || 30),
          start_date: l.startDate,
          due_date: l.dueDate,
          status: l.status,
          paid_today: paidToday,
          paid_in_cycle: paidInCycle,
          created_at: tsToIso(l.createdAt),
        };
      });

    let totalDebt = 0;
    let totalPaid = 0;
    let outstandingBalance = 0;
    let totalPaidToday = 0;
    let totalPaidInCycle = 0;

    for (const l of loans) {
      totalDebt += l.total_payable;
      totalPaid += l.paid_amount;
      totalPaidToday += l.paid_today;
      totalPaidInCycle += l.paid_in_cycle;
      if (l.status === 'ACTIVE') outstandingBalance += l.remaining_balance;
    }

    const activeLoan = loans.find(l => l.status === 'ACTIVE') || loans[0] || null;
    const loanFreq = (activeLoan?.repayment_frequency || 'DAILY').toUpperCase();
    const isDaily = loanFreq === 'DAILY' || loanFreq === 'KILA SIKU';
    const hasPaidPeriod = isDaily ? totalPaidToday > 0 : totalPaidInCycle > 0;

    return {
      id: c.id,
      company_id: c.companyId,
      branch_id: c.branchId,
      branch_name: branchData?.name || c.branchName || '',
      region: branchData?.region || '',
      district: branchData?.district || '',
      company_name: compData?.name || '',
      first_name: c.firstName,
      middle_name: c.middleName || '',
      last_name: c.lastName,
      nickname: c.nickname || '',
      phone: c.phone,
      has_whatsapp: Boolean(c.hasWhatsapp),
      street: c.street,
      house_number: c.houseNumber || '',
      occupation: c.occupation,
      gender: c.gender,
      loan_officer_id: c.loanOfficerId || '',
      loan_officer_name: c.loanOfficerName || '',
      photo_url: c.photoUrl || '',
      status: c.status,
      created_at: tsToIso(c.createdAt),
      collaterals: (colSnap?.docs || []).map(d => {
        const x = d.data();
        return {
          id: x.id,
          customer_id: x.customerId,
          name: x.name,
          description: x.description || '',
          estimated_value: Number(x.estimatedValue || 0),
          photo_url: x.photoUrl || '',
          recorded_by: x.recordedBy,
          created_at: tsToIso(x.createdAt),
        };
      }),
      guarantors: (guaSnap?.docs || []).map(d => {
        const x = d.data();
        return {
          id: x.id,
          customer_id: x.customerId,
          full_name: x.fullName,
          phone: x.phone,
          has_whatsapp: Boolean(x.hasWhatsapp),
          street: x.street || '',
          district: x.district || '',
          occupation: x.occupation || '',
          relationship: x.relationship || '',
          photo_url: x.photoUrl || '',
          recorded_by: x.recordedBy,
          created_at: tsToIso(x.createdAt),
        };
      }),
      loans,
      repayments: allReps.map(r => ({
        id: r.id,
        receipt_no: r.receiptNo,
        loan_id: r.loanId,
        customer_id: r.customerId,
        amount: Number(r.amount || 0),
        transaction_type: r.transactionType,
        payment_method: r.paymentMethod,
        principal_portion: Number(r.principalPortion || 0),
        interest_portion: Number(r.interestPortion || 0),
        fine_portion: Number(r.finePortion || 0),
        debt_before: Number(r.debtBefore || 0),
        debt_after: Number(r.debtAfter || 0),
        details: r.details || '',
        recorded_by_name: r.recordedByName || '',
        is_reversed: Boolean(r.isReversed),
        created_at: tsToIso(r.createdAt),
      })),
      active_loan: activeLoan,
      paid_today: totalPaidToday,
      paid_in_cycle: totalPaidInCycle,
      has_paid_today: totalPaidToday > 0,
      has_paid_period: hasPaidPeriod,
      loan_repayment_frequency: loanFreq,
      totals: {
        totalDebt,
        totalPaid,
        outstandingBalance,
        totalPaidToday,
        totalPaidInCycle,
        hasPaidToday: totalPaidToday > 0,
        hasPaidPeriod,
      },
    };
  },

  createCustomer: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'REGISTER_CUSTOMERS');

    const targetBranchId = cleanBranchParam(data.branch_id);
    if (!targetBranchId) {
      throw new Error(
        'Ili kusajili mteja lazima uingie kwenye tawi husika kwanza ili kuepusha kuchanganya wateja kwenye matawi ambayo sio yao.'
      );
    }

    let firstName = (data.first_name || '').trim();
    let middleName = (data.middle_name || '').trim();
    let lastName = (data.last_name || '').trim();
    if (!firstName && data.full_name) {
      const parts = String(data.full_name).trim().split(/\s+/);
      if (parts.length === 1) {
        firstName = parts[0];
        lastName = parts[0];
      } else if (parts.length === 2) {
        firstName = parts[0];
        lastName = parts[1];
      } else {
        firstName = parts[0];
        middleName = parts.slice(1, -1).join(' ');
        lastName = parts[parts.length - 1];
      }
    }

    const phone = (data.phone || '').trim();
    const street = (data.street || '').trim();
    const occupation = (data.occupation || '').trim();
    const gender = data.gender === 'KE' ? 'KE' : 'ME';

    if (!firstName || !lastName || !phone || !street || !occupation) {
      throw new Error('Tafadhali jaza taarifa zote za lazima (Jina, Simu, Mtaa, Kazi, Tawi).');
    }

    const cleanedPhone = phone.replace(/[^0-9]/g, '');
    if (cleanedPhone.length < 7) {
      throw new Error('Namba ya simu si sahihi. Weka namba kamili ya simu.');
    }

    const bSnap = await getDoc(doc(db, 'branches', targetBranchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, targetBranchId))) {
      throw new Error('Huna ruhusa ya kusajili mteja kwenye tawi hili.');
    }

    const hasUnits = await checkBranchHasUnits(targetBranchId);
    if (!hasUnits) {
      throw new Error(
        'Tawi hili halina Units (salio la siku). Mfumo umezuiwa kurekodi miamala mipya mpaka Units ziongezwe na Super Admin.'
      );
    }

    const loanPrincipal = Number(data.principal_amount || data.kopa_kiasi || 0);
    const productId = (data.product_id || '').trim();
    const hasInitialLoan = Boolean(productId && loanPrincipal > 0);
    const initialStatus = hasInitialLoan ? 'PITISHWA' : 'MPYA';

    const photoUrl =
      typeof data.photo_url === 'string' && data.photo_url.length > 0 && data.photo_url.length <= 16384
        ? data.photo_url
        : undefined;

    let loanOfficerName = user.full_name || user.username;
    const officerId = (data.loan_officer_id || user.id).trim();
    if (officerId && officerId !== user.id) {
      try {
        const offSnap = await getDoc(doc(db, 'users', officerId));
        if (offSnap.exists()) loanOfficerName = offSnap.data().fullName || loanOfficerName;
      } catch {
        // Fallback
      }
    }

    const customerId = makeId('cust', 'customers');
    const batch = writeBatch(db);

    batch.set(
      doc(db, 'customers', customerId),
      stripUndefined({
        id: customerId,
        companyId: branch.companyId,
        branchId: targetBranchId,
        branchName: branch.name,
        firstName,
        ...(middleName ? { middleName } : {}),
        lastName,
        ...(data.nickname ? { nickname: String(data.nickname).trim() } : {}),
        phone,
        hasWhatsapp: data.has_whatsapp === true || data.has_whatsapp === 'true',
        street,
        ...(data.house_number ? { houseNumber: String(data.house_number).trim() } : {}),
        occupation,
        gender,
        loanOfficerId: officerId,
        ...(loanOfficerName ? { loanOfficerName } : {}),
        ...(photoUrl ? { photoUrl } : {}),
        status: initialStatus,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    let loanId: string | null = null;
    if (hasInitialLoan) {
      const pSnap = await getDoc(doc(db, 'loanProducts', productId));
      if (pSnap.exists()) {
        const prod = pSnap.data();
        const interestRate = Number(prod.interestRate || 0);
        const durationDays = Number(prod.durationDays || 30);
        const procPct = Number(prod.processingFeePercentage || 0);
        const interestAmount = Math.round(loanPrincipal * (interestRate / 100));
        const processingFee = Math.round(loanPrincipal * (procPct / 100));
        const totalPayable = loanPrincipal + interestAmount;

        const startDateStr = (data.start_date || todayIso()).slice(0, 10);
        const sDate = new Date(`${startDateStr}T00:00:00Z`);
        const dDate = new Date(sDate.getTime() + durationDays * 86400000);
        const dueDateStr = dDate.toISOString().split('T')[0];

        loanId = makeId('loan', 'loans');
        const refNo = `L-${Date.now().toString().slice(-6)}`;

        batch.set(
          doc(db, 'loans', loanId),
          stripUndefined({
            id: loanId,
            referenceNo: refNo,
            customerId,
            companyId: branch.companyId,
            branchId: targetBranchId,
            productId,
            productName: prod.name,
            principal: loanPrincipal,
            interestRate,
            interestCalculation: prod.interestCalculation || 'FLAT',
            interestAmount,
            processingFee,
            totalPayable,
            paidAmount: 0,
            remainingBalance: totalPayable,
            durationDays,
            startDate: startDateStr,
            dueDate: dueDateStr,
            approvedBy: user.username || user.full_name,
            loanOfficerId: officerId,
            status: 'ACTIVE',
            createdBy: user.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `customers/${customerId}`);
    }

    await logAudit(
      user,
      'REGISTER_CUSTOMER',
      `Mteja mpya amesajiliwa: ${firstName} ${lastName} (${phone})`,
      customerId,
      targetBranchId,
      branch.name,
      branch.companyId
    );

    return { success: true, customerId, loanId };
  },

  updateCustomer: async (id: string, data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'EDIT_CUSTOMERS');

    const cRef = doc(db, 'customers', id);
    const cSnap = await getDoc(cRef);
    if (!cSnap.exists()) throw new Error('Mteja hakupatikana.');
    const existing = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (existing.companyId !== user.company_id || !isUserAllowedBranch(user, existing.branchId))) {
      throw new Error('Huna ruhusa ya kuhariri mteja wa tawi hili.');
    }

    const updates: Record<string, any> = { updatedAt: serverTimestamp() };
    if (data.first_name !== undefined) updates.firstName = String(data.first_name).trim();
    if (data.middle_name !== undefined && data.middle_name !== '') updates.middleName = String(data.middle_name).trim();
    if (data.last_name !== undefined) updates.lastName = String(data.last_name).trim();
    if (data.nickname !== undefined && data.nickname !== '') updates.nickname = String(data.nickname).trim();
    if (data.phone !== undefined) updates.phone = String(data.phone).trim();
    if (data.has_whatsapp !== undefined) updates.hasWhatsapp = Boolean(data.has_whatsapp);
    if (data.street !== undefined) updates.street = String(data.street).trim();
    if (data.house_number !== undefined && data.house_number !== '') updates.houseNumber = String(data.house_number).trim();
    if (data.occupation !== undefined) updates.occupation = String(data.occupation).trim();
    if (data.gender !== undefined) updates.gender = data.gender === 'KE' ? 'KE' : 'ME';
    if (data.status !== undefined) updates.status = data.status;
    if (typeof data.photo_url === 'string' && data.photo_url.length > 0 && data.photo_url.length <= 16384) {
      updates.photoUrl = data.photo_url;
    }

    try {
      await updateDoc(cRef, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customers/${id}`);
    }

    await logAudit(
      user,
      'EDIT_CUSTOMER',
      `Taarifa za mteja zimehaririwa: ${updates.firstName || existing.firstName} ${updates.lastName || existing.lastName}`,
      id,
      existing.branchId,
      existing.branchName,
      existing.companyId
    );
    return { success: true };
  },

  addCollateral: async (customerId: string, data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'EDIT_CUSTOMERS');

    if (!data.name || data.estimated_value === undefined) {
      throw new Error('Tafadhali jaza jina la dhamana na thamani yake.');
    }

    const cSnap = await getDoc(doc(db, 'customers', customerId));
    if (!cSnap.exists()) throw new Error('Mteja hakupatikana.');
    const cust = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (cust.companyId !== user.company_id || !isUserAllowedBranch(user, cust.branchId))) {
      throw new Error('Huna ruhusa ya kuongeza dhamana kwenye mteja wa tawi hili.');
    }

    const colId = makeId('col', 'collaterals');
    const photoUrl =
      typeof data.photo_url === 'string' && data.photo_url.length > 0 && data.photo_url.length <= 16384
        ? data.photo_url
        : undefined;

    try {
      await setDoc(
        doc(db, 'collaterals', colId),
        stripUndefined({
          id: colId,
          customerId,
          companyId: cust.companyId,
          branchId: cust.branchId,
          name: String(data.name).trim(),
          ...(data.description ? { description: String(data.description).trim() } : {}),
          estimatedValue: Number(data.estimated_value),
          ...(photoUrl ? { photoUrl } : {}),
          recordedBy: user.username || user.full_name || user.id,
          createdAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `collaterals/${colId}`);
    }

    await logAudit(
      user,
      'ADD_COLLATERAL',
      `Dhamana imeongezwa: ${data.name}`,
      colId,
      cust.branchId,
      cust.branchName,
      cust.companyId
    );
    return { success: true, colId };
  },

  addGuarantor: async (customerId: string, data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'EDIT_CUSTOMERS');

    if (!data.full_name || !data.phone) {
      throw new Error('Tafadhali jaza jina la mdhamini na namba ya simu.');
    }

    const cSnap = await getDoc(doc(db, 'customers', customerId));
    if (!cSnap.exists()) throw new Error('Mteja hakupatikana.');
    const cust = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (cust.companyId !== user.company_id || !isUserAllowedBranch(user, cust.branchId))) {
      throw new Error('Huna ruhusa ya kuongeza mdhamini kwenye mteja wa tawi hili.');
    }

    const guaId = makeId('gua', 'guarantors');
    const photoUrl =
      typeof data.photo_url === 'string' && data.photo_url.length > 0 && data.photo_url.length <= 16384
        ? data.photo_url
        : undefined;

    try {
      await setDoc(
        doc(db, 'guarantors', guaId),
        stripUndefined({
          id: guaId,
          customerId,
          companyId: cust.companyId,
          branchId: cust.branchId,
          fullName: String(data.full_name).trim(),
          phone: String(data.phone).trim(),
          hasWhatsapp: data.has_whatsapp === true,
          ...(data.street ? { street: String(data.street).trim() } : {}),
          ...(data.district ? { district: String(data.district).trim() } : {}),
          ...(data.occupation ? { occupation: String(data.occupation).trim() } : {}),
          ...(data.relationship ? { relationship: String(data.relationship).trim() } : {}),
          ...(photoUrl ? { photoUrl } : {}),
          recordedBy: user.username || user.full_name || user.id,
          createdAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `guarantors/${guaId}`);
    }

    await logAudit(
      user,
      'ADD_GUARANTOR',
      `Mdhamini ameongezwa: ${data.full_name}`,
      guaId,
      cust.branchId,
      cust.branchName,
      cust.companyId
    );
    return { success: true, guaId };
  },

  // =========================================================================
  // 5. LOAN PRODUCTS & LOANS
  // =========================================================================
  getLoanProducts: async (companyIdParam?: string) => {
    const user = await getCurrentUserProfile();
    const companyId = user.role === 'SUPER_ADMIN' ? companyIdParam || user.company_id : user.company_id;
    if (!companyId && user.role !== 'SUPER_ADMIN') return [];

    try {
      const q = companyId
        ? query(collection(db, 'loanProducts'), where('companyId', '==', companyId), limit(150))
        : query(collection(db, 'loanProducts'), limit(150));
      const snap = await getDocs(q);
      return snap.docs
        .map(d => {
          const p = d.data();
          return {
            id: p.id,
            company_id: p.companyId,
            name: p.name,
            min_amount: Number(p.minAmount || 0),
            max_amount: Number(p.maxAmount || 0),
            interest_calculation: p.interestCalculation,
            interest_rate: Number(p.interestRate || 0),
            duration_days: Number(p.durationDays || 30),
            repayment_frequency: p.repaymentFrequency || 'DAILY',
            processing_fee_percentage: Number(p.processingFeePercentage || 0),
            penalty_per_day: Number(p.penaltyPerDay || 0),
            is_active: p.isActive !== false,
            created_at: tsToIso(p.createdAt),
          };
        })
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'loanProducts');
    }
  },

  createLoanProduct: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_LOAN_PRODUCTS');

    let companyId = user.role === 'SUPER_ADMIN' ? data.company_id || user.company_id : user.company_id;
    if (!companyId && user.role === 'SUPER_ADMIN') {
      const cSnap = await getDocs(query(collection(db, 'companies'), limit(1)));
      companyId = cSnap.docs[0]?.id;
    }

    if (!data.name || !data.interest_calculation || data.interest_rate === undefined || !data.duration_days || !companyId) {
      throw new Error('Tafadhali jaza taarifa zote za bidhaa ya mkopo.');
    }

    const prodId = makeId('prod', 'loanProducts');
    try {
      await setDoc(doc(db, 'loanProducts', prodId), {
        id: prodId,
        companyId,
        name: String(data.name).trim(),
        minAmount: Number(data.min_amount ?? 50000),
        maxAmount: Number(data.max_amount ?? 5000000),
        interestCalculation: data.interest_calculation === 'REDUCING_BALANCE' ? 'REDUCING_BALANCE' : 'FLAT',
        interestRate: Number(data.interest_rate),
        durationDays: Number(data.duration_days),
        repaymentFrequency: data.repayment_frequency || 'DAILY',
        processingFeePercentage: Number(data.processing_fee_percentage ?? 0),
        penaltyPerDay: Number(data.penalty_per_day ?? 1000),
        isActive: true,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `loanProducts/${prodId}`);
    }

    await logAudit(user, 'CREATE_LOAN_PRODUCT', `Bidhaa mpya ya mkopo: ${data.name}`, prodId, undefined, undefined, companyId);
    return { success: true, prodId };
  },

  getLoans: async (params?: any) => {
    const user = await getCurrentUserProfile();
    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) return [];

    try {
      const [loanSnap, custSnap, prodSnap, branchesList, usersSnap] = await Promise.all([
        getDocs(query(collection(db, 'loans'), ...constraints, limit(250))),
        getDocs(query(collection(db, 'customers'), ...constraints, limit(250))).catch(() => null),
        user.company_id
          ? getDocs(query(collection(db, 'loanProducts'), where('companyId', '==', user.company_id), limit(100)))
          : getDocs(query(collection(db, 'loanProducts'), limit(100))),
        fetchAccessibleBranches(user),
        user.company_id
          ? getDocs(query(collection(db, 'users'), where('companyId', '==', user.company_id), limit(250))).catch(() => null)
          : Promise.resolve(null),
      ]);

      const custMap = new Map((custSnap?.docs || []).map(d => [d.id, d.data()]));
      const prodMap = new Map(prodSnap.docs.map(d => [d.id, d.data()]));
      const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
      const userMap = new Map((usersSnap?.docs || []).map(d => [d.id, d.data()]));

      let rows = loanSnap.docs.map(d => {
        const l = d.data();
        const c = custMap.get(l.customerId);
        const p = prodMap.get(l.productId);
        const u = userMap.get(l.loanOfficerId);
        return {
          id: l.id,
          reference_no: l.referenceNo,
          customer_id: l.customerId,
          company_id: l.companyId,
          branch_id: l.branchId,
          product_id: l.productId,
          first_name: c?.firstName || 'Mteja',
          last_name: c?.lastName || '',
          phone: c?.phone || '',
          nickname: c?.nickname || '',
          product_name: l.productName || p?.name || 'Mkopo',
          branch_name: branchMap.get(l.branchId) || c?.branchName || '',
          officer_name: u?.fullName || l.approvedBy || '',
          principal: Number(l.principal || 0),
          interest_rate: Number(l.interestRate || 0),
          interest_calculation: l.interestCalculation,
          interest_amount: Number(l.interestAmount || 0),
          processing_fee: Number(l.processingFee || 0),
          total_payable: Number(l.totalPayable || 0),
          paid_amount: Number(l.paidAmount || 0),
          remaining_balance: Number(l.remainingBalance || 0),
          duration_days: Number(l.durationDays || 30),
          start_date: l.startDate,
          due_date: l.dueDate,
          status: l.status,
          repayment_schedule: l.repaymentSchedule || [],
          created_at: tsToIso(l.createdAt),
        };
      });

      if (params?.status) {
        rows = rows.filter(l => l.status === params.status);
      }
      if (params?.search?.trim()) {
        const q = params.search.trim().toLowerCase();
        rows = rows.filter(
          l =>
            l.reference_no.toLowerCase().includes(q) ||
            l.first_name.toLowerCase().includes(q) ||
            l.last_name.toLowerCase().includes(q) ||
            l.phone.toLowerCase().includes(q)
        );
      }

      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, 150);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'loans');
    }
  },

  issueLoan: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'APPROVE_LOANS');

    const { customer_id, product_id, principal_amount, start_date } = data;
    const principal = Number(principal_amount);
    if (!customer_id || !product_id || isNaN(principal) || principal <= 0) {
      throw new Error('Tafadhali jaza mteja, bidhaa ya mkopo na kiasi sahihi cha mkopo.');
    }

    const cSnap = await getDoc(doc(db, 'customers', customer_id));
    if (!cSnap.exists()) throw new Error('Mteja hakupatikana.');
    const customer = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (customer.companyId !== user.company_id || !isUserAllowedBranch(user, customer.branchId))) {
      throw new Error('Huna ruhusa ya kuidhinisha mkopo kwenye tawi hili.');
    }

    const bSnap = await getDoc(doc(db, 'branches', customer.branchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    const hasUnits = await checkBranchHasUnits(customer.branchId);
    if (!hasUnits) {
      throw new Error(
        'Tawi hili limezuiwa kutoa mikopo mipya kwa sababu Units (siku za huduma) zimeisha. Tafadhali wasiliana na Msimamizi Mkuu kuongeza Units.'
      );
    }

    if (principal < Number(branch.minLoan || 0) || principal > Number(branch.maxLoan || 0)) {
      throw new Error(
        `Kiasi cha mkopo (TZS ${principal.toLocaleString()}) kiko nje ya viwango vya tawi hili (Chini: TZS ${Number(
          branch.minLoan || 0
        ).toLocaleString()}, Juu: TZS ${Number(branch.maxLoan || 0).toLocaleString()}).`
      );
    }

    const scopeWhere = [
      where('companyId', '==', customer.companyId),
      where('branchId', '==', customer.branchId),
      where('customerId', '==', customer_id),
    ];
    if (branch.collateralRequired !== false) {
      const colSnap = await getDocs(query(collection(db, 'collaterals'), ...scopeWhere, limit(1)));
      if (colSnap.empty) {
        throw new Error('Tawi hili linahitaji dhamana angalau moja kabla ya kuidhinisha mkopo.');
      }
    }
    if (branch.guarantorRequired !== false) {
      const guaSnap = await getDocs(query(collection(db, 'guarantors'), ...scopeWhere, limit(1)));
      if (guaSnap.empty) {
        throw new Error('Tawi hili linahitaji mdhamini angalau mmoja kabla ya kuidhinisha mkopo.');
      }
    }

    const pSnap = await getDoc(doc(db, 'loanProducts', product_id));
    if (!pSnap.exists()) throw new Error('Bidhaa ya mkopo haikupatikana.');
    const prod = pSnap.data();

    const rate = Number(prod.interestRate || 0);
    const durationDays = Number(prod.durationDays || 30);
    let interestAmount = 0;
    if (prod.interestCalculation === 'REDUCING_BALANCE') {
      interestAmount = Math.round((principal * rate * (durationDays / 30)) / 100);
    } else {
      interestAmount = Math.round((principal * rate) / 100);
    }
    const processingFee = Math.round((principal * Number(prod.processingFeePercentage || 0)) / 100);
    const totalPayable = principal + interestAmount;

    const startDateStr = (start_date || todayIso()).slice(0, 10);
    const sDateObj = new Date(`${startDateStr}T00:00:00Z`);
    const dueDateStr = new Date(sDateObj.getTime() + durationDays * 86400000).toISOString().split('T')[0];

    const schedule: any[] = [];
    const dailyInstallment = Math.round(totalPayable / Math.max(1, durationDays));
    for (let day = 1; day <= Math.min(durationDays, 30); day++) {
      const dayDate = new Date(sDateObj.getTime() + day * 86400000).toISOString().split('T')[0];
      schedule.push({ day, date: dayDate, amountDue: dailyInstallment, status: 'PENDING' });
    }

    const refNo = `MKP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const loanId = makeId('loan', 'loans');
    const today = todayIso();
    const bkkId = `bkk_${customer.branchId}_${today}`;

    const existingBkkSnap = await getDoc(doc(db, 'bakikuuDays', bkkId)).catch(() => null);

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'loans', loanId),
      stripUndefined({
        id: loanId,
        referenceNo: refNo,
        customerId: customer_id,
        companyId: customer.companyId,
        branchId: customer.branchId,
        productId: product_id,
        productName: prod.name,
        principal,
        interestRate: rate,
        interestCalculation: prod.interestCalculation || 'FLAT',
        interestAmount,
        processingFee,
        totalPayable,
        paidAmount: 0,
        remainingBalance: totalPayable,
        durationDays,
        startDate: startDateStr,
        dueDate: dueDateStr,
        approvedBy: user.username || user.full_name,
        loanOfficerId: user.id,
        status: 'ACTIVE',
        repaymentSchedule: schedule,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    batch.update(doc(db, 'customers', customer_id), {
      status: 'PITISHWA',
      updatedAt: serverTimestamp(),
    });

    if (existingBkkSnap && existingBkkSnap.exists()) {
      const bd = existingBkkSnap.data();
      if (!bd.isClosed) {
        batch.update(doc(db, 'bakikuuDays', bkkId), {
          disbursementAmount: Number(bd.disbursementAmount || 0) + principal,
          closingBalance: Number(bd.closingBalance || 0) - principal,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(doc(db, 'bakikuuDays', bkkId), {
        id: bkkId,
        companyId: customer.companyId,
        branchId: customer.branchId,
        reportDate: today,
        openingBalance: 0,
        incomeAmount: 0,
        expenseAmount: 0,
        disbursementAmount: principal,
        principalRepaid: 0,
        interestRepaid: 0,
        finesCollected: 0,
        closingBalance: -principal,
        isClosed: false,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `loans/${loanId}`);
    }

    await logAudit(
      user,
      'APPROVE_LOAN',
      `Mkopo namba ${refNo} (TZS ${principal.toLocaleString()}) umeidhinishwa kwa ${customer.firstName} ${customer.lastName}`,
      loanId,
      customer.branchId,
      branch.name,
      customer.companyId
    );

    return {
      success: true,
      loanId,
      referenceNo: refNo,
      reference_no: refNo,
      principal,
      interestAmount,
      totalPayable,
      dueDate: dueDateStr,
    };
  },

  // =========================================================================
  // 6. REPAYMENTS & FINES
  // =========================================================================
  recordRepayment: async (data: any): Promise<{
    success: boolean;
    duplicateWarning?: boolean;
    message?: string;
    receipt_no?: string;
    receipt?: ReceiptData;
  }> => {
    const user = await getCurrentUserProfile();
    const {
      loan_id,
      amount,
      transaction_type,
      payment_method,
      details,
      idempotency_key,
      allow_same_day_duplicate,
    } = data;

    const tType = transaction_type === 'FAINI' ? 'FAINI' : 'REJESHO';
    if (tType === 'FAINI') {
      if (user.role !== 'SUPER_ADMIN' && user.role !== 'COMPANY_ADMIN' && !user.permissions?.includes('RECEIVE_FINES') && !user.permissions?.includes('RECEIVE_REPAYMENTS')) {
        throw new Error('Huna ruhusa ya kupokea faini.');
      }
    } else {
      assertPermission(user, 'RECEIVE_REPAYMENTS');
    }

    const paymentAmount = Number(amount);
    if (!loan_id || isNaN(paymentAmount) || paymentAmount <= 0) {
      throw new Error('Tafadhali weka namba ya mkopo na kiasi sahihi cha malipo.');
    }

    const lSnap = await getDoc(doc(db, 'loans', loan_id));
    if (!lSnap.exists()) throw new Error('Mkopo haukupatikana.');
    const loan = lSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (loan.companyId !== user.company_id || !isUserAllowedBranch(user, loan.branchId))) {
      throw new Error('Huna ruhusa ya kupokea malipo kwenye tawi hili.');
    }

    const hasUnits = await checkBranchHasUnits(loan.branchId);
    if (!hasUnits) {
      throw new Error('Tawi hili halina Units (siku za huduma). Mfumo umezuiwa kupokea malipo mpaka Units ziongezwe.');
    }

    const today = todayIso();
    const existingRepsSnap = await getDocs(
      query(
        collection(db, 'repayments'),
        where('companyId', '==', loan.companyId),
        where('branchId', '==', loan.branchId),
        where('loanId', '==', loan_id),
        limit(100)
      )
    );

    if (idempotency_key) {
      const hit = existingRepsSnap.docs.find(d => d.data().idempotencyKey === idempotency_key);
      if (hit) {
        return {
          success: true,
          receipt_no: hit.data().receiptNo,
          message: 'Muamala huu ulisharekodiwa awali.',
        };
      }
    }

    if (!allow_same_day_duplicate) {
      const dup = existingRepsSnap.docs.find(d => {
        const r = d.data();
        return !r.isReversed && (r.reportDate || getDatePart(r.createdAt)) === today && Number(r.amount) === paymentAmount;
      });
      if (dup) {
        return {
          success: false,
          duplicateWarning: true,
          receipt_no: dup.data().receiptNo,
          message: `Tahadhari: Kiasi cha TZS ${paymentAmount.toLocaleString()} kimeshalipwa leo kwa mkopo huu (Stakabadhi: ${dup.data().receiptNo}).`,
        };
      }
    }

    const debtBefore = Number(loan.remainingBalance || 0);
    let debtAfter = debtBefore;
    let principalPortion = 0;
    let interestPortion = 0;
    let finePortion = 0;

    if (tType === 'REJESHO') {
      debtAfter = Math.max(0, debtBefore - paymentAmount);
      const totalP = Number(loan.principal || 0);
      const totalI = Number(loan.interestAmount || 0);
      const ratio = totalP / (totalP + totalI || 1);
      principalPortion = Math.round(paymentAmount * ratio);
      interestPortion = paymentAmount - principalPortion;
    } else {
      finePortion = paymentAmount;
    }

    const receiptNo = `STK-${Math.floor(100000 + Math.random() * 900000)}`;
    const repaymentId = makeId('rep', 'repayments');
    const pMethod = (payment_method || 'CASH').trim();
    const newPaidAmount = Number(loan.paidAmount || 0) + (tType === 'REJESHO' ? paymentAmount : 0);
    const newStatus = debtAfter === 0 ? 'PAID' : 'ACTIVE';

    const bkkId = `bkk_${loan.branchId}_${today}`;
    const [existingBkkSnap, otherLoansSnap] = await Promise.all([
      getDoc(doc(db, 'bakikuuDays', bkkId)).catch(() => null),
      newStatus === 'PAID'
        ? getDocs(
            query(
              collection(db, 'loans'),
              where('companyId', '==', loan.companyId),
              where('branchId', '==', loan.branchId),
              where('customerId', '==', loan.customerId),
              where('status', '==', 'ACTIVE'),
              limit(20)
            )
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'repayments', repaymentId),
      stripUndefined({
        id: repaymentId,
        receiptNo,
        ...(idempotency_key ? { idempotencyKey: String(idempotency_key) } : {}),
        loanId: loan.id,
        customerId: loan.customerId,
        companyId: loan.companyId,
        branchId: loan.branchId,
        amount: paymentAmount,
        transactionType: tType,
        paymentMethod: pMethod,
        principalPortion,
        interestPortion,
        finePortion,
        debtBefore,
        debtAfter,
        ...(details ? { details: String(details).trim() } : {}),
        recordedBy: user.id,
        recordedByName: user.full_name || user.username,
        isReversed: false,
        reportDate: today,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    batch.update(doc(db, 'loans', loan.id), {
      remainingBalance: debtAfter,
      paidAmount: newPaidAmount,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });

    if (newStatus === 'PAID') {
      const otherActive = (otherLoansSnap?.docs || []).filter(d => d.id !== loan.id);
      if (otherActive.length === 0) {
        batch.update(doc(db, 'customers', loan.customerId), {
          status: 'MALIZA',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (existingBkkSnap && existingBkkSnap.exists()) {
      const bd = existingBkkSnap.data();
      if (!bd.isClosed) {
        batch.update(doc(db, 'bakikuuDays', bkkId), {
          principalRepaid: Number(bd.principalRepaid || 0) + principalPortion,
          interestRepaid: Number(bd.interestRepaid || 0) + interestPortion,
          finesCollected: Number(bd.finesCollected || 0) + finePortion,
          closingBalance: Number(bd.closingBalance || 0) + paymentAmount,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(doc(db, 'bakikuuDays', bkkId), {
        id: bkkId,
        companyId: loan.companyId,
        branchId: loan.branchId,
        reportDate: today,
        openingBalance: 0,
        incomeAmount: 0,
        expenseAmount: 0,
        disbursementAmount: 0,
        principalRepaid: principalPortion,
        interestRepaid: interestPortion,
        finesCollected: finePortion,
        closingBalance: paymentAmount,
        isClosed: false,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `repayments/${repaymentId}`);
    }

    const [custSnap, branchSnap, compSnap] = await Promise.all([
      getDoc(doc(db, 'customers', loan.customerId)).catch(() => null),
      getDoc(doc(db, 'branches', loan.branchId)).catch(() => null),
      getDoc(doc(db, 'companies', loan.companyId)).catch(() => null),
    ]);
    const cust = custSnap?.exists() ? custSnap.data() : null;
    const br = branchSnap?.exists() ? branchSnap.data() : null;
    const comp = compSnap?.exists() ? compSnap.data() : null;

    await logAudit(
      user,
      'RECEIVE_PAYMENT',
      `Malipo ya ${tType} ya TZS ${paymentAmount.toLocaleString()} yamepokelewa. Stakabadhi: ${receiptNo}`,
      repaymentId,
      loan.branchId,
      br?.name,
      loan.companyId
    );

    return {
      success: true,
      receipt: {
        receiptNo,
        date: new Date().toISOString(),
        customerName: cust ? `${cust.firstName} ${cust.lastName}` : 'Mteja',
        customerPhone: cust?.phone || '',
        loanReference: loan.referenceNo,
        branchName: br?.name || '',
        companyName: comp?.name || '',
        transactionType: tType,
        paymentMethod: pMethod,
        amountReceived: paymentAmount,
        debtBefore,
        debtAfter,
        receivedBy: user.full_name || user.username,
        details: details || '',
      },
    };
  },

  // =========================================================================
  // 7. TRANSACTIONS
  // =========================================================================
  getTransactions: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_TRANSACTIONS');

    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) return [];

    try {
      const [repSnap, custSnap, loanSnap, branchesList, compSnap] = await Promise.all([
        getDocs(query(collection(db, 'repayments'), ...constraints, limit(250))),
        getDocs(query(collection(db, 'customers'), ...constraints, limit(250))).catch(() => null),
        getDocs(query(collection(db, 'loans'), ...constraints, limit(250))).catch(() => null),
        fetchAccessibleBranches(user),
        user.company_id ? getDoc(doc(db, 'companies', user.company_id)).catch(() => null) : Promise.resolve(null),
      ]);

      const custMap = new Map((custSnap?.docs || []).map(d => [d.id, d.data()]));
      const loanMap = new Map((loanSnap?.docs || []).map(d => [d.id, d.data()]));
      const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
      const compName = compSnap?.exists() ? compSnap.data().name : '';
      const today = todayIso();

      let rows = repSnap.docs.map(d => {
        const r = d.data();
        const c = custMap.get(r.customerId);
        const l = loanMap.get(r.loanId);
        const createdIso = tsToIso(r.createdAt);
        return {
          id: r.id,
          receipt_no: r.receiptNo,
          loan_id: r.loanId,
          customer_id: r.customerId,
          first_name: c?.firstName || '',
          last_name: c?.lastName || '',
          phone: c?.phone || '',
          loan_reference: l?.referenceNo || '',
          due_date: l?.dueDate || '',
          branch_id: r.branchId,
          branch_name: branchMap.get(r.branchId) || '',
          company_name: compName,
          amount: Number(r.amount || 0),
          transaction_type: r.transactionType,
          payment_method: r.paymentMethod,
          principal_portion: Number(r.principalPortion || 0),
          interest_portion: Number(r.interestPortion || 0),
          fine_portion: Number(r.finePortion || 0),
          debt_before: Number(r.debtBefore || 0),
          debt_after: Number(r.debtAfter || 0),
          details: r.details || '',
          recorded_by_name: r.recordedByName || '',
          is_reversed: Boolean(r.isReversed),
          report_date: r.reportDate || getDatePart(r.createdAt),
          created_at: createdIso,
        };
      });

      if (params?.customerId) rows = rows.filter(r => r.customer_id === params.customerId);
      if (params?.type) rows = rows.filter(r => r.transaction_type === params.type);
      if (params?.method) rows = rows.filter(r => r.payment_method === params.method);
      if (params?.todayOnly === 'true' || params?.todayOnly === true) {
        rows = rows.filter(r => r.report_date === today);
      } else {
        if (params?.startDate) rows = rows.filter(r => r.report_date >= params.startDate);
        if (params?.endDate) rows = rows.filter(r => r.report_date <= params.endDate);
      }

      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, 150);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'repayments');
    }
  },

  // =========================================================================
  // 8. INCOME, EXPENSES & CATEGORIES
  // =========================================================================
  getIncome: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_INCOME');

    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) return [];

    try {
      const [snap, branchesList] = await Promise.all([
        getDocs(query(collection(db, 'incomes'), ...constraints, limit(200))),
        fetchAccessibleBranches(user),
      ]);
      const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
      let rows = snap.docs.map(d => {
        const i = d.data();
        return {
          id: i.id,
          company_id: i.companyId,
          branch_id: i.branchId,
          branch_name: branchMap.get(i.branchId) || '',
          amount: Number(i.amount || 0),
          category: i.category,
          payment_method: i.paymentMethod,
          details: i.details || '',
          recorded_by_name: i.recordedByName || '',
          is_reversed: Boolean(i.isReversed),
          report_date: i.reportDate || getDatePart(i.createdAt),
          created_at: tsToIso(i.createdAt),
        };
      });
      if (params?.category) rows = rows.filter(r => r.category === params.category);
      if (params?.startDate) rows = rows.filter(r => r.report_date >= params.startDate);
      if (params?.endDate) rows = rows.filter(r => r.report_date <= params.endDate);
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, 100);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'incomes');
    }
  },

  addIncome: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'ADD_INCOME');

    const incomeAmount = Number(data.amount);
    let targetBranchId = cleanBranchParam(data.branch_id);
    if (!targetBranchId && user.branch_ids?.length) {
      targetBranchId = user.branch_ids[0];
    }
    if (!targetBranchId) {
      const branchesList = await fetchAccessibleBranches(user);
      targetBranchId = branchesList.find(b => b.isActive !== false)?.id || branchesList[0]?.id || null;
    }
    if (!targetBranchId || isNaN(incomeAmount) || incomeAmount <= 0 || !data.category) {
      throw new Error('Tafadhali jaza kiasi, kitengo (category) na tawi.');
    }

    const bSnap = await getDoc(doc(db, 'branches', targetBranchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, targetBranchId))) {
      throw new Error('Huna ruhusa ya kurekodi mapato kwenye tawi hili.');
    }

    const incId = makeId('inc', 'incomes');
    const today = todayIso();
    const bkkId = `bkk_${targetBranchId}_${today}`;
    const existingBkk = await getDoc(doc(db, 'bakikuuDays', bkkId)).catch(() => null);

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'incomes', incId),
      stripUndefined({
        id: incId,
        companyId: branch.companyId,
        branchId: targetBranchId,
        amount: incomeAmount,
        category: String(data.category).trim(),
        paymentMethod: String(data.payment_method || 'CASH').trim(),
        ...(data.details ? { details: String(data.details).trim() } : {}),
        recordedBy: user.id,
        recordedByName: user.full_name || user.username,
        isReversed: false,
        reportDate: today,
        createdAt: serverTimestamp(),
      })
    );

    if (existingBkk && existingBkk.exists()) {
      const bd = existingBkk.data();
      if (!bd.isClosed) {
        batch.update(doc(db, 'bakikuuDays', bkkId), {
          incomeAmount: Number(bd.incomeAmount || 0) + incomeAmount,
          closingBalance: Number(bd.closingBalance || 0) + incomeAmount,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(doc(db, 'bakikuuDays', bkkId), {
        id: bkkId,
        companyId: branch.companyId,
        branchId: targetBranchId,
        reportDate: today,
        openingBalance: 0,
        incomeAmount,
        expenseAmount: 0,
        disbursementAmount: 0,
        principalRepaid: 0,
        interestRepaid: 0,
        finesCollected: 0,
        closingBalance: incomeAmount,
        isClosed: false,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `incomes/${incId}`);
    }

    await logAudit(
      user,
      'ADD_INCOME',
      `Mapato ya TZS ${incomeAmount.toLocaleString()} (${data.category}) yamerekodiwa`,
      incId,
      targetBranchId,
      branch.name,
      branch.companyId
    );
    return { success: true, incId };
  },

  getExpenses: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_EXPENSES');

    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) return [];

    try {
      const [snap, branchesList] = await Promise.all([
        getDocs(query(collection(db, 'expenses'), ...constraints, limit(200))),
        fetchAccessibleBranches(user),
      ]);
      const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
      let rows = snap.docs.map(d => {
        const e = d.data();
        return {
          id: e.id,
          company_id: e.companyId,
          branch_id: e.branchId,
          branch_name: branchMap.get(e.branchId) || '',
          amount: Number(e.amount || 0),
          transfer_fee: Number(e.transferFee || 0),
          category: e.category,
          payment_method: e.paymentMethod,
          details: e.details || '',
          recorded_by_name: e.recordedByName || '',
          is_reversed: Boolean(e.isReversed),
          report_date: e.reportDate || getDatePart(e.createdAt),
          created_at: tsToIso(e.createdAt),
        };
      });
      if (params?.category) rows = rows.filter(r => r.category === params.category);
      if (params?.startDate) rows = rows.filter(r => r.report_date >= params.startDate);
      if (params?.endDate) rows = rows.filter(r => r.report_date <= params.endDate);
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, 100);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'expenses');
    }
  },

  addExpense: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'ADD_EXPENSES');

    const expenseAmount = Number(data.amount);
    const toleaFee = Number(data.transfer_fee || 0);
    let targetBranchId = cleanBranchParam(data.branch_id);
    if (!targetBranchId && user.branch_ids?.length) {
      targetBranchId = user.branch_ids[0];
    }
    if (!targetBranchId) {
      const branchesList = await fetchAccessibleBranches(user);
      targetBranchId = branchesList.find(b => b.isActive !== false)?.id || branchesList[0]?.id || null;
    }
    if (!targetBranchId || isNaN(expenseAmount) || expenseAmount <= 0 || !data.category) {
      throw new Error('Tafadhali jaza kiasi, kitengo (category) na tawi.');
    }

    const bSnap = await getDoc(doc(db, 'branches', targetBranchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, targetBranchId))) {
      throw new Error('Huna ruhusa ya kurekodi matumizi kwenye tawi hili.');
    }

    const totalDeduction = expenseAmount + toleaFee;
    const expId = makeId('exp', 'expenses');
    const today = todayIso();
    const bkkId = `bkk_${targetBranchId}_${today}`;
    const existingBkk = await getDoc(doc(db, 'bakikuuDays', bkkId)).catch(() => null);

    const batch = writeBatch(db);
    batch.set(
      doc(db, 'expenses', expId),
      stripUndefined({
        id: expId,
        companyId: branch.companyId,
        branchId: targetBranchId,
        amount: expenseAmount,
        transferFee: toleaFee,
        category: String(data.category).trim(),
        paymentMethod: String(data.payment_method || 'CASH').trim(),
        ...(data.details ? { details: String(data.details).trim() } : {}),
        recordedBy: user.id,
        recordedByName: user.full_name || user.username,
        isReversed: false,
        reportDate: today,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (existingBkk && existingBkk.exists()) {
      const bd = existingBkk.data();
      if (!bd.isClosed) {
        batch.update(doc(db, 'bakikuuDays', bkkId), {
          expenseAmount: Number(bd.expenseAmount || 0) + totalDeduction,
          closingBalance: Number(bd.closingBalance || 0) - totalDeduction,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(doc(db, 'bakikuuDays', bkkId), {
        id: bkkId,
        companyId: branch.companyId,
        branchId: targetBranchId,
        reportDate: today,
        openingBalance: 0,
        incomeAmount: 0,
        expenseAmount: totalDeduction,
        disbursementAmount: 0,
        principalRepaid: 0,
        interestRepaid: 0,
        finesCollected: 0,
        closingBalance: -totalDeduction,
        isClosed: false,
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `expenses/${expId}`);
    }

    await logAudit(
      user,
      'ADD_EXPENSE',
      `Matumizi ya TZS ${expenseAmount.toLocaleString()} (${data.category}) yamerekodiwa`,
      expId,
      targetBranchId,
      branch.name,
      branch.companyId
    );
    return { success: true, expId };
  },

  getCategories: async (companyIdParam?: string) => {
    const user = await getCurrentUserProfile();
    const companyId = user.role === 'SUPER_ADMIN' ? companyIdParam || user.company_id : user.company_id;
    if (!companyId && user.role !== 'SUPER_ADMIN') return [];

    try {
      const q = companyId
        ? query(collection(db, 'categories'), where('companyId', '==', companyId), limit(150))
        : query(collection(db, 'categories'), limit(150));
      const snap = await getDocs(q);
      return snap.docs
        .map(d => {
          const c = d.data();
          return {
            id: c.id,
            company_id: c.companyId,
            type: c.type,
            name: c.name,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'categories');
    }
  },

  addCategory: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_SETTINGS');

    const companyId = user.role === 'SUPER_ADMIN' ? data.companyId || user.company_id : user.company_id;
    if (!data.name || !data.type || !companyId) {
      throw new Error('Jaza jina na aina ya kitengo.');
    }

    const catId = makeId('cat', 'categories');
    try {
      await setDoc(doc(db, 'categories', catId), {
        id: catId,
        companyId,
        type: data.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        name: String(data.name).trim(),
        createdBy: user.id,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${catId}`);
    }
    return { success: true, catId };
  },

  // =========================================================================
  // 9. BAKIKUU DAILY CASH ACCOUNT
  // =========================================================================
  getBakiKuu: async (branchId: string, date?: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_BAKIKUU');
    if (!branchId) throw new Error('Tafadhali chagua tawi.');

    const bSnap = await getDoc(doc(db, 'branches', branchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, branchId))) {
      throw new Error('Huna ruhusa ya kufikia taarifa za BakiKuu za tawi hili.');
    }

    const reportDate = date || todayIso();
    const scopeWhere = [where('companyId', '==', branch.companyId), where('branchId', '==', branchId)];

    const [bakiSnap, incSnap, expSnap, loanSnap, repSnap] = await Promise.all([
      getDocs(query(collection(db, 'bakikuuDays'), ...scopeWhere, limit(250))),
      getDocs(query(collection(db, 'incomes'), ...scopeWhere, limit(250))),
      getDocs(query(collection(db, 'expenses'), ...scopeWhere, limit(250))),
      getDocs(query(collection(db, 'loans'), ...scopeWhere, limit(250))),
      getDocs(query(collection(db, 'repayments'), ...scopeWhere, limit(250))),
    ]);

    const prevDays = bakiSnap.docs
      .map(d => d.data())
      .filter(d => d.reportDate < reportDate)
      .sort((a, b) => b.reportDate.localeCompare(a.reportDate));
    const openingBalance = prevDays.length > 0 ? Number(prevDays[0].closingBalance || 0) : 0;

    const income = incSnap.docs
      .map(d => d.data())
      .filter(i => !i.isReversed && (i.reportDate || getDatePart(i.createdAt)) === reportDate)
      .reduce((s, i) => s + Number(i.amount || 0), 0);

    const expenses = expSnap.docs
      .map(d => d.data())
      .filter(e => !e.isReversed && (e.reportDate || getDatePart(e.createdAt)) === reportDate)
      .reduce((s, e) => s + Number(e.amount || 0) + Number(e.transferFee || 0), 0);

    const disbursements = loanSnap.docs
      .map(d => d.data())
      .filter(l => getDatePart(l.createdAt) === reportDate)
      .reduce((s, l) => s + Number(l.principal || 0), 0);

    let principalRepaid = 0;
    let interestRepaid = 0;
    let finesCollected = 0;
    for (const rDoc of repSnap.docs) {
      const r = rDoc.data();
      if (!r.isReversed && (r.reportDate || getDatePart(r.createdAt)) === reportDate) {
        principalRepaid += Number(r.principalPortion || 0);
        interestRepaid += Number(r.interestPortion || 0);
        finesCollected += Number(r.finePortion || 0);
      }
    }

    const closingBalance =
      openingBalance + income + principalRepaid + interestRepaid + finesCollected - expenses - disbursements;

    const snapDoc = bakiSnap.docs.find(d => d.data().reportDate === reportDate)?.data() || null;

    return {
      branchId,
      reportDate,
      lalaJana: openingBalance,
      mapato: income,
      matumizi: expenses,
      mikopoIliyotolewa: disbursements,
      marejeshoMsingi: principalRepaid,
      faidaYaMkopo: interestRepaid,
      faini: finesCollected,
      lalaLeo: closingBalance,
      isClosed: Boolean(snapDoc?.isClosed),
      snapshotInfo: snapDoc
        ? {
            is_closed: Boolean(snapDoc.isClosed),
            closed_by: snapDoc.closedBy || '',
            closed_at: snapDoc.closedAt || '',
            notes: snapDoc.notes || '',
          }
        : null,
    };
  },

  closeBakiKuuDay: async (data: { branchId: string; date: string; notes?: string }) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_SETTINGS');
    if (!data.branchId || !data.date) throw new Error('Tafadhali chagua tawi na tarehe.');

    const bSnap = await getDoc(doc(db, 'branches', data.branchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, data.branchId))) {
      throw new Error('Huna ruhusa ya kufunga hesabu za tawi hili.');
    }

    const summary = await api.getBakiKuu(data.branchId, data.date);
    const bkkId = `bkk_${data.branchId}_${data.date}`;
    const existing = await getDoc(doc(db, 'bakikuuDays', bkkId)).catch(() => null);
    const nowIso = new Date().toISOString();

    try {
      if (existing && existing.exists()) {
        await updateDoc(doc(db, 'bakikuuDays', bkkId), {
          isClosed: true,
          closedBy: (user.username || user.full_name).slice(0, 120),
          closedAt: nowIso,
          notes: (data.notes || 'Siku imefungwa rasmi').slice(0, 500),
          openingBalance: summary.lalaJana,
          incomeAmount: summary.mapato,
          expenseAmount: summary.matumizi,
          disbursementAmount: summary.mikopoIliyotolewa,
          principalRepaid: summary.marejeshoMsingi,
          interestRepaid: summary.faidaYaMkopo,
          finesCollected: summary.faini,
          closingBalance: summary.lalaLeo,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'bakikuuDays', bkkId), {
          id: bkkId,
          companyId: branch.companyId,
          branchId: data.branchId,
          reportDate: data.date,
          openingBalance: summary.lalaJana,
          incomeAmount: summary.mapato,
          expenseAmount: summary.matumizi,
          disbursementAmount: summary.mikopoIliyotolewa,
          principalRepaid: summary.marejeshoMsingi,
          interestRepaid: summary.faidaYaMkopo,
          finesCollected: summary.faini,
          closingBalance: summary.lalaLeo,
          isClosed: true,
          closedBy: (user.username || user.full_name).slice(0, 120),
          closedAt: nowIso,
          notes: (data.notes || 'Siku imefungwa rasmi').slice(0, 500),
          createdBy: user.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `bakikuuDays/${bkkId}`);
    }

    await logAudit(
      user,
      'CLOSE_BAKIKUU_DAY',
      `Hesabu za siku ${data.date} zimefungwa kwa tawi ${branch.name}`,
      data.branchId,
      data.branchId,
      branch.name,
      branch.companyId
    );
    return { success: true, message: 'Hesabu za siku zimefungwa kikamilifu.' };
  },

  reopenBakiKuuDay: async (data: { branchId: string; date: string; reason: string }) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'APPROVE_CORRECTIONS');
    if (!data.branchId || !data.date || !data.reason) {
      throw new Error('Tafadhali toa sababu ya kufungua tena siku iliyofungwa.');
    }

    const bSnap = await getDoc(doc(db, 'branches', data.branchId));
    if (!bSnap.exists()) throw new Error('Tawi halikupatikana.');
    const branch = bSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (branch.companyId !== user.company_id || !isUserAllowedBranch(user, data.branchId))) {
      throw new Error('Huna ruhusa ya kufungua hesabu za tawi hili.');
    }

    const bkkId = `bkk_${data.branchId}_${data.date}`;
    const existing = await getDoc(doc(db, 'bakikuuDays', bkkId));
    if (!existing.exists()) throw new Error('Rekodi ya kufunga siku haikupatikana.');
    const prevNotes = existing.data().notes || '';
    const updatedNotes = `${prevNotes ? `${prevNotes} | ` : ''}Ilifunguliwa tena: ${data.reason}`.slice(0, 500);

    try {
      await updateDoc(doc(db, 'bakikuuDays', bkkId), {
        isClosed: false,
        reopenedBy: (user.username || user.full_name).slice(0, 120),
        reopenedAt: new Date().toISOString(),
        notes: updatedNotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `bakikuuDays/${bkkId}`);
    }

    await logAudit(
      user,
      'REOPEN_BAKIKUU_DAY',
      `Hesabu za siku ${data.date} zimefunguliwa tena: Sababu: ${data.reason}`,
      data.branchId,
      data.branchId,
      branch.name,
      branch.companyId
    );
    return { success: true, message: 'Siku imefunguliwa tena kwa ukaguzi na marekebisho.' };
  },

  // =========================================================================
  // 10. DEBTORS REPORT & MAHESABU
  // =========================================================================
  getDebtorsReport: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_REPORTS');

    const asOfDate = params?.date || todayIso();
    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) {
      return {
        asOfDate,
        kwaUlipaji: {
          hajalipa: { count: 0, amount: 0 },
          pungufu: { count: 0, amount: 0 },
          kamili: { count: 0, amount: 0 },
          dabo: { count: 0, amount: 0 },
          mpya: { count: 0, amount: 0 },
        },
        kwaZidiSiku: [],
        kwaHaliYaMkopo: { ondolewa: 0, wamemaliza: 0, wadaiwa: 0, wamekataliwa: 0, historia: 0 },
        kwaAinaYaMkopo: [],
        loans: [],
        summary: { totalLoans: 0, filteredLoans: 0, totalOutstanding: 0, totalPaid: 0, totalOriginal: 0 },
      };
    }

    const [loanSnap, custSnap, prodSnap, branchesList] = await Promise.all([
      getDocs(query(collection(db, 'loans'), ...constraints, limit(250))),
      getDocs(query(collection(db, 'customers'), ...constraints, limit(250))).catch(() => null),
      user.company_id
        ? getDocs(query(collection(db, 'loanProducts'), where('companyId', '==', user.company_id), limit(100)))
        : Promise.resolve(null),
      fetchAccessibleBranches(user),
    ]);

    const custMap = new Map((custSnap?.docs || []).map(d => [d.id, d.data()]));
    const prodMap = new Map((prodSnap?.docs || []).map(d => [d.id, d.data()]));
    const branchMap = new Map(branchesList.map(b => [b.id, b.name]));
    const asOfMs = new Date(`${asOfDate}T00:00:00Z`).getTime();

    const enriched = loanSnap.docs.map(d => {
      const loan = d.data();
      const c = custMap.get(loan.customerId);
      const p = prodMap.get(loan.productId);
      const dueMs = new Date(`${(loan.dueDate || asOfDate).slice(0, 10)}T00:00:00Z`).getTime();
      const startMs = new Date(`${(loan.startDate || asOfDate).slice(0, 10)}T00:00:00Z`).getTime();

      const daysOverdue = isNaN(dueMs) ? 0 : Math.max(0, Math.floor((asOfMs - dueMs) / 86400000));
      const daysSinceStart = isNaN(startMs) ? 10 : Math.floor((asOfMs - startMs) / 86400000);
      const paid = Number(loan.paidAmount || 0);
      const total = Number(loan.totalPayable || 0);
      const balance = Number(loan.remainingBalance || 0);

      let debtorStatus = 'HAJALIPA';
      if (daysSinceStart <= 3 && paid === 0) debtorStatus = 'MPYA';
      else if (paid > total) debtorStatus = 'DABO';
      else if (balance === 0 || loan.status === 'PAID') debtorStatus = 'KAMILI';
      else if (paid > 0 && balance > 0) debtorStatus = 'PUNGUFU';

      let bucket = 'CURRENT';
      if (daysOverdue > 90) bucket = '91+_DAYS';
      else if (daysOverdue >= 61) bucket = '61_90_DAYS';
      else if (daysOverdue >= 31) bucket = '31_60_DAYS';
      else if (daysOverdue >= 6) bucket = '6_30_DAYS';
      else if (daysOverdue >= 1) bucket = '0_5_DAYS';

      return {
        id: loan.id,
        reference_no: loan.referenceNo,
        customer_id: loan.customerId,
        first_name: c?.firstName || 'Mteja',
        last_name: c?.lastName || '',
        phone: c?.phone || '',
        nickname: c?.nickname || '',
        street: c?.street || '',
        branch_name: branchMap.get(loan.branchId) || 'Tawi Kuu',
        product_name: loan.productName || p?.name || 'Mkopo wa Kawaida',
        loan_officer_name: loan.approvedBy || '',
        principal: Number(loan.principal || 0),
        total_payable: total,
        paid_amount: paid,
        remaining_balance: balance,
        start_date: loan.startDate,
        due_date: loan.dueDate,
        status: loan.status,
        debtor_status: debtorStatus,
        aging_bucket: bucket,
        days_overdue: daysOverdue,
        created_at: tsToIso(loan.createdAt),
      };
    });

    const kwaUlipaji = {
      hajalipa: {
        count: enriched.filter(l => l.debtor_status === 'HAJALIPA').length,
        amount: enriched.filter(l => l.debtor_status === 'HAJALIPA').reduce((s, l) => s + l.paid_amount, 0),
      },
      pungufu: {
        count: enriched.filter(l => l.debtor_status === 'PUNGUFU').length,
        amount: enriched.filter(l => l.debtor_status === 'PUNGUFU').reduce((s, l) => s + l.paid_amount, 0),
      },
      kamili: {
        count: enriched.filter(l => l.debtor_status === 'KAMILI').length,
        amount: enriched.filter(l => l.debtor_status === 'KAMILI').reduce((s, l) => s + l.paid_amount, 0),
      },
      dabo: {
        count: enriched.filter(l => l.debtor_status === 'DABO').length,
        amount: enriched.filter(l => l.debtor_status === 'DABO').reduce((s, l) => s + l.paid_amount, 0),
      },
      mpya: {
        count: enriched.filter(l => l.debtor_status === 'MPYA').length,
        amount: enriched.filter(l => l.debtor_status === 'MPYA').reduce((s, l) => s + l.paid_amount, 0),
      },
    };

    const getBucketData = (key: string) => {
      const list = enriched.filter(l => l.aging_bucket === key);
      return { count: list.length, amount: list.reduce((s, l) => s + l.remaining_balance, 0) };
    };

    const kwaZidiSiku = [
      { key: '0_5_DAYS', label: '0-5 Days', ...getBucketData('0_5_DAYS') },
      { key: '31_60_DAYS', label: '31-60 Days', ...getBucketData('31_60_DAYS') },
      { key: '61_90_DAYS', label: '61-90 Days', ...getBucketData('61_90_DAYS') },
      { key: '6_30_DAYS', label: '6-30 Days', ...getBucketData('6_30_DAYS') },
      { key: '91+_DAYS', label: '91+ Days', ...getBucketData('91+_DAYS') },
      { key: 'CURRENT', label: 'Current', ...getBucketData('CURRENT') },
    ];

    const kwaHaliYaMkopo = {
      ondolewa: enriched.filter(l => ['ONDOLEWA', 'WRITTEN_OFF', 'CANCELLED', 'DEFAULTED'].includes(l.status)).length,
      wamemaliza: enriched.filter(l => l.status === 'PAID' || l.remaining_balance <= 0).length,
      wadaiwa: enriched.filter(l => ['ACTIVE', 'OVERDUE'].includes(l.status) && l.remaining_balance > 0).length,
      wamekataliwa: enriched.filter(l => l.status === 'REJECTED').length,
      historia: enriched.length,
    };

    const productCountMap = new Map<string, number>();
    for (const l of enriched) {
      productCountMap.set(l.product_name, (productCountMap.get(l.product_name) || 0) + 1);
    }
    const kwaAinaYaMkopo = Array.from(productCountMap.entries()).map(([name, count]) => ({ name, count }));

    let filtered = enriched;
    if (params?.debtorStatus) filtered = filtered.filter(l => l.debtor_status === params.debtorStatus);
    if (params?.agingBucket) filtered = filtered.filter(l => l.aging_bucket === params.agingBucket);
    if (params?.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      filtered = filtered.filter(
        l =>
          l.first_name.toLowerCase().includes(q) ||
          l.last_name.toLowerCase().includes(q) ||
          l.phone.includes(q) ||
          l.reference_no.toLowerCase().includes(q)
      );
    }

    return {
      asOfDate,
      kwaUlipaji,
      kwaZidiSiku,
      kwaHaliYaMkopo,
      kwaAinaYaMkopo,
      loans: filtered,
      summary: {
        totalLoans: enriched.length,
        filteredLoans: filtered.length,
        totalOutstanding: enriched.reduce((s, l) => s + l.remaining_balance, 0),
        totalPaid: enriched.reduce((s, l) => s + l.paid_amount, 0),
        totalOriginal: enriched.reduce((s, l) => s + l.principal, 0),
      },
    };
  },

  getMahesabu: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_REPORTS');

    const constraints = buildBranchQueryConstraints(user, params?.branchId);
    if (!constraints) {
      return {
        mapato: 0,
        matumizi: 0,
        toleaFee: 0,
        mikopoIliyotolewa: 0,
        tarajioFaidaMikopo: 0,
        jumlaMadeniYaliyobaki: 0,
        marejeshoJumla: 0,
        marejeshoMsingi: 0,
        marejeshoFaida: 0,
        marejeshoFaini: 0,
      };
    }

    const [incSnap, expSnap, loanSnap, repSnap] = await Promise.all([
      getDocs(query(collection(db, 'incomes'), ...constraints, limit(250))).catch(() => null),
      getDocs(query(collection(db, 'expenses'), ...constraints, limit(250))).catch(() => null),
      getDocs(query(collection(db, 'loans'), ...constraints, limit(250))).catch(() => null),
      getDocs(query(collection(db, 'repayments'), ...constraints, limit(250))).catch(() => null),
    ]);

    const inRange = (dateStr: string) => {
      if (params?.startDate && dateStr < params.startDate) return false;
      if (params?.endDate && dateStr > params.endDate) return false;
      return true;
    };

    const incomes = (incSnap?.docs || []).map(d => d.data()).filter(i => !i.isReversed && inRange(i.reportDate || getDatePart(i.createdAt)));
    const expenses = (expSnap?.docs || []).map(d => d.data()).filter(e => !e.isReversed && inRange(e.reportDate || getDatePart(e.createdAt)));
    const loans = (loanSnap?.docs || []).map(d => d.data()).filter(l => inRange(getDatePart(l.createdAt)));
    const reps = (repSnap?.docs || []).map(d => d.data()).filter(r => !r.isReversed && inRange(r.reportDate || getDatePart(r.createdAt)));

    return {
      mapato: incomes.reduce((s, i) => s + Number(i.amount || 0), 0),
      matumizi: expenses.reduce((s, e) => s + Number(e.amount || 0), 0),
      toleaFee: expenses.reduce((s, e) => s + Number(e.transferFee || 0), 0),
      mikopoIliyotolewa: loans.reduce((s, l) => s + Number(l.principal || 0), 0),
      tarajioFaidaMikopo: loans.reduce((s, l) => s + Number(l.interestAmount || 0), 0),
      jumlaMadeniYaliyobaki: loans.reduce((s, l) => s + Number(l.remainingBalance || 0), 0),
      marejeshoJumla: reps.reduce((s, r) => s + Number(r.amount || 0), 0),
      marejeshoMsingi: reps.reduce((s, r) => s + Number(r.principalPortion || 0), 0),
      marejeshoFaida: reps.reduce((s, r) => s + Number(r.interestPortion || 0), 0),
      marejeshoFaini: reps.reduce((s, r) => s + Number(r.finePortion || 0), 0),
    };
  },

  // =========================================================================
  // 11. STAFF & INVITES
  // =========================================================================
  getUsers: async () => {
    const user = await getCurrentUserProfile();
    const canManageStaff =
      user.role === 'SUPER_ADMIN' ||
      user.role === 'COMPANY_ADMIN' ||
      user.permissions?.includes('ADD_STAFF') ||
      user.permissions?.includes('MANAGE_PERMISSIONS');

    const constraints =
      user.role === 'SUPER_ADMIN'
        ? []
        : user.company_id
        ? [where('companyId', '==', user.company_id)]
        : null;

    if (!constraints) return [];

    try {
      const [usersSnap, invitesSnap, compSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), ...constraints, limit(250))),
        canManageStaff
          ? getDocs(query(collection(db, 'staffInvites'), ...constraints, limit(250))).catch(() => null)
          : Promise.resolve(null),
        user.company_id ? getDoc(doc(db, 'companies', user.company_id)).catch(() => null) : Promise.resolve(null),
      ]);

      const companyName = compSnap?.exists() ? compSnap.data().name : user.company_name || '';

      const claimedInviteIds = new Set<string>();
      const activeUsers = usersSnap.docs.map(d => {
        const u = d.data();
        if (u.inviteId) claimedInviteIds.add(u.inviteId);
        return {
          id: u.id,
          username: u.username,
          full_name: u.fullName,
          phone: '',
          email: '',
          role: u.role,
          company_id: u.companyId || null,
          company_name: u.companyName || companyName,
          branch_ids: Array.isArray(u.branchIds) ? u.branchIds : [],
          can_see_all_branches: Boolean(u.canSeeAllBranches),
          permissions: Array.isArray(u.permissions) ? u.permissions : [],
          is_active: u.isActive !== false,
          invite_status: 'ACTIVE' as const,
          is_invite: false,
          invite_id: u.inviteId || null,
          created_at: tsToIso(u.createdAt),
        };
      });

      const inviteById = new Map((invitesSnap?.docs || []).map(d => [d.id, d.data()]));
      for (const au of activeUsers) {
        if (au.invite_id && inviteById.has(au.invite_id)) {
          const inv = inviteById.get(au.invite_id)!;
          au.email = inv.email || '';
          au.phone = inv.phone || '';
        }
      }

      const pendingInvites = (invitesSnap?.docs || [])
        .map(d => d.data())
        .filter(inv => !inv.claimedUid && !claimedInviteIds.has(inv.id))
        .map(inv => ({
          id: inv.id,
          username: inv.username,
          full_name: inv.fullName,
          phone: inv.phone || '',
          email: inv.email || '',
          role: inv.role,
          company_id: inv.companyId || null,
          company_name: inv.companyName || companyName,
          branch_ids: Array.isArray(inv.branchIds) ? inv.branchIds : [],
          can_see_all_branches: Boolean(inv.canSeeAllBranches),
          permissions: Array.isArray(inv.permissions) ? inv.permissions : [],
          is_active: inv.isActive !== false,
          invite_status: 'PENDING' as const,
          is_invite: true,
          created_at: tsToIso(inv.createdAt),
        }));

      const combined = [...pendingInvites, ...activeUsers];
      combined.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return combined;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  },

  createUser: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'ADD_STAFF');

    const targetCompanyId = user.role === 'SUPER_ADMIN' ? data.company_id || user.company_id : user.company_id;
    const email = (data.email || '').trim().toLowerCase();
    const username = (data.username || '').trim();
    const fullName = (data.full_name || '').trim();
    const role = data.role || 'STAFF';

    if (!email || !email.includes('@') || !username || !fullName) {
      throw new Error('Tafadhali jaza Jina Kamili, Username na Barua Pepe ya Google ya mtumishi.');
    }
    if (!['STAFF', 'BRANCH_ADMIN', 'COMPANY_ADMIN'].includes(role)) {
      throw new Error('Cheo kilichochaguliwa si sahihi.');
    }
    if (!targetCompanyId) {
      throw new Error('Kampuni haikupatikana kwa mtumishi huyu.');
    }

    const inviteId = makeId('inv', 'staffInvites');
    try {
      await setDoc(
        doc(db, 'staffInvites', inviteId),
        stripUndefined({
          id: inviteId,
          email,
          username,
          fullName,
          phone: (data.phone || '').trim(),
          role,
          companyId: targetCompanyId,
          ...(user.company_name ? { companyName: user.company_name } : {}),
          branchIds: Array.isArray(data.branch_ids) ? data.branch_ids : [],
          canSeeAllBranches: Boolean(data.can_see_all_branches),
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
          isActive: true,
          createdBy: user.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffInvites/${inviteId}`);
    }

    await logAudit(
      user,
      'CREATE_USER',
      `Mwaliko wa mtumishi umeundwa: ${fullName} (${email}) • Cheo: ${role}`,
      inviteId,
      undefined,
      undefined,
      targetCompanyId
    );
    return { success: true, userId: inviteId };
  },

  updateUser: async (id: string, data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'MANAGE_PERMISSIONS');

    const userSnap = await getDoc(doc(db, 'users', id)).catch(() => null);
    if (userSnap && userSnap.exists()) {
      const target = userSnap.data();
      if (user.role !== 'SUPER_ADMIN' && target.companyId !== user.company_id) {
        throw new Error('Huna ruhusa ya kuhariri mtumishi huyu.');
      }
      if (target.role === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
        throw new Error('Huna ruhusa ya kubadilisha taarifa za Super Admin.');
      }

      const updates: Record<string, any> = { updatedAt: serverTimestamp() };
      if (data.full_name !== undefined) updates.fullName = String(data.full_name).trim();
      if (data.role !== undefined && data.role !== 'SUPER_ADMIN') updates.role = data.role;
      if (Array.isArray(data.branch_ids)) updates.branchIds = data.branch_ids;
      if (data.can_see_all_branches !== undefined) updates.canSeeAllBranches = Boolean(data.can_see_all_branches);
      if (Array.isArray(data.permissions)) updates.permissions = data.permissions;
      if (data.is_active !== undefined) updates.isActive = Boolean(data.is_active);

      try {
        await updateDoc(doc(db, 'users', id), updates);
        if (target.inviteId) {
          const invUpdates = { ...updates };
          if (data.phone !== undefined) invUpdates.phone = String(data.phone).trim();
          await updateDoc(doc(db, 'staffInvites', target.inviteId), invUpdates).catch(() => {});
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${id}`);
      }

      await logAudit(user, 'UPDATE_USER', `Taarifa za mtumishi ${target.username} zimesasishwa`, id);
      return { success: true };
    }

    const invSnap = await getDoc(doc(db, 'staffInvites', id));
    if (!invSnap.exists()) throw new Error('Mtumishi hakupatikana.');
    const inv = invSnap.data();

    const invUpdates: Record<string, any> = { updatedAt: serverTimestamp() };
    if (data.full_name !== undefined) invUpdates.fullName = String(data.full_name).trim();
    if (data.phone !== undefined) invUpdates.phone = String(data.phone).trim();
    if (data.role !== undefined && data.role !== 'SUPER_ADMIN') invUpdates.role = data.role;
    if (Array.isArray(data.branch_ids)) invUpdates.branchIds = data.branch_ids;
    if (data.can_see_all_branches !== undefined) invUpdates.canSeeAllBranches = Boolean(data.can_see_all_branches);
    if (Array.isArray(data.permissions)) invUpdates.permissions = data.permissions;
    if (data.is_active !== undefined) invUpdates.isActive = Boolean(data.is_active);

    try {
      await updateDoc(doc(db, 'staffInvites', id), invUpdates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staffInvites/${id}`);
    }

    await logAudit(user, 'UPDATE_USER', `Mwaliko wa mtumishi ${inv.username} umesasishwa`, id);
    return { success: true };
  },

  // =========================================================================
  // 12. CORRECTIONS (MAREKEBISHO)
  // =========================================================================
  getCorrections: async (branchId?: string) => {
    const user = await getCurrentUserProfile();
    const constraints = buildBranchQueryConstraints(user, branchId);
    if (!constraints) return [];

    try {
      const [snap, branchesList] = await Promise.all([
        getDocs(query(collection(db, 'correctionRequests'), ...constraints, limit(150))),
        fetchAccessibleBranches(user),
      ]);
      const branchMap = new Map(branchesList.map(b => [b.id, b.name]));

      const rows = snap.docs.map(d => {
        const r = d.data();
        return {
          id: r.id,
          company_id: r.companyId,
          branch_id: r.branchId,
          branch_name: r.branchName || branchMap.get(r.branchId) || '',
          company_name: r.companyName || user.company_name || '',
          transaction_id: r.transactionId,
          transaction_type: r.transactionType,
          receipt_or_ref: r.receiptOrRef,
          amount: Number(r.amount || 0),
          reason: r.reason,
          status: r.status,
          requested_by: r.requestedBy,
          requested_at: r.requestedAt || tsToIso(r.createdAt),
          reviewed_by: r.reviewedBy || '',
          reviewed_at: r.reviewedAt || '',
          review_notes: r.reviewNotes || '',
        };
      });

      rows.sort((a, b) => {
        if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
        if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
        return b.requested_at.localeCompare(a.requested_at);
      });
      return rows;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'correctionRequests');
    }
  },

  requestCorrection: async (data: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'REQUEST_DELETE_TRANSACTION');

    const { transaction_id, transaction_type, reason } = data;
    if (!transaction_id || !reason) {
      throw new Error('Tafadhali weka muamala na sababu ya kuomba marekebisho au kufuta.');
    }

    let refNo = '';
    let amount = 0;
    let branchId = '';
    let companyId = '';

    if (transaction_type === 'REPAYMENT') {
      const rSnap = await getDoc(doc(db, 'repayments', transaction_id));
      if (!rSnap.exists()) throw new Error('Muamala wa marejesho haukupatikana.');
      const r = rSnap.data();
      refNo = r.receiptNo;
      amount = Number(r.amount || 0);
      branchId = r.branchId;
      companyId = r.companyId;
    } else if (transaction_type === 'EXPENSE') {
      const eSnap = await getDoc(doc(db, 'expenses', transaction_id));
      if (!eSnap.exists()) throw new Error('Muamala wa matumizi haukupatikana.');
      const e = eSnap.data();
      refNo = `EXP-${transaction_id.slice(-5)}`;
      amount = Number(e.amount || 0);
      branchId = e.branchId;
      companyId = e.companyId;
    } else {
      throw new Error('Aina ya muamala haijulikani.');
    }

    const reqId = makeId('corr', 'correctionRequests');
    const bSnap = await getDoc(doc(db, 'branches', branchId)).catch(() => null);
    const branchName = bSnap?.exists() ? bSnap.data().name : '';

    try {
      await setDoc(
        doc(db, 'correctionRequests', reqId),
        stripUndefined({
          id: reqId,
          companyId,
          branchId,
          ...(branchName ? { branchName } : {}),
          ...(user.company_name ? { companyName: user.company_name } : {}),
          transactionId: transaction_id,
          transactionType: transaction_type,
          receiptOrRef: refNo,
          amount,
          reason: String(reason).trim(),
          status: 'PENDING',
          requestedBy: user.username || user.full_name,
          requestedByUid: user.id,
          requestedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `correctionRequests/${reqId}`);
    }

    await logAudit(
      user,
      'REQUEST_CORRECTION',
      `Ombi la marekebisho ya muamala ${refNo} limetumwa. Sababu: ${reason}`,
      reqId,
      branchId,
      branchName,
      companyId
    );
    return { success: true, reqId };
  },

  approveCorrection: async (id: string, review_notes?: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'APPROVE_CORRECTIONS');

    const cSnap = await getDoc(doc(db, 'correctionRequests', id));
    if (!cSnap.exists()) throw new Error('Ombi halikupatikana.');
    const reqItem = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (reqItem.companyId !== user.company_id || !isUserAllowedBranch(user, reqItem.branchId))) {
      throw new Error('Huna ruhusa ya kuidhinisha marekebisho ya tawi hili.');
    }
    if (reqItem.status !== 'PENDING') {
      throw new Error('Ombi hili tayari limeshachakatwa.');
    }

    const batch = writeBatch(db);
    if (reqItem.transactionType === 'REPAYMENT') {
      const rSnap = await getDoc(doc(db, 'repayments', reqItem.transactionId));
      if (rSnap.exists()) {
        const rep = rSnap.data();
        const lSnap = await getDoc(doc(db, 'loans', rep.loanId));
        batch.update(doc(db, 'repayments', reqItem.transactionId), {
          isReversed: true,
          reversalReason: (reqItem.reason || 'Limefutwa').slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        if (lSnap.exists()) {
          const l = lSnap.data();
          const revAmt = rep.transactionType === 'REJESHO' ? Number(rep.amount || 0) : 0;
          batch.update(doc(db, 'loans', rep.loanId), {
            remainingBalance: Number(l.remainingBalance || 0) + revAmt,
            paidAmount: Math.max(0, Number(l.paidAmount || 0) - revAmt),
            status: 'ACTIVE',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else if (reqItem.transactionType === 'EXPENSE') {
      batch.update(doc(db, 'expenses', reqItem.transactionId), {
        isReversed: true,
        reversalReason: (reqItem.reason || 'Limefutwa').slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'correctionRequests', id), {
      status: 'APPROVED',
      reviewedBy: user.username || user.full_name,
      reviewedAt: new Date().toISOString(),
      reviewNotes: (review_notes || 'Limeidhinishwa').slice(0, 500),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `correctionRequests/${id}`);
    }

    await logAudit(
      user,
      'APPROVE_CORRECTION',
      `Marekebisho ya muamala ${reqItem.transactionId} yameidhinishwa na kubadilishwa`,
      id,
      reqItem.branchId,
      reqItem.branchName,
      reqItem.companyId
    );
    return { success: true };
  },

  rejectCorrection: async (id: string, review_notes?: string) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'APPROVE_CORRECTIONS');

    const cSnap = await getDoc(doc(db, 'correctionRequests', id));
    if (!cSnap.exists()) throw new Error('Ombi halikupatikana.');
    const reqItem = cSnap.data();

    if (user.role !== 'SUPER_ADMIN' && (reqItem.companyId !== user.company_id || !isUserAllowedBranch(user, reqItem.branchId))) {
      throw new Error('Huna ruhusa ya kukataa marekebisho ya tawi hili.');
    }

    try {
      await updateDoc(doc(db, 'correctionRequests', id), {
        status: 'REJECTED',
        reviewedBy: user.username || user.full_name,
        reviewedAt: new Date().toISOString(),
        reviewNotes: (review_notes || 'Limekataliwa').slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `correctionRequests/${id}`);
    }

    await logAudit(
      user,
      'REJECT_CORRECTION',
      `Ombi la marekebisho ${id} limekataliwa`,
      id,
      reqItem.branchId,
      reqItem.branchName,
      reqItem.companyId
    );
    return { success: true };
  },

  // =========================================================================
  // 13. CROSS-COMPANY SEARCH & AUDIT LOGS
  // =========================================================================
  searchCrossCompany: async (queryText: string) => {
    const user = await getCurrentUserProfile();
    if (user.role !== 'SUPER_ADMIN') {
      throw new Error(
        'Utafutaji wa wateja katika makampuni yote umehifadhiwa kwa Msimamizi Mkuu (Super Admin) pekee.'
      );
    }
    const needle = (queryText || '').trim().toLowerCase();
    if (needle.length < 3) return { matches: [] };

    try {
      const [custSnap, compSnap, branchSnap, loanSnap] = await Promise.all([
        getDocs(query(collection(db, 'customers'), limit(250))),
        getDocs(query(collection(db, 'companies'), limit(250))),
        getDocs(query(collection(db, 'branches'), limit(250))),
        getDocs(query(collection(db, 'loans'), where('status', '==', 'ACTIVE'), limit(250))),
      ]);

      const compMap = new Map(compSnap.docs.map(d => [d.id, d.data().name]));
      const branchMap = new Map(branchSnap.docs.map(d => [d.id, d.data().name]));
      const activeLoansByCust = new Map<string, { count: number; debt: number }>();

      for (const ld of loanSnap.docs) {
        const l = ld.data();
        const cur = activeLoansByCust.get(l.customerId) || { count: 0, debt: 0 };
        cur.count += 1;
        cur.debt += Number(l.remainingBalance || 0);
        activeLoansByCust.set(l.customerId, cur);
      }

      const matches = custSnap.docs
        .map(d => d.data())
        .filter(
          c =>
            (c.phone && c.phone.toLowerCase().includes(needle)) ||
            (c.firstName && c.firstName.toLowerCase().includes(needle)) ||
            (c.lastName && c.lastName.toLowerCase().includes(needle))
        )
        .slice(0, 50)
        .map(c => {
          const stats = activeLoansByCust.get(c.id) || { count: 0, debt: 0 };
          return {
            id: c.id,
            first_name: c.firstName,
            last_name: c.lastName,
            phone: c.phone,
            nickname: c.nickname || '',
            street: c.street,
            company_name: compMap.get(c.companyId) || '',
            branch_name: branchMap.get(c.branchId) || c.branchName || '',
            active_loans_count: stats.count,
            total_active_debt: stats.debt,
          };
        });

      await logAudit(user, 'CROSS_COMPANY_SEARCH', `Ukaguzi wa wateja katika makampuni yote: "${queryText}"`);
      return { matches };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'customers');
    }
  },

  getAuditLogs: async (params?: any) => {
    const user = await getCurrentUserProfile();
    assertPermission(user, 'VIEW_REPORTS');

    const constraints: any[] = [];
    if (user.role !== 'SUPER_ADMIN') {
      if (!user.company_id) return [];
      constraints.push(where('companyId', '==', user.company_id));
    }
    const cleanB = cleanBranchParam(params?.branchId);
    if (cleanB) {
      constraints.push(where('branchId', '==', cleanB));
    }

    try {
      const snap = await getDocs(query(collection(db, 'auditLogs'), ...constraints, limit(200)));
      let rows = snap.docs.map(d => {
        const a = d.data();
        return {
          id: a.id,
          company_id: a.companyId || '',
          company_name: a.companyName || '',
          branch_id: a.branchId || '',
          branch_name: a.branchName || '',
          user_id: a.userId,
          username: a.username,
          action: a.action,
          details: a.details,
          ip_address: '',
          created_at: tsToIso(a.createdAt),
        };
      });

      if (params?.action) rows = rows.filter(r => r.action === params.action);
      if (params?.search?.trim()) {
        const q = params.search.trim().toLowerCase();
        rows = rows.filter(
          r => r.username.toLowerCase().includes(q) || r.details.toLowerCase().includes(q)
        );
      }

      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, 150);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'auditLogs');
    }
  },
};

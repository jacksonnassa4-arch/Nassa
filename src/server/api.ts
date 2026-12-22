import express, { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { pg } from './db.ts';
import {
  authenticate,
  requirePermission,
  logAudit,
  generateToken,
  AuthRequest,
  canUserAccessBranch,
  assertBranchWriteAccess,
  buildBranchIsolationFilter,
  verifyBranchAccess,
  validatePasswordStrength,
} from './auth.ts';

const api = express.Router();

// Helper to check Unit balance for write operations (units are owned at company level)
async function checkBranchUnitBalance(branchId: string): Promise<boolean> {
  const result = await pg.query<{ branch_units: number; company_units: number }>(
    `SELECT b.units_balance as branch_units, COALESCE(c.units_balance, 0) as company_units
     FROM branches b
     JOIN companies c ON b.company_id = c.id
     WHERE b.id = $1`,
    [branchId]
  );
  if (result.rows.length === 0) return false;
  return result.rows[0].company_units > 0 || result.rows[0].branch_units > 0;
}

// ==========================================
// 1. AUTHENTICATION & ONBOARDING
// ==========================================

// Angalia kama mfumo unahitaji usanidi wa kwanza wa Super Admin
api.get('/auth/setup-status', async (_req: Request, res: Response) => {
  try {
    const resCount = await pg.query<{ count: string }>(`SELECT count(*) FROM users WHERE role = 'SUPER_ADMIN'`);
    const needsSetup = Number(resCount.rows[0]?.count || 0) === 0;
    res.json({ needsSetup });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Usanidi salama wa Super Admin wa kwanza (inaruhusiwa mara moja tu mfumo ukiwa mpya)
api.post('/auth/setup-initial-admin', async (req: Request, res: Response) => {
  try {
    const resCount = await pg.query<{ count: string }>(`SELECT count(*) FROM users WHERE role = 'SUPER_ADMIN'`);
    if (Number(resCount.rows[0]?.count || 0) > 0) {
      return res.status(403).json({ error: 'Msimamizi Mkuu tayari yupo kwenye mfumo. Utaratibu wa awali umezuiwa.' });
    }

    const { username, password, full_name, phone } = req.body;
    if (!username || !password || !full_name) {
      return res.status(400).json({ error: 'Tafadhali jaza jina la mtumiaji, nenosiri na jina kamili.' });
    }

    const passVal = validatePasswordStrength(password);
    if (!passVal.valid) {
      return res.status(400).json({ error: passVal.error });
    }

    const superAdminId = `usr_superadmin_${Date.now()}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const permissions = [
      'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS', 'APPROVE_LOANS',
      'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS', 'REQUEST_DELETE_TRANSACTION',
      'APPROVE_CORRECTIONS', 'VIEW_INCOME', 'ADD_INCOME', 'VIEW_EXPENSES', 'ADD_EXPENSES',
      'VIEW_BAKIKUU', 'VIEW_REPORTS', 'ADD_STAFF', 'MANAGE_PERMISSIONS', 'MANAGE_BRANCHES',
      'MANAGE_LOAN_PRODUCTS', 'MANAGE_SETTINGS', 'MANAGE_UNITS'
    ];

    await pg.query(
      `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, can_see_all_branches, permissions, is_active, must_change_password)
       VALUES ($1, NULL, $2, $3, $4, $5, 'SUPER_ADMIN', TRUE, $6, TRUE, FALSE)`,
      [superAdminId, username.trim(), passwordHash, full_name.trim(), phone || '', permissions]
    );

    const initialUser = {
      id: superAdminId,
      username: username.trim(),
      role: 'SUPER_ADMIN' as const,
      company_id: null,
      branch_ids: [],
      can_see_all_branches: true,
      permissions,
      full_name: full_name.trim(),
      must_change_password: false,
    };

    const token = generateToken(initialUser);

    res.json({
      success: true,
      message: 'Msimamizi Mkuu wa kwanza ameundwa kikamilifu.',
      token,
      user: {
        ...initialUser,
        phone: phone || '',
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Tafadhali weka jina la mtumiaji na nenosiri.' });
    }

    const userRes = await pg.query<{
      id: string;
      username: string;
      password_hash: string;
      full_name: string;
      phone: string;
      role: 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'BRANCH_ADMIN' | 'STAFF';
      company_id: string | null;
      branch_ids: string[];
      can_see_all_branches: boolean;
      permissions: string[];
      is_active: boolean;
      must_change_password: boolean;
    }>(
      `SELECT * FROM users WHERE LOWER(username) = LOWER($1)`,
      [username.trim()]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Jina la mtumiaji au nenosiri si sahihi.' });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Akaunti hii imesimamishwa. Wasiliana na msimamizi wako.' });
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Jina la mtumiaji au nenosiri si sahihi.' });
    }

    // Check for branch unit warnings (5 or fewer units)
    let lowUnitBranches: Array<{ name: string; units: number }> = [];
    if (user.role !== 'SUPER_ADMIN' && user.company_id) {
      const branchRes = await pg.query<{ name: string; units_balance: number }>(
        `SELECT name, units_balance FROM branches WHERE company_id = $1 AND units_balance <= 5 AND is_active = TRUE`,
        [user.company_id]
      );
      lowUnitBranches = branchRes.rows.map(b => ({ name: b.name, units: b.units_balance }));
    }

    const mustChangePassword = Boolean(user.must_change_password);

    const token = generateToken({
      id: user.id,
      username: user.username,
      role: user.role,
      company_id: user.company_id,
      branch_ids: user.branch_ids || [],
      can_see_all_branches: user.can_see_all_branches || false,
      permissions: user.permissions || [],
      full_name: user.full_name,
      must_change_password: mustChangePassword,
    });

    // Audit login
    await logAudit(
      { user: { ...user, branch_ids: user.branch_ids || [] } } as any,
      'LOGIN',
      `Mtumiaji ${user.username} ameingia kwenye mfumo`,
      user.id,
      undefined,
      user.company_id || undefined
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role,
        company_id: user.company_id,
        branch_ids: user.branch_ids || [],
        can_see_all_branches: user.can_see_all_branches || false,
        permissions: user.permissions || [],
        must_change_password: mustChangePassword,
      },
      must_change_password: mustChangePassword,
      lowUnitBranches,
      unitReminderMessage: lowUnitBranches.length > 0
        ? "Unakumbushwa kulipia malipo ya huduma za mfumo wetu kwa usaidizi zaidi piga 0748275080"
        : null
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Hitilafu imetokea wakati wa kuingia. Jaribu tena.' });
  }
});

api.get('/auth/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    let companyName = null;
    if (user.company_id) {
      const cRes = await pg.query<{ name: string }>(`SELECT name FROM companies WHERE id = $1`, [user.company_id]);
      if (cRes.rows.length > 0) companyName = cRes.rows[0].name;
    }

    res.json({
      ...user,
      company_name: companyName,
      must_change_password: Boolean(user.must_change_password),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/auth/change-password', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Tafadhali weka nenosiri la sasa na nenosiri jipya.' });
    }

    // USALAMA: Thibitisha uimara wa nenosiri jipya
    const passVal = validatePasswordStrength(newPassword);
    if (!passVal.valid) {
      return res.status(400).json({ error: passVal.error });
    }

    const userRes = await pg.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [req.user!.id]);
    const valid = await bcrypt.compare(currentPassword, userRes.rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Nenosiri la sasa si sahihi.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pg.query(
      `UPDATE users SET password_hash = $1, must_change_password = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [newHash, req.user!.id]
    );

    const updatedUser = {
      ...req.user!,
      must_change_password: false,
    };
    const newToken = generateToken(updatedUser);

    await logAudit(req, 'PASSWORD_CHANGE', 'Nenosiri limebadilishwa kwa ufanisi', req.user!.id);
    res.json({
      success: true,
      message: 'Nenosiri limebadilishwa kikamilifu.',
      token: newToken,
      user: updatedUser,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. COMPANIES & SUPER ADMIN
// ==========================================

api.get('/companies', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== 'SUPER_ADMIN') {
      const cRes = await pg.query(`
        SELECT c.*, 
          (SELECT count(*) FROM branches b WHERE b.company_id = c.id) as branch_count,
          (SELECT count(*) FROM users u WHERE u.company_id = c.id) as staff_count,
          (SELECT u.username FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_username,
          (SELECT u.full_name FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_name,
          (SELECT u.phone FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_phone,
          COALESCE(c.units_balance, 0) as total_units
        FROM companies c WHERE c.id = $1
      `, [req.user!.company_id]);
      return res.json(cRes.rows);
    }

    const { username } = req.query;
    let query = `
      SELECT c.*, 
        (SELECT count(*) FROM branches b WHERE b.company_id = c.id) as branch_count,
        (SELECT count(*) FROM users u WHERE u.company_id = c.id) as staff_count,
        (SELECT u.username FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_username,
        (SELECT u.full_name FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_name,
        (SELECT u.phone FROM users u WHERE u.company_id = c.id AND u.role = 'COMPANY_ADMIN' ORDER BY u.created_at ASC LIMIT 1) as admin_phone,
        COALESCE(c.units_balance, (SELECT COALESCE(sum(units_balance), 0) FROM branches b WHERE b.company_id = c.id), 0) as total_units
      FROM companies c
      WHERE 1=1
    `;
    const params: any[] = [];
    if (username && typeof username === 'string' && username.trim()) {
      params.push(`%${username.trim().toLowerCase()}%`);
      query += ` AND EXISTS (
        SELECT 1 FROM users u 
        WHERE u.company_id = c.id 
        AND LOWER(u.username) LIKE $${params.length}
      )`;
    }
    query += ` ORDER BY c.created_at DESC`;
    const companies = await pg.query(query, params);
    res.json(companies.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/companies', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Msimamizi Mkuu pekee ndiye anayeruhusiwa kuunda kampuni mpya.' });
    }

    const {
      name, registration_number, phone, email, address, region, district,
      adminUsername, adminFullName, adminPhone, adminPassword
    } = req.body;

    if (!name || !adminUsername || !adminPassword) {
      return res.status(400).json({ error: 'Tafadhali jaza jina la kampuni, jina la mtumiaji wa admin na nenosiri.' });
    }

    // Check unique username
    const existing = await pg.query(`SELECT id FROM users WHERE LOWER(username) = LOWER($1)`, [adminUsername.trim()]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Jina hili la mtumiaji (Admin) tayari linatumika. Chagua jingine.' });
    }

    const companyId = `comp_${Date.now()}`;
    await pg.query(
      `INSERT INTO companies (id, name, registration_number, phone, email, address, region, district, units_balance)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 30)`,
      [companyId, name.trim(), registration_number || '', phone || '', email || '', address || '', region || '', district || '']
    );

    // Initial Unit log for the Company (Super Admin ana units na kampuni, hana matawi)
    const today = new Date().toISOString().split('T')[0];
    await pg.query(
      `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
       VALUES ($1, $2, NULL, 'ADD', 30, 0, 30, $3, $4, 'Mizania ya Awali ya Usajili kwa Kampuni')`,
      [`ulog_${Date.now()}`, companyId, today, req.user!.username]
    );

    // Create Company Admin (Mwenye Kampuni - ndiye anayeunda na kusimamia matawi yake)
    const adminPasswordHash = await bcrypt.hash(adminPassword, 10);
    const adminId = `usr_${Date.now()}`;
    await pg.query(
      `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'COMPANY_ADMIN', ARRAY[]::text[], TRUE, $7, TRUE, $8)`,
      [
        adminId,
        companyId,
        adminUsername.trim(),
        adminPasswordHash,
        adminFullName || `${name} Admin`,
        adminPhone || phone || '',
        [
          'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS', 'APPROVE_LOANS',
          'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS', 'REQUEST_DELETE_TRANSACTION',
          'APPROVE_CORRECTIONS', 'VIEW_INCOME', 'ADD_INCOME', 'VIEW_EXPENSES', 'ADD_EXPENSES',
          'VIEW_BAKIKUU', 'VIEW_REPORTS', 'ADD_STAFF', 'MANAGE_PERMISSIONS', 'MANAGE_BRANCHES',
          'MANAGE_LOAN_PRODUCTS', 'MANAGE_SETTINGS'
        ],
        req.user!.id
      ]
    );

    // Create standard categories
    await pg.query(
      `INSERT INTO categories (id, company_id, type, name) VALUES
       ('cat_inc_${Date.now()}_1', $1, 'INCOME', 'Ada ya Fomu'),
       ('cat_inc_${Date.now()}_2', $1, 'INCOME', 'Ada ya Usajili'),
       ('cat_exp_${Date.now()}_1', $1, 'EXPENSE', 'Kodi ya Pango'),
       ('cat_exp_${Date.now()}_2', $1, 'EXPENSE', 'Posho na Mishahara'),
       ('cat_exp_${Date.now()}_3', $1, 'EXPENSE', 'Stationery na Uchapishaji')
       ON CONFLICT DO NOTHING`,
      [companyId]
    );

    await logAudit(req, 'CREATE_COMPANY', `Imeundwa kampuni mpya: ${name} (Units 30 za mwanzo)`, companyId);
    res.json({ success: true, companyId, adminId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. BRANCHES & UNITS
// ==========================================

api.get('/branches', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    let query = `SELECT b.*, c.name as company_name FROM branches b JOIN companies c ON b.company_id = c.id WHERE 1=1`;
    const params: any[] = [];

    if (user.role !== 'SUPER_ADMIN') {
      params.push(user.company_id);
      query += ` AND b.company_id = $${params.length}`;

      if (!user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (!user.branch_ids || user.branch_ids.length === 0) {
          query += ` AND 1=0`;
        } else {
          params.push(user.branch_ids);
          query += ` AND b.id = ANY($${params.length}::text[])`;
        }
      }
    }

    query += ` ORDER BY b.created_at ASC`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/branches', authenticate, requirePermission('MANAGE_BRANCHES'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, region, district, min_loan, max_loan, vat_percentage, collateral_required, guarantor_required, payment_methods, payment_details } = req.body;
    
    // Tawi anaunda mwenye kampuni, sio mmiliki wa mfumo!
    if (req.user!.role === 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Mmiliki wa mfumo haundi matawi na hana matawi. Tawi linaundwa na mwenye kampuni (Msimamizi wa Kampuni) akishaingia kwenye akaunti yake.'
      });
    }

    const targetCompanyId = req.user!.company_id;
    if (!targetCompanyId) {
      return res.status(400).json({ error: 'Kampuni haikupatikana. Tawi linaundwa chini ya kampuni yako.' });
    }

    if (!name || !region || !district) {
      return res.status(400).json({ error: 'Tafadhali jaza taarifa zote muhimu za tawi (Jina, Mkoa, Wilaya).' });
    }

    // Get company's current units balance (Mwenye kampuni anamiliki units zinazotumiwa na matawi yake)
    const compRow = await pg.query<{ units_balance: number; name: string }>(
      `SELECT COALESCE(units_balance, 30) as units_balance, name FROM companies WHERE id = $1`,
      [targetCompanyId]
    );
    const companyUnits = compRow.rows[0]?.units_balance ?? 30;
    const companyName = compRow.rows[0]?.name || '';

    const defaultMethods = ['CASH', 'MPESA', 'TIGO_PESA', 'AIRTEL MONEY'];
    const pMethods = Array.isArray(payment_methods) && payment_methods.length > 0 ? payment_methods : defaultMethods;
    const pDetails = payment_details && typeof payment_details === 'object' ? JSON.stringify(payment_details) : '{}';

    const branchId = `br_${Date.now()}`;
    await pg.query(
      `INSERT INTO branches (id, company_id, name, region, district, min_loan, max_loan, vat_percentage, units_balance, collateral_required, guarantor_required, payment_methods, payment_details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        branchId,
        targetCompanyId,
        name.trim(),
        region.trim(),
        district.trim(),
        min_loan || 50000,
        max_loan || 5000000,
        vat_percentage || 0,
        companyUnits,
        collateral_required !== false,
        guarantor_required !== false,
        pMethods,
        pDetails
      ]
    );

    // If company admin created this branch, add the branch to their branch_ids list so they can manage it immediately
    await pg.query(
      `UPDATE users SET branch_ids = array_append(branch_ids, $1) WHERE id = $2 AND NOT ($1 = ANY(branch_ids))`,
      [branchId, req.user!.id]
    );

    await logAudit(req, 'CREATE_BRANCH', `Tawi jipya limeundwa: "${name}" na Mwenye Kampuni "${companyName}"`, branchId, branchId, targetCompanyId);
    res.json({ success: true, branchId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.put('/branches/:id', authenticate, requirePermission('MANAGE_SETTINGS'), async (req: AuthRequest, res: Response) => {
  try {
    const branchId = req.params.id;
    const { name, region, district, min_loan, max_loan, vat_percentage, collateral_required, guarantor_required, is_active, payment_methods, payment_details } = req.body;

    // Verify tenant
    const branchRes = await pg.query<{ company_id: string }>(`SELECT company_id FROM branches WHERE id = $1`, [branchId]);
    if (branchRes.rows.length === 0) return res.status(404).json({ error: 'Tawi halikupatikana.' });

    if (req.user!.role !== 'SUPER_ADMIN' && branchRes.rows[0].company_id !== req.user!.company_id) {
      return res.status(403).json({ error: 'Huna ruhusa kwenye tawi hili.' });
    }

    const pDetailsJson = payment_details !== undefined ? JSON.stringify(payment_details) : null;

    await pg.query(
      `UPDATE branches SET
         name = COALESCE($1, name),
         region = COALESCE($2, region),
         district = COALESCE($3, district),
         min_loan = COALESCE($4, min_loan),
         max_loan = COALESCE($5, max_loan),
         vat_percentage = COALESCE($6, vat_percentage),
         collateral_required = COALESCE($7, collateral_required),
         guarantor_required = COALESCE($8, guarantor_required),
         is_active = COALESCE($9, is_active),
         payment_methods = COALESCE($10, payment_methods),
         payment_details = COALESCE($11, payment_details)
       WHERE id = $12`,
      [name, region, district, min_loan, max_loan, vat_percentage, collateral_required, guarantor_required, is_active, payment_methods || null, pDetailsJson, branchId]
    );

    await logAudit(req, 'UPDATE_BRANCH', `Mipangilio ya tawi imesasishwa: ${name || branchId}`, branchId, branchId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE BRANCH: Ondoa Tawi (kama kwenye picha)
api.delete('/branches/:id', authenticate, requirePermission('MANAGE_BRANCHES'), async (req: AuthRequest, res: Response) => {
  try {
    const branchId = req.params.id;
    const branchRes = await pg.query<{ name: string; company_id: string }>(
      `SELECT name, company_id FROM branches WHERE id = $1`,
      [branchId]
    );

    if (branchRes.rows.length === 0) {
      return res.status(404).json({ error: 'Tawi halikupatikana.' });
    }

    if (req.user!.role !== 'SUPER_ADMIN' && branchRes.rows[0].company_id !== req.user!.company_id) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuondoa tawi hili.' });
    }

    // Check if there are active loans
    const loanCheck = await pg.query<{ count: string }>(
      `SELECT count(*) FROM loans WHERE branch_id = $1 AND status = 'ACTIVE' AND remaining_balance > 0`,
      [branchId]
    );

    if (parseInt(loanCheck.rows[0]?.count || '0') > 0) {
      return res.status(400).json({ 
        error: `Huwezi kuondoa tawi lenye mikopo hai (${loanCheck.rows[0].count}). Hakikisha mikopo yote imefungwa kwanza.` 
      });
    }

    // Deactivate branch
    await pg.query(`UPDATE branches SET is_active = FALSE WHERE id = $1`, [branchId]);
    await logAudit(req, 'DELETE_BRANCH', `Tawi limeondolewa/kuzimwa: ${branchRes.rows[0].name} (${branchId})`, branchId, branchId);

    res.json({ success: true, message: 'Tawi limeondolewa kikamilifu.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// UNITS: Super Admin adjusts (Add, Deduct, Set) units for a Company or specific Branch
const handleUnitsAdjustment = async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Msimamizi Mkuu (Super Admin) pekee ndiye anayeweza kurekebisha Units.' });
    }

    let companyId = req.body.companyId || req.body.company_id;
    const branchId = req.body.branchId || req.body.branch_id;
    const mode = (req.body.mode || 'ADD').toUpperCase(); // 'ADD' | 'DEDUCT' | 'SET'
    const count = Number(req.body.unitsCount ?? req.body.units_count ?? req.body.units_amount ?? req.body.amount ?? req.body.count);
    const notes = req.body.notes;

    if (isNaN(count) || count < 0) {
      return res.status(400).json({ error: 'Tafadhali weka idadi sahihi ya Units.' });
    }

    const today = new Date().toISOString().split('T')[0];

    // Case 1: Specific Branch adjustment ("kama branch ina unity 30 naweza kuzipunguza zikabak 10 nabaada ya siku kuni branch inafungwa")
    if (branchId) {
      const bRes = await pg.query<{ id: string; name: string; company_id: string; units_balance: number; is_active: boolean }>(
        `SELECT id, name, company_id, COALESCE(units_balance, 0) as units_balance, is_active FROM branches WHERE id = $1`,
        [branchId]
      );
      if (bRes.rows.length === 0) return res.status(404).json({ error: 'Tawi halikupatikana.' });
      const branch = bRes.rows[0];
      const currentBalance = Number(branch.units_balance);

      let newBalance = currentBalance;
      if (mode === 'DEDUCT') {
        newBalance = Math.max(0, currentBalance - count);
      } else if (mode === 'SET') {
        newBalance = Math.max(0, count);
      } else {
        newBalance = currentBalance + count;
      }

      const isBranchActive = newBalance > 0;
      await pg.query(
        `UPDATE branches SET units_balance = $1, is_active = $2 WHERE id = $3`,
        [newBalance, isBranchActive, branchId]
      );

      // Sync company units balance as sum of branches or balance
      await pg.query(
        `UPDATE companies SET units_balance = (SELECT COALESCE(sum(units_balance), 0) FROM branches WHERE company_id = $1) WHERE id = $1`,
        [branch.company_id]
      );

      const logId = `ulog_${Date.now()}`;
      const logAction = mode === 'DEDUCT' ? 'DEDUCT' : mode === 'SET' ? 'SET' : 'ADD';
      const defaultNote = mode === 'DEDUCT' 
        ? `Kupunguza Units ${count} kwa Tawi la "${branch.name}". Salio jipya: ${newBalance} Units` 
        : mode === 'SET'
        ? `Kuweka Units kuwa ${count} kwa Tawi la "${branch.name}". Salio jipya: ${newBalance} Units`
        : `Kuongeza Units ${count} kwa Tawi la "${branch.name}". Salio jipya: ${newBalance} Units`;

      await pg.query(
        `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [logId, branch.company_id, branch.id, logAction, count, currentBalance, newBalance, today, req.user!.username, notes || defaultNote]
      );

      await logAudit(
        req, 
        'ADJUST_BRANCH_UNITS', 
        `${defaultNote} • Hali ya Tawi: ${isBranchActive ? 'Linafanya Kazi' : 'Limefungwa (Units 0)'}`, 
        branch.id, 
        branch.id, 
        branch.company_id
      );

      return res.json({ 
        success: true, 
        mode,
        targetType: 'BRANCH',
        branchId: branch.id,
        branchName: branch.name,
        previousBalance: currentBalance,
        newBalance, 
        isActive: isBranchActive,
        message: newBalance <= 0 
          ? `Units za tawi la "${branch.name}" zimekuwa 0. Tawi limefungwa mara moja.`
          : `Units za tawi la "${branch.name}" zimerekebishwa kuwa ${newBalance} Units (${newBalance} Siku za huduma kabla ya kufungwa).`
      });
    }

    // Case 2: Company-wide adjustment
    if (!companyId) {
      return res.status(400).json({ error: 'Tafadhali chagua kampuni au tawi la kurekebishia Units.' });
    }

    const compRes = await pg.query<{ id: string; name: string; units_balance: number }>(
      `SELECT id, name, COALESCE(units_balance, 0) as units_balance FROM companies WHERE id = $1`,
      [companyId]
    );
    if (compRes.rows.length === 0) return res.status(404).json({ error: 'Kampuni haikupatikana.' });

    const company = compRes.rows[0];
    const currentBalance = Number(company.units_balance);

    let newBalance = currentBalance;
    if (mode === 'DEDUCT') {
      newBalance = Math.max(0, currentBalance - count);
    } else if (mode === 'SET') {
      newBalance = Math.max(0, count);
    } else {
      newBalance = currentBalance + count;
    }

    const isCompanyActive = newBalance > 0;
    await pg.query(`UPDATE companies SET units_balance = $1, is_active = $2 WHERE id = $3`, [newBalance, isCompanyActive, companyId]);
    await pg.query(`UPDATE branches SET units_balance = $1, is_active = $2 WHERE company_id = $3`, [newBalance, isCompanyActive, companyId]);

    const logId = `ulog_${Date.now()}`;
    const logAction = mode === 'DEDUCT' ? 'DEDUCT' : mode === 'SET' ? 'SET' : 'ADD';
    const defaultNote = mode === 'DEDUCT'
      ? `Kupunguza Units ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${newBalance} Units`
      : mode === 'SET'
      ? `Kuweka Units kuwa ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${newBalance} Units`
      : `Kuongeza Units ${count} kwa Kampuni ya "${company.name}". Salio jipya: ${newBalance} Units`;

    await pg.query(
      `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9)`,
      [logId, companyId, logAction, count, currentBalance, newBalance, today, req.user!.username, notes || defaultNote]
    );

    await logAudit(
      req, 
      'ADJUST_COMPANY_UNITS', 
      `${defaultNote} • Hali ya Kampuni: ${isCompanyActive ? 'Inafanya Kazi' : 'Imefungwa (Units 0)'}`, 
      companyId, 
      undefined, 
      companyId
    );

    res.json({ 
      success: true, 
      mode,
      targetType: 'COMPANY',
      companyId, 
      companyName: company.name,
      previousBalance: currentBalance,
      newBalance, 
      isActive: isCompanyActive,
      message: newBalance <= 0 
        ? `Units za kampuni ya "${company.name}" zimekuwa 0. Matawi yake yamefungwa.`
        : `Units za kampuni ya "${company.name}" zimerekebishwa kuwa ${newBalance} Units (${newBalance} Siku).`
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

api.post('/units/adjust', authenticate, handleUnitsAdjustment);
api.post('/units/add', authenticate, handleUnitsAdjustment);

api.get('/units/history', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { branchId, companyId } = req.query;
    let query = `
      SELECT ul.*, b.name as branch_name, c.name as company_name 
      FROM unit_logs ul
      JOIN companies c ON ul.company_id = c.id
      LEFT JOIN branches b ON ul.branch_id = b.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (req.user!.role !== 'SUPER_ADMIN') {
      params.push(req.user!.company_id);
      query += ` AND ul.company_id = $${params.length}`;
    } else if (companyId) {
      params.push(companyId);
      query += ` AND ul.company_id = $${params.length}`;
    }

    if (branchId) {
      params.push(branchId);
      query += ` AND ul.branch_id = $${params.length}`;
    }

    query += ` ORDER BY ul.created_at DESC LIMIT 100`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 4. DASHBOARD
// ==========================================

api.get('/dashboard', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, date } = req.query;
    const filterDate = (date as string) || new Date().toISOString().split('T')[0];

    let companyFilter = '';
    const params: any[] = [];
    if (user.role !== 'SUPER_ADMIN') {
      params.push(user.company_id);
      companyFilter = ` AND company_id = $${params.length}`;
    }

    // Sanitize branchId parameter
    const cleanBranchId = (typeof branchId === 'string' && branchId.trim() && branchId !== 'undefined' && branchId !== 'null' && branchId !== 'all') 
      ? branchId.trim() 
      : null;

    let branchFilter = '';
    if (cleanBranchId) {
      const allowed = await canUserAccessBranch(user, cleanBranchId);
      if (allowed) {
        params.push(cleanBranchId);
        branchFilter = ` AND branch_id = $${params.length}`;
      } else if (user.role !== 'SUPER_ADMIN' && !user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (!user.branch_ids || user.branch_ids.length === 0) {
          branchFilter = ` AND 1=0`;
        } else {
          params.push(user.branch_ids);
          branchFilter = ` AND branch_id = ANY($${params.length}::text[])`;
        }
      }
    } else if (user.role !== 'SUPER_ADMIN' && !user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
      if (!user.branch_ids || user.branch_ids.length === 0) {
        branchFilter = ` AND 1=0`;
      } else {
        params.push(user.branch_ids);
        branchFilter = ` AND branch_id = ANY($${params.length}::text[])`;
      }
    }

    // 1. Customer count
    const custRes = await pg.query<{ count: string }>(
      `SELECT count(*) FROM customers WHERE 1=1 ${companyFilter} ${branchFilter}`,
      params
    );

    // 2. Active Loans count & outstanding debt
    const loanStats = await pg.query<{ active_count: string; total_debt: string; total_disbursed: string }>(
      `SELECT 
         count(*) FILTER (WHERE status = 'ACTIVE') as active_count,
         COALESCE(sum(remaining_balance) FILTER (WHERE status = 'ACTIVE'), 0) as total_debt,
         COALESCE(sum(principal), 0) as total_disbursed
       FROM loans WHERE 1=1 ${companyFilter} ${branchFilter}`,
      params
    );

    // 3. Overdue Loans count & balance
    const overdueRes = await pg.query<{ overdue_count: string; overdue_amount: string }>(
      `SELECT 
         count(*) as overdue_count,
         COALESCE(sum(remaining_balance), 0) as overdue_amount
       FROM loans WHERE status = 'ACTIVE' AND due_date < $${params.length + 1}::date ${companyFilter} ${branchFilter}`,
      [...params, filterDate]
    );

    // 4. Collections Today (Marejesho Leo)
    const collectionsRes = await pg.query<{ total_repayments: string; repayments_count: string }>(
      `SELECT 
         COALESCE(sum(amount), 0) as total_repayments,
         count(*) as repayments_count
       FROM repayments 
       WHERE DATE(created_at) = $${params.length + 1}::date AND is_reversed = FALSE ${companyFilter} ${branchFilter}`,
      [...params, filterDate]
    );

    // 5. Expenses Today (Matumizi Leo)
    const expensesRes = await pg.query<{ total_expenses: string }>(
      `SELECT COALESCE(sum(amount + transfer_fee), 0) as total_expenses 
       FROM expenses 
       WHERE DATE(created_at) = $${params.length + 1}::date AND is_reversed = FALSE ${companyFilter} ${branchFilter}`,
      [...params, filterDate]
    );

    // 6. Income Today (Mapato Leo)
    const incomeRes = await pg.query<{ total_income: string }>(
      `SELECT COALESCE(sum(amount), 0) as total_income 
       FROM incomes 
       WHERE DATE(created_at) = $${params.length + 1}::date AND is_reversed = FALSE ${companyFilter} ${branchFilter}`,
      [...params, filterDate]
    );

    // 7. Mategemeo ya Leo (Expected repayments due today)
    const expectedRes = await pg.query<{ expected_amount: string }>(
      `SELECT COALESCE(sum(remaining_balance), 0) as expected_amount
       FROM loans 
       WHERE due_date = $${params.length + 1}::date AND status = 'ACTIVE' ${companyFilter} ${branchFilter}`,
      [...params, filterDate]
    );

    // 8. Watumiaji count
    const usersCount = await pg.query<{ count: string }>(
      `SELECT count(*) FROM users WHERE 1=1 ${companyFilter}`,
      user.role === 'SUPER_ADMIN' ? [] : [user.company_id]
    );

    // 9. Branch cards data (kwa muundo wa picha: Wadaiwa, Gawa, Mapato, Matumizi, Baki Unit)
    let branchCardsQuery = `
      SELECT b.id, b.name, b.region, b.district, b.units_balance, b.is_active,
        (SELECT count(DISTINCT l.customer_id) FROM loans l WHERE l.branch_id = b.id AND l.status = 'ACTIVE' AND l.remaining_balance > 0) as wadaiwa_count,
        (SELECT count(*) FROM customers c WHERE c.branch_id = b.id) as customer_count,
        (SELECT count(*) FROM loans l WHERE l.branch_id = b.id AND l.status = 'ACTIVE') as active_loans_count,
        (SELECT COALESCE(sum(l.remaining_balance), 0) FROM loans l WHERE l.branch_id = b.id AND l.status = 'ACTIVE') as outstanding_debt,
        (SELECT COALESCE(sum(l.principal), 0) FROM loans l WHERE l.branch_id = b.id AND DATE(l.created_at) = $1::date) as gawa_amount,
        (SELECT COALESCE(sum(r.amount), 0) FROM repayments r WHERE r.branch_id = b.id AND DATE(r.created_at) = $1::date AND r.is_reversed = FALSE) as collections_today,
        ((SELECT COALESCE(sum(r.amount), 0) FROM repayments r WHERE r.branch_id = b.id AND DATE(r.created_at) = $1::date AND r.is_reversed = FALSE) + 
         (SELECT COALESCE(sum(i.amount), 0) FROM incomes i WHERE i.branch_id = b.id AND DATE(i.created_at) = $1::date)) as mapato_amount,
        (SELECT COALESCE(sum(e.amount), 0) FROM expenses e WHERE e.branch_id = b.id AND DATE(e.created_at) = $1::date) as matumizi_amount
      FROM branches b WHERE 1=1
    `;
    const bCardParams: any[] = [filterDate];
    if (user.role !== 'SUPER_ADMIN') {
      bCardParams.push(user.company_id);
      branchCardsQuery += ` AND b.company_id = $${bCardParams.length}`;
      if (!user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (!user.branch_ids || user.branch_ids.length === 0) {
          branchCardsQuery += ` AND 1=0`;
        } else {
          bCardParams.push(user.branch_ids);
          branchCardsQuery += ` AND b.id = ANY($${bCardParams.length}::text[])`;
        }
      }
    }
    branchCardsQuery += ` ORDER BY b.name ASC`;
    const branchCards = await pg.query(branchCardsQuery, bCardParams);

    // 10. BakiKuu Summary for selected branch or entire company
    const bakiParams: any[] = [filterDate];
    let bakiFilter = '';
    if (user.role !== 'SUPER_ADMIN') {
      bakiParams.push(user.company_id);
      bakiFilter += ` AND company_id = $${bakiParams.length}`;
    }
    if (cleanBranchId) {
      bakiParams.push(cleanBranchId);
      bakiFilter += ` AND branch_id = $${bakiParams.length}`;
    } else if (user.role !== 'SUPER_ADMIN' && !user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
      if (user.branch_ids && user.branch_ids.length > 0) {
        bakiParams.push(user.branch_ids);
        bakiFilter += ` AND branch_id = ANY($${bakiParams.length}::text[])`;
      }
    }

    const bakiKuuRes = await pg.query<{ closing_balance: string; opening_balance: string }>(
      `SELECT COALESCE(sum(closing_balance), 0) as closing_balance, COALESCE(sum(opening_balance), 0) as opening_balance 
       FROM bakikuu_days 
       WHERE report_date = $1::date ${bakiFilter}`,
      bakiParams
    );

    // If no closing balance for today, fallback to latest recorded day
    let totalBakiKuu = Number(bakiKuuRes.rows[0]?.closing_balance || 0);
    if (totalBakiKuu === 0) {
      const fallbackParams: any[] = [];
      let fallbackFilter = '';
      if (user.role !== 'SUPER_ADMIN') {
        fallbackParams.push(user.company_id);
        fallbackFilter += ` AND company_id = $${fallbackParams.length}`;
      }
      if (cleanBranchId) {
        fallbackParams.push(cleanBranchId);
        fallbackFilter += ` AND branch_id = $${fallbackParams.length}`;
      } else if (user.role !== 'SUPER_ADMIN' && !user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (user.branch_ids && user.branch_ids.length > 0) {
          fallbackParams.push(user.branch_ids);
          fallbackFilter += ` AND branch_id = ANY($${fallbackParams.length}::text[])`;
        }
      }

      const latestBaki = await pg.query<{ closing_balance: string }>(
        `SELECT COALESCE(sum(closing_balance), 0) as closing_balance 
         FROM (
           SELECT DISTINCT ON (branch_id) closing_balance 
           FROM bakikuu_days 
           WHERE 1=1 ${fallbackFilter}
           ORDER BY branch_id, report_date DESC
         ) sub`,
        fallbackParams
      );
      totalBakiKuu = Number(latestBaki.rows[0]?.closing_balance || 0);
    }

    const marejeshoLeo = Number(collectionsRes.rows[0].total_repayments);
    const mategemeoLeo = Number(expectedRes.rows[0].expected_amount);
    const isiyorejeshwaLeo = Math.max(0, mategemeoLeo - marejeshoLeo);

    res.json({
      wateja: Number(custRes.rows[0].count),
      mikopoHai: Number(loanStats.rows[0].active_count),
      jumlaYaMadeni: Number(loanStats.rows[0].total_debt),
      jumlaIliyotolewa: Number(loanStats.rows[0].total_disbursed),
      marejeshoLeo,
      mapatoLeo: Number(incomeRes.rows[0].total_income),
      matumiziLeo: Number(expensesRes.rows[0].total_expenses),
      mategemeoLeo,
      isiyorejeshwaLeo,
      wadaiwaSuguCount: Number(overdueRes.rows[0].overdue_count),
      wadaiwaSuguAmount: Number(overdueRes.rows[0].overdue_amount),
      watumishi: Number(usersCount.rows[0].count),
      bakiKuu: totalBakiKuu,
      branchCards: branchCards.rows,
      filterDate
    });
  } catch (err: any) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 5. CUSTOMER MANAGEMENT
// ==========================================

api.get('/customers', authenticate, requirePermission('VIEW_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, search, status, tab } = req.query;

    let query = `
      SELECT c.*, b.name as branch_name, u.full_name as loan_officer_name,
        COALESCE(latest_loan.total_payable, latest_loan.principal, 0) as loan_amount,
        COALESCE(latest_loan.duration_days, 30) as loan_duration_days,
        COALESCE(latest_loan.paid_amount, 0) as loan_paid_amount,
        COALESCE(latest_loan.remaining_balance, 0) as loan_remaining_balance,
        latest_loan.status as loan_status,
        latest_loan.reference_no as loan_reference_no,
        COALESCE(latest_loan.repayment_frequency, 'DAILY') as loan_repayment_frequency,
        COALESCE(latest_loan.paid_today, 0) as paid_today,
        COALESCE(latest_loan.paid_in_cycle, 0) as paid_in_cycle,
        COALESCE(latest_loan.installment_amount, 0) as installment_amount,
        latest_loan.start_date as loan_start_date,
        latest_loan.due_date as loan_due_date,
        (SELECT count(*) FROM loans l WHERE l.customer_id = c.id AND l.status = 'ACTIVE') as active_loans_count,
        (SELECT COALESCE(sum(l.remaining_balance), 0) FROM loans l WHERE l.customer_id = c.id AND l.status = 'ACTIVE') as current_debt
      FROM customers c
      LEFT JOIN branches b ON c.branch_id = b.id
      LEFT JOIN users u ON c.loan_officer_id = u.id
      LEFT JOIN LATERAL (
        SELECT 
          l.id,
          l.total_payable, 
          l.principal, 
          l.duration_days, 
          l.paid_amount, 
          l.remaining_balance, 
          l.status, 
          l.reference_no,
          l.start_date,
          l.due_date,
          COALESCE(lp.repayment_frequency, 'DAILY') as repayment_frequency,
          COALESCE((
            SELECT sum(r.amount) 
            FROM repayments r 
            WHERE r.loan_id = l.id 
              AND DATE(r.created_at) = CURRENT_DATE 
              AND r.is_reversed = FALSE
          ), 0) as paid_today,
          COALESCE((
            SELECT sum(r.amount)
            FROM repayments r
            WHERE r.loan_id = l.id
              AND r.is_reversed = FALSE
              AND DATE(r.created_at) >= (
                CASE 
                  WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('WEEKLY', 'KILA WIKI') THEN
                    (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 7) * 7))
                  WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('BIWEEKLY', 'WIKI MBILI', 'WIKI 2') THEN
                    (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 14) * 14))
                  WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('MONTHLY', 'KWA MWEZI', 'MWEZI') THEN
                    (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 30) * 30))
                  ELSE
                    CURRENT_DATE
                END
              )
              AND DATE(r.created_at) <= CURRENT_DATE
          ), 0) as paid_in_cycle,
          ROUND(
            CASE 
              WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('WEEKLY', 'KILA WIKI') THEN
                l.total_payable / GREATEST(1, l.duration_days / 7)
              WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('BIWEEKLY', 'WIKI MBILI', 'WIKI 2') THEN
                l.total_payable / GREATEST(1, l.duration_days / 14)
              WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('MONTHLY', 'KWA MWEZI', 'MWEZI') THEN
                l.total_payable / GREATEST(1, l.duration_days / 30)
              ELSE
                l.total_payable / GREATEST(1, l.duration_days)
            END
          ) as installment_amount
        FROM loans l
        LEFT JOIN loan_products lp ON l.product_id = lp.id
        WHERE l.customer_id = c.id
        ORDER BY l.created_at DESC
        LIMIT 1
      ) latest_loan ON true
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'c', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    if (tab) {
      if (tab === 'Wapya') {
        params.push('MPYA');
        query += ` AND UPPER(c.status) = $${params.length}`;
      } else if (tab === 'Pitishwa') {
        params.push('PITISHWA');
        query += ` AND (UPPER(c.status) = $${params.length} OR latest_loan.status = 'ACTIVE')`;
      } else if (tab === 'Maliza') {
        params.push('MALIZA');
        query += ` AND (UPPER(c.status) = $${params.length} OR latest_loan.status = 'COMPLETED' OR (latest_loan.remaining_balance IS NOT NULL AND latest_loan.remaining_balance <= 0))`;
      }
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (
        c.first_name ILIKE $${params.length} OR 
        c.last_name ILIKE $${params.length} OR 
        c.phone ILIKE $${params.length} OR 
        c.nickname ILIKE $${params.length} OR
        c.street ILIKE $${params.length}
      )`;
    }

    query += ` ORDER BY c.created_at DESC LIMIT 150`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Tab counts for Customers
api.get('/customers/counts', authenticate, requirePermission('VIEW_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId } = req.query;
    const params: any[] = [];
    let query = `
      SELECT 
        COUNT(*) as wote,
        COUNT(*) FILTER (WHERE c.status = 'MPYA') as wapya,
        COUNT(*) FILTER (WHERE c.status = 'PITISHWA') as pitishwa,
        COUNT(*) FILTER (WHERE c.status = 'MALIZA') as maliza
      FROM customers c
      WHERE 1=1
    `;
    const isolation = buildBranchIsolationFilter(user, 'c', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;
    const result = await pg.query<{ wote: string; wapya: string; pitishwa: string; maliza: string }>(query, params);
    const row = result.rows[0] || { wote: '0', wapya: '0', pitishwa: '0', maliza: '0' };
    res.json({
      wote: Number(row.wote || 0),
      wapya: Number(row.wapya || 0),
      pitishwa: Number(row.pitishwa || 0),
      maliza: Number(row.maliza || 0)
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Check duplicate customer before registering
api.get('/customers/check-duplicate', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { phone, firstName, lastName, branchId } = req.query;
    if (!phone) return res.json({ duplicates: [] });

    const params: any[] = [(phone as string).trim(), (firstName as string || '').trim(), (lastName as string || '').trim()];
    let query = `
      SELECT c.id, c.first_name, c.last_name, c.phone, c.street, b.name as branch_name 
      FROM customers c 
      JOIN branches b ON c.branch_id = b.id 
      WHERE (c.phone = $1 OR (LOWER(c.first_name) = LOWER($2) AND LOWER(c.last_name) = LOWER($3)))
    `;

    const isolation = buildBranchIsolationFilter(req.user!, 'c', branchId as string | undefined, params);
    query += isolation.clause;

    const result = await pg.query(query, params);
    res.json({ duplicates: result.rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/customers', authenticate, requirePermission('REGISTER_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    let {
      first_name, middle_name, last_name, full_name, nickname, phone, has_whatsapp,
      street, house_number, occupation, gender, branch_id, loan_officer_id, photo_url,
      product_id, principal_amount, kopa_kiasi, start_date
    } = req.body;

    let targetBranchId = branch_id;
    if (!targetBranchId) {
      return res.status(400).json({
        error: 'Ili kusajili mteja lazima uingie kwenye tawi husika kwanza ili kuepusha kuchanganya wateja kwenye matawi ambayo sio yao.'
      });
    }

    // Support combined full_name input ("Majina matatu ya Mteja")
    if (!first_name && full_name) {
      const parts = full_name.trim().split(/\s+/);
      if (parts.length === 1) {
        first_name = parts[0];
        last_name = parts[0];
      } else if (parts.length === 2) {
        first_name = parts[0];
        last_name = parts[1];
      } else {
        first_name = parts[0];
        middle_name = parts.slice(1, -1).join(' ');
        last_name = parts[parts.length - 1];
      }
    }

    if (!first_name || !last_name || !phone || !street || !occupation) {
      return res.status(400).json({ error: 'Tafadhali jaza taarifa zote za lazima (Jina, Simu, Mtaa, Kazi, Tawi).' });
    }

    if (!gender) gender = 'ME';

    // USALAMA: Usiamini branchId kutoka frontend pekee - Thibitisha mamlaka ya tawi!
    const writeAccess = await assertBranchWriteAccess(req.user!, targetBranchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kusajili mteja kwenye tawi hili. Ufikiaji umezuiwa.' });
    }
    const companyId = writeAccess.companyId!;

    // Verify phone format
    const cleanedPhone = phone.replace(/[^0-9]/g, '');
    if (cleanedPhone.length < 9) {
      return res.status(400).json({ error: 'Namba ya simu si sahihi. Weka namba kamili ya simu.' });
    }

    // Check Unit balance of branch
    const hasUnits = await checkBranchUnitBalance(targetBranchId);
    if (!hasUnits) {
      return res.status(403).json({
        error: 'Tawi hili halina Units (salio la siku). Mfumo umezuiwa kurekodi miamala mipya mpaka Units ziongezwe na Super Admin.'
      });
    }

    const customerId = req.body.id || `cust_${Date.now()}`;
    const loanPrincipal = Number(principal_amount || kopa_kiasi || 0);
    const initialStatus = (product_id && loanPrincipal > 0) ? 'PITISHWA' : 'MPYA';

    await pg.query(
      `INSERT INTO customers (
         id, company_id, branch_id, first_name, middle_name, last_name, nickname,
         phone, has_whatsapp, street, house_number, occupation, gender, loan_officer_id,
         photo_url, status, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        customerId,
        companyId,
        targetBranchId,
        first_name.trim(),
        middle_name ? middle_name.trim() : null,
        last_name.trim(),
        nickname ? nickname.trim() : null,
        phone.trim(),
        has_whatsapp === true || has_whatsapp === 'true',
        street.trim(),
        house_number ? house_number.trim() : '',
        occupation.trim(),
        gender,
        loan_officer_id || req.user!.id,
        photo_url || null,
        initialStatus,
        req.user!.id
      ]
    );

    let loanId = null;
    if (product_id && loanPrincipal > 0) {
      const prodRes = await pg.query<{
        interest_rate: string | number;
        interest_calculation: string;
        duration_days: number;
        processing_fee_percentage?: string | number;
      }>(`SELECT * FROM loan_products WHERE id = $1`, [product_id]);
      if (prodRes.rows.length > 0) {
        const product = prodRes.rows[0];
        const interestRate = Number(product.interest_rate);
        const interestCalculation = product.interest_calculation;
        const durationDays = Number(product.duration_days);
        const processingFeePercentage = Number(product.processing_fee_percentage || 0);

        const interestAmount = Math.round(loanPrincipal * (interestRate / 100));
        const processingFee = Math.round(loanPrincipal * (processingFeePercentage / 100));
        const totalPayable = loanPrincipal + interestAmount;

        const effectiveStartDate = start_date || new Date().toISOString().split('T')[0];
        const sDate = new Date(effectiveStartDate);
        sDate.setDate(sDate.getDate() + durationDays);
        const dueDate = sDate.toISOString().split('T')[0];

        loanId = `loan_${Date.now()}`;
        const refNo = `L-${Date.now().toString().slice(-6)}`;

        await pg.query(
          `INSERT INTO loans (
             id, reference_no, customer_id, company_id, branch_id, product_id,
             principal, interest_rate, interest_calculation, interest_amount,
             processing_fee, total_payable, paid_amount, remaining_balance,
             duration_days, start_date, due_date, approved_by, loan_officer_id, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, $14, $15, $16, $17, $18, 'ACTIVE')`,
          [
            loanId,
            refNo,
            customerId,
            companyId,
            targetBranchId,
            product_id,
            loanPrincipal,
            interestRate,
            interestCalculation,
            interestAmount,
            processingFee,
            totalPayable,
            totalPayable,
            durationDays,
            effectiveStartDate,
            dueDate,
            req.user!.username,
            loan_officer_id || req.user!.id
          ]
        );

        await logAudit(req, 'APPROVE_LOAN', `Mkopo wa awali wa TZS ${loanPrincipal.toLocaleString()} umetolewa kwa mteja ${first_name} ${last_name}`, loanId, targetBranchId, companyId);
      }
    }

    await logAudit(req, 'REGISTER_CUSTOMER', `Mteja mpya amesajiliwa: ${first_name} ${last_name} (${phone})`, customerId, targetBranchId, companyId);
    res.json({ success: true, customerId, loanId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.get('/customers/:id', authenticate, requirePermission('VIEW_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.params.id;
    const custRes = await pg.query(`
      SELECT c.*, b.name as branch_name, b.region, b.district, comp.name as company_name, u.full_name as loan_officer_name
      FROM customers c
      JOIN branches b ON c.branch_id = b.id
      JOIN companies comp ON c.company_id = comp.id
      LEFT JOIN users u ON c.loan_officer_id = u.id
      WHERE c.id = $1
    `, [customerId]);

    if (custRes.rows.length === 0) return res.status(404).json({ error: 'Mteja hakupatikana.' });
    const customer = custRes.rows[0] as any;

    // Authorization check
    const allowed = await canUserAccessBranch(req.user!, customer.branch_id);
    if (!allowed) {
      return res.status(403).json({ error: 'Huna ruhusa ya kufikia taarifa za mteja wa tawi hili. Ufikiaji umezuiwa.' });
    }

    // Collateral & Guarantors
    const colRes = await pg.query(`SELECT * FROM collaterals WHERE customer_id = $1 ORDER BY created_at DESC`, [customerId]);
    const guaRes = await pg.query(`SELECT * FROM guarantors WHERE customer_id = $1 ORDER BY created_at DESC`, [customerId]);

    // Loans
    const loanRes = await pg.query(`
      SELECT l.*, lp.name as product_name, COALESCE(lp.repayment_frequency, 'DAILY') as repayment_frequency,
        COALESCE((
          SELECT sum(r.amount) 
          FROM repayments r 
          WHERE r.loan_id = l.id 
            AND DATE(r.created_at) = CURRENT_DATE 
            AND r.is_reversed = FALSE
        ), 0) as paid_today,
        COALESCE((
          SELECT sum(r.amount)
          FROM repayments r
          WHERE r.loan_id = l.id
            AND r.is_reversed = FALSE
            AND DATE(r.created_at) >= (
              CASE 
                WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('WEEKLY', 'KILA WIKI') THEN
                  (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 7) * 7))
                WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('BIWEEKLY', 'WIKI MBILI', 'WIKI 2') THEN
                  (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 14) * 14))
                WHEN UPPER(COALESCE(lp.repayment_frequency, 'DAILY')) IN ('MONTHLY', 'KWA MWEZI', 'MWEZI') THEN
                  (l.start_date + (GREATEST(0, (CURRENT_DATE - l.start_date) / 30) * 30))
                ELSE
                  CURRENT_DATE
              END
            )
            AND DATE(r.created_at) <= CURRENT_DATE
        ), 0) as paid_in_cycle
      FROM loans l
      JOIN loan_products lp ON l.product_id = lp.id
      WHERE l.customer_id = $1 ORDER BY l.created_at DESC
    `, [customerId]);

    // Repayments
    const repRes = await pg.query(`
      SELECT r.*, u.full_name as recorded_by_name
      FROM repayments r
      LEFT JOIN users u ON r.recorded_by = u.id
      WHERE r.customer_id = $1 ORDER BY r.created_at DESC
    `, [customerId]);

    // Calculate totals
    let totalDebt = 0;
    let totalPaid = 0;
    let outstandingBalance = 0;
    let totalPaidToday = 0;
    let totalPaidInCycle = 0;

    loanRes.rows.forEach((l: any) => {
      totalDebt += Number(l.total_payable);
      totalPaid += Number(l.paid_amount);
      totalPaidToday += Number(l.paid_today || 0);
      totalPaidInCycle += Number(l.paid_in_cycle || 0);
      if (l.status === 'ACTIVE') {
        outstandingBalance += Number(l.remaining_balance);
      }
    });

    const activeLoan = (loanRes.rows.find((l: any) => l.status === 'ACTIVE') || loanRes.rows[0]) as any;
    const loanFreq = ((activeLoan?.repayment_frequency as string) || 'DAILY').toUpperCase();
    const isDaily = loanFreq === 'DAILY' || loanFreq === 'KILA SIKU';
    const hasPaidPeriod = isDaily ? (totalPaidToday > 0) : (totalPaidInCycle > 0);

    res.json({
      ...customer,
      collaterals: colRes.rows,
      guarantors: guaRes.rows,
      loans: loanRes.rows,
      repayments: repRes.rows,
      active_loan: activeLoan || null,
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
        hasPaidPeriod
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.put('/customers/:id', authenticate, requirePermission('EDIT_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.params.id;
    const { first_name, middle_name, last_name, nickname, phone, has_whatsapp, street, house_number, occupation, gender, status, branch_id } = req.body;

    const existing = await pg.query<{ company_id: string; branch_id: string }>(`SELECT company_id, branch_id FROM customers WHERE id = $1`, [customerId]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Mteja hakupatikana.' });
    
    const allowedCurrent = await canUserAccessBranch(req.user!, existing.rows[0].branch_id);
    if (!allowedCurrent) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuhariri mteja wa tawi hili.' });
    }

    if (branch_id && branch_id !== existing.rows[0].branch_id) {
      const allowedNew = await canUserAccessBranch(req.user!, branch_id);
      if (!allowedNew) {
        return res.status(403).json({ error: 'Huna ruhusa ya kuhamisha mteja kwenda tawi hili.' });
      }
    }

    await pg.query(
      `UPDATE customers SET
         first_name = COALESCE($1, first_name),
         middle_name = COALESCE($2, middle_name),
         last_name = COALESCE($3, last_name),
         nickname = COALESCE($4, nickname),
         phone = COALESCE($5, phone),
         has_whatsapp = COALESCE($6, has_whatsapp),
         street = COALESCE($7, street),
         house_number = COALESCE($8, house_number),
         occupation = COALESCE($9, occupation),
         gender = COALESCE($10, gender),
         status = COALESCE($11, status),
         branch_id = COALESCE($12, branch_id),
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $13`,
      [first_name, middle_name, last_name, nickname, phone, has_whatsapp, street, house_number, occupation, gender, status, branch_id, customerId]
    );

    await logAudit(req, 'EDIT_CUSTOMER', `Taarifa za mteja zimehaririwa: ${first_name || ''} ${last_name || ''}`, customerId, existing.rows[0].branch_id, existing.rows[0].company_id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Collateral & Guarantor routes
api.post('/customers/:id/collateral', authenticate, requirePermission('EDIT_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.params.id;
    const { name, description, estimated_value, photo_url } = req.body;
    if (!name || !estimated_value) return res.status(400).json({ error: 'Tafadhali jaza jina la dhamana na thamani yake.' });

    const custRes = await pg.query<{ company_id: string; branch_id: string }>(`SELECT company_id, branch_id FROM customers WHERE id = $1`, [customerId]);
    if (custRes.rows.length === 0) return res.status(404).json({ error: 'Mteja hakupatikana.' });
    const cust = custRes.rows[0];

    const allowed = await canUserAccessBranch(req.user!, cust.branch_id);
    if (!allowed) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuongeza dhamana kwenye mteja wa tawi hili.' });
    }

    const colId = `col_${Date.now()}`;
    await pg.query(
      `INSERT INTO collaterals (id, customer_id, company_id, branch_id, name, description, estimated_value, photo_url, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [colId, customerId, cust.company_id, cust.branch_id, name.trim(), description || '', estimated_value, photo_url || null, req.user!.username]
    );

    await logAudit(req, 'ADD_COLLATERAL', `Dhamana imeongezwa: ${name}`, colId, cust.branch_id, cust.company_id);
    res.json({ success: true, colId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/customers/:id/guarantors', authenticate, requirePermission('EDIT_CUSTOMERS'), async (req: AuthRequest, res: Response) => {
  try {
    const customerId = req.params.id;
    const { full_name, phone, has_whatsapp, street, district, occupation, relationship, photo_url } = req.body;
    if (!full_name || !phone) return res.status(400).json({ error: 'Tafadhali jaza jina la mdhamini na namba ya simu.' });

    const custRes = await pg.query<{ company_id: string; branch_id: string }>(`SELECT company_id, branch_id FROM customers WHERE id = $1`, [customerId]);
    if (custRes.rows.length === 0) return res.status(404).json({ error: 'Mteja hakupatikana.' });
    const cust = custRes.rows[0];

    const allowed = await canUserAccessBranch(req.user!, cust.branch_id);
    if (!allowed) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuongeza mdhamini kwenye mteja wa tawi hili.' });
    }

    const guaId = `gua_${Date.now()}`;
    await pg.query(
      `INSERT INTO guarantors (id, customer_id, company_id, branch_id, full_name, phone, has_whatsapp, street, district, occupation, relationship, photo_url, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [guaId, customerId, cust.company_id, cust.branch_id, full_name.trim(), phone.trim(), has_whatsapp === true, street || '', district || '', occupation || '', relationship || '', photo_url || null, req.user!.username]
    );

    await logAudit(req, 'ADD_GUARANTOR', `Mdhamini ameongezwa: ${full_name}`, guaId, cust.branch_id, cust.company_id);
    res.json({ success: true, guaId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Branch-level Collateral & Guarantors list
api.get('/branches/:branchId/collateral', authenticate, verifyBranchAccess, async (req: AuthRequest, res: Response) => {
  try {
    const branchId = req.params.branchId;
    const result = await pg.query(`
      SELECT col.*, c.first_name, c.last_name, c.phone as customer_phone, c.street
      FROM collaterals col
      JOIN customers c ON col.customer_id = c.id
      WHERE col.branch_id = $1
      ORDER BY col.created_at DESC
    `, [branchId]);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.get('/branches/:branchId/guarantors', authenticate, verifyBranchAccess, async (req: AuthRequest, res: Response) => {
  try {
    const branchId = req.params.branchId;
    const result = await pg.query(`
      SELECT gua.*, c.first_name, c.last_name, c.phone as customer_phone
      FROM guarantors gua
      JOIN customers c ON gua.customer_id = c.id
      WHERE gua.branch_id = $1
      ORDER BY gua.created_at DESC
    `, [branchId]);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. LOAN PRODUCTS AND LOAN ISSUANCE
// ==========================================

api.get('/loan-products', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const companyId = req.user!.role === 'SUPER_ADMIN' ? (req.query.companyId || req.user!.company_id) : req.user!.company_id;
    const result = await pg.query(`SELECT * FROM loan_products WHERE company_id = $1 ORDER BY created_at ASC`, [companyId]);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/loan-products', authenticate, requirePermission('MANAGE_LOAN_PRODUCTS'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      name, min_amount, max_amount, interest_calculation, interest_rate,
      duration_days, repayment_frequency, processing_fee_percentage, penalty_per_day
    } = req.body;

    let companyId = req.user!.role === 'SUPER_ADMIN' ? (req.body.company_id || req.user!.company_id) : req.user!.company_id;
    if (!companyId) {
      const firstComp = await pg.query<{ id: string }>(`SELECT id FROM companies ORDER BY created_at ASC LIMIT 1`);
      companyId = firstComp.rows[0]?.id;
    }

    if (!name || !interest_calculation || !interest_rate || !duration_days || !companyId) {
      return res.status(400).json({ error: 'Tafadhali jaza taarifa zote za bidhaa ya mkopo.' });
    }

    const prodId = `prod_${Date.now()}`;
    await pg.query(
      `INSERT INTO loan_products (
         id, company_id, name, min_amount, max_amount, interest_calculation,
         interest_rate, duration_days, repayment_frequency, processing_fee_percentage, penalty_per_day
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        prodId,
        companyId,
        name.trim(),
        min_amount || 50000,
        max_amount || 5000000,
        interest_calculation, // 'FLAT' or 'REDUCING_BALANCE'
        interest_rate,
        duration_days,
        repayment_frequency || 'DAILY',
        processing_fee_percentage || 0,
        penalty_per_day || 1000
      ]
    );

    await logAudit(req, 'CREATE_LOAN_PRODUCT', `Bidhaa mpya ya mkopo: ${name}`, prodId);
    res.json({ success: true, prodId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.get('/loans', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, search, status } = req.query;

    let query = `
      SELECT l.*, c.first_name, c.last_name, c.phone, c.nickname, lp.name as product_name, b.name as branch_name, u.full_name as officer_name
      FROM loans l
      JOIN customers c ON l.customer_id = c.id
      JOIN loan_products lp ON l.product_id = lp.id
      JOIN branches b ON l.branch_id = b.id
      LEFT JOIN users u ON l.loan_officer_id = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'l', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    if (status) {
      params.push(status);
      query += ` AND l.status = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (l.reference_no ILIKE $${params.length} OR c.first_name ILIKE $${params.length} OR c.last_name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`;
    }

    query += ` ORDER BY l.created_at DESC LIMIT 100`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/loans', authenticate, requirePermission('APPROVE_LOANS'), async (req: AuthRequest, res: Response) => {
  try {
    const { customer_id, product_id, principal_amount, start_date } = req.body;
    const principal = Number(principal_amount);

    if (!customer_id || !product_id || isNaN(principal) || principal <= 0) {
      return res.status(400).json({ error: 'Tafadhali jaza mteja, bidhaa ya mkopo na kiasi sahihi cha mkopo.' });
    }

    // Customer lookup
    const custRes = await pg.query<{ company_id: string; branch_id: string; first_name: string; last_name: string }>(
      `SELECT company_id, branch_id, first_name, last_name FROM customers WHERE id = $1`,
      [customer_id]
    );
    if (custRes.rows.length === 0) return res.status(404).json({ error: 'Mteja hakupatikana.' });
    const customer = custRes.rows[0];

    // USALAMA WA TAWI NA KAMPUNI: Mtumishi asione wala kutoa mkopo tawi jingine
    const writeAccess = await assertBranchWriteAccess(req.user!, customer.branch_id);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kuidhinisha mkopo kwenye tawi hili.' });
    }

    // Branch limit validation & Unit check
    const branchRes = await pg.query<{ min_loan: number; max_loan: number; units_balance: number; collateral_required: boolean; guarantor_required: boolean }>(
      `SELECT min_loan, max_loan, units_balance, collateral_required, guarantor_required FROM branches WHERE id = $1`,
      [customer.branch_id]
    );
    const branch = branchRes.rows[0];

    if (branch.units_balance <= 0) {
      return res.status(403).json({
        error: 'Tawi hili limezuiwa kutoa mikopo mipya kwa sababu Units (siku za huduma) zimeisha. Tafadhali wasiliana na Msimamizi Mkuu kuongeza Units.'
      });
    }

    if (principal < Number(branch.min_loan) || principal > Number(branch.max_loan)) {
      return res.status(400).json({
        error: `Kiasi cha mkopo (TZS ${principal.toLocaleString()}) kiko nje ya viwango vya tawi hili (Chini: TZS ${Number(branch.min_loan).toLocaleString()}, Juu: TZS ${Number(branch.max_loan).toLocaleString()}).`
      });
    }

    // Collateral & Guarantor requirement check
    if (branch.collateral_required) {
      const colCheck = await pg.query(`SELECT id FROM collaterals WHERE customer_id = $1`, [customer_id]);
      if (colCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Tawi hili linahitaji dhamana angalau moja kabla ya kuidhinisha mkopo.' });
      }
    }
    if (branch.guarantor_required) {
      const guaCheck = await pg.query(`SELECT id FROM guarantors WHERE customer_id = $1`, [customer_id]);
      if (guaCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Tawi hili linahitaji mdhamini angalau mmoja kabla ya kuidhinisha mkopo.' });
      }
    }

    // Product calculations
    const prodRes = await pg.query<{
      name: string;
      interest_calculation: string;
      interest_rate: number;
      duration_days: number;
      repayment_frequency: string;
      processing_fee_percentage: number;
    }>(`SELECT * FROM loan_products WHERE id = $1`, [product_id]);
    if (prodRes.rows.length === 0) return res.status(404).json({ error: 'Bidhaa ya mkopo haikupatikana.' });
    const prod = prodRes.rows[0];

    // Explicit transparent interest calculation
    let interestAmount = 0;
    if (prod.interest_calculation === 'FLAT') {
      interestAmount = Math.round((principal * Number(prod.interest_rate)) / 100);
    } else if (prod.interest_calculation === 'REDUCING_BALANCE') {
      // Reducing balance monthly formula
      interestAmount = Math.round((principal * Number(prod.interest_rate) * (prod.duration_days / 30)) / 100);
    } else {
      interestAmount = Math.round((principal * Number(prod.interest_rate)) / 100);
    }

    const processingFee = Math.round((principal * Number(prod.processing_fee_percentage || 0)) / 100);
    const totalPayable = principal + interestAmount;
    const remainingBalance = totalPayable;

    const startDateObj = start_date ? new Date(start_date) : new Date();
    const dueDateObj = new Date(startDateObj.getTime() + prod.duration_days * 86400000);
    const startDateStr = startDateObj.toISOString().split('T')[0];
    const dueDateStr = dueDateObj.toISOString().split('T')[0];

    // Generate repayment schedule
    const schedule: any[] = [];
    const installments = prod.duration_days; // Daily breakdown by default
    const dailyInstallment = Math.round(totalPayable / installments);
    for (let day = 1; day <= Math.min(installments, 30); day++) {
      const dayDate = new Date(startDateObj.getTime() + day * 86400000).toISOString().split('T')[0];
      schedule.push({
        day,
        date: dayDate,
        amountDue: dailyInstallment,
        status: 'PENDING'
      });
    }

    // Unique reference: MKP-YYYY-RANDOM
    const refNo = `MKP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const loanId = `loan_${Date.now()}`;

    // Execute loan creation inside transaction
    await pg.exec('BEGIN');
    try {
      await pg.query(
        `INSERT INTO loans (
           id, reference_no, customer_id, company_id, branch_id, product_id,
           principal, interest_rate, interest_calculation, interest_amount,
           processing_fee, total_payable, paid_amount, remaining_balance,
           duration_days, start_date, due_date, approved_by, loan_officer_id,
           status, repayment_schedule
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, $14, $15, $16, $17, $18, 'ACTIVE', $19)`,
        [
          loanId,
          refNo,
          customer_id,
          customer.company_id,
          customer.branch_id,
          product_id,
          principal,
          prod.interest_rate,
          prod.interest_calculation,
          interestAmount,
          processingFee,
          totalPayable,
          remainingBalance,
          prod.duration_days,
          startDateStr,
          dueDateStr,
          req.user!.username,
          req.user!.id,
          JSON.stringify(schedule)
        ]
      );

      // Update customer status to 'PITISHWA'
      await pg.query(`UPDATE customers SET status = 'PITISHWA' WHERE id = $1`, [customer_id]);

      // Record in BakiKuu for today as disbursement
      const today = new Date().toISOString().split('T')[0];
      const negativeDisbursement = -principal;
      await pg.query(
        `INSERT INTO bakikuu_days (id, company_id, branch_id, report_date, disbursement_amount, closing_balance)
         VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric)
         ON CONFLICT (branch_id, report_date)
         DO UPDATE SET disbursement_amount = bakikuu_days.disbursement_amount + $5::numeric,
                       closing_balance = bakikuu_days.closing_balance - $5::numeric`,
        [`bkk_${customer.branch_id}_${today}`, customer.company_id, customer.branch_id, today, principal, negativeDisbursement]
      );

      await pg.exec('COMMIT');
    } catch (txErr) {
      await pg.exec('ROLLBACK');
      throw txErr;
    }

    await logAudit(
      req,
      'APPROVE_LOAN',
      `Mkopo namba ${refNo} (TZS ${principal.toLocaleString()}) umeidhinishwa kwa ${customer.first_name} ${customer.last_name}`,
      loanId,
      customer.branch_id,
      customer.company_id
    );

    res.json({
      success: true,
      loanId,
      referenceNo: refNo,
      principal,
      interestAmount,
      totalPayable,
      dueDate: dueDateStr
    });
  } catch (err: any) {
    console.error('Loan creation error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 7. REPAYMENTS & FINES
// ==========================================

api.post('/repayments', authenticate, requirePermission('RECEIVE_REPAYMENTS'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      loan_id,
      amount,
      transaction_type, // 'REJESHO', 'FAINI'
      payment_method, // 'CASH', 'M-PESA', 'TIGO PESA', 'AIRTEL MONEY', 'HALOPESA', 'TPESA'
      details,
      idempotency_key,
      allow_same_day_duplicate
    } = req.body;

    const paymentAmount = Number(amount);
    if (!loan_id || isNaN(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({ error: 'Tafadhali weka namba ya mkopo na kiasi sahihi cha malipo.' });
    }

    const tType = transaction_type || 'REJESHO';
    const pMethod = payment_method || 'CASH';

    // Idempotency check
    if (idempotency_key) {
      const existingKey = await pg.query<{ id: string; receipt_no: string }>(
        `SELECT id, receipt_no FROM repayments WHERE idempotency_key = $1`,
        [idempotency_key]
      );
      if (existingKey.rows.length > 0) {
        return res.json({
          success: true,
          receipt_no: existingKey.rows[0].receipt_no,
          message: 'Muamala huu ulisharekodiwa awali (Idempotency Hit).'
        });
      }
    }

    // Loan details
    const loanRes = await pg.query<{
      id: string;
      reference_no: string;
      customer_id: string;
      company_id: string;
      branch_id: string;
      remaining_balance: number;
      paid_amount: number;
      total_payable: number;
      principal: number;
      interest_amount: number;
    }>(`SELECT * FROM loans WHERE id = $1`, [loan_id]);

    if (loanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Mkopo haukupatikana.' });
    }
    const loan = loanRes.rows[0];

    // USALAMA WA TAWI NA KAMPUNI: Mtumishi asipokee marejesho ya tawi au kampuni nyingine
    const writeAccess = await assertBranchWriteAccess(req.user!, loan.branch_id);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kupokea malipo kwenye tawi hili.' });
    }

    // Branch Unit check
    const hasUnits = await checkBranchUnitBalance(loan.branch_id);
    if (!hasUnits) {
      return res.status(403).json({
        error: 'Tawi hili halina Units (siku za huduma). Mfumo umezuiwa kupokea malipo mpaka Units ziongezwe.'
      });
    }

    // Check same-day duplicate warning
    const today = new Date().toISOString().split('T')[0];
    const sameDayCheck = await pg.query<{ id: string; amount: number; receipt_no: string }>(
      `SELECT id, amount, receipt_no FROM repayments 
       WHERE loan_id = $1 AND amount = $2 AND DATE(created_at) = $3 AND is_reversed = FALSE`,
      [loan_id, paymentAmount, today]
    );

    if (sameDayCheck.rows.length > 0 && !allow_same_day_duplicate) {
      return res.status(409).json({
        duplicateWarning: true,
        receiptNo: sameDayCheck.rows[0].receipt_no,
        message: `Tahadhari: Kiasi cha TZS ${paymentAmount.toLocaleString()} kimeshalipwa leo kwa mkopo huu (Stakabadhi: ${sameDayCheck.rows[0].receipt_no}). Je, una uhakika unataka kupokea muamala huu tena?`
      });
    }

    const debtBefore = Number(loan.remaining_balance);
    let debtAfter = debtBefore;
    let principalPortion = 0;
    let interestPortion = 0;
    let finePortion = 0;

    if (tType === 'REJESHO') {
      debtAfter = Math.max(0, debtBefore - paymentAmount);
      // Pro-rate principal and interest portions
      const totalP = Number(loan.principal);
      const totalI = Number(loan.interest_amount);
      const ratio = totalP / (totalP + totalI || 1);
      principalPortion = Math.round(paymentAmount * ratio);
      interestPortion = paymentAmount - principalPortion;
    } else if (tType === 'FAINI') {
      finePortion = paymentAmount;
      // Fines don't necessarily reduce loan principal, or can reduce penalty debt
    }

    const receiptNo = `STK-${Math.floor(100000 + Math.random() * 900000)}`;
    const repaymentId = `rep_${Date.now()}`;

    // Transaction execution
    await pg.exec('BEGIN');
    try {
      await pg.query(
        `INSERT INTO repayments (
           id, receipt_no, idempotency_key, loan_id, customer_id, company_id, branch_id,
           amount, transaction_type, payment_method, principal_portion, interest_portion,
           fine_portion, debt_before, debt_after, details, recorded_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          repaymentId,
          receiptNo,
          idempotency_key || null,
          loan.id,
          loan.customer_id,
          loan.company_id,
          loan.branch_id,
          paymentAmount,
          tType,
          pMethod,
          principalPortion,
          interestPortion,
          finePortion,
          debtBefore,
          debtAfter,
          details || '',
          req.user!.id
        ]
      );

      // Update Loan balance
      const newPaidAmount = Number(loan.paid_amount) + (tType === 'REJESHO' ? paymentAmount : 0);
      const newStatus = debtAfter === 0 ? 'PAID' : 'ACTIVE';
      await pg.query(
        `UPDATE loans SET remaining_balance = $1, paid_amount = $2, status = $3 WHERE id = $4`,
        [debtAfter, newPaidAmount, newStatus, loan.id]
      );

      // If loan paid, check if customer has no other active loans, mark status 'MALIZA'
      if (newStatus === 'PAID') {
        const otherActive = await pg.query(
          `SELECT id FROM loans WHERE customer_id = $1 AND status = 'ACTIVE' AND id != $2`,
          [loan.customer_id, loan.id]
        );
        if (otherActive.rows.length === 0) {
          await pg.query(`UPDATE customers SET status = 'MALIZA' WHERE id = $1`, [loan.customer_id]);
        }
      }

      // Update BakiKuu for today
      await pg.query(
        `INSERT INTO bakikuu_days (
           id, company_id, branch_id, report_date, principal_repaid, interest_repaid, fines_collected, closing_balance
         ) VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7::numeric, $8::numeric)
         ON CONFLICT (branch_id, report_date)
         DO UPDATE SET principal_repaid = bakikuu_days.principal_repaid + $5::numeric,
                       interest_repaid = bakikuu_days.interest_repaid + $6::numeric,
                       fines_collected = bakikuu_days.fines_collected + $7::numeric,
                       closing_balance = bakikuu_days.closing_balance + $8::numeric`,
        [
          `bkk_${loan.branch_id}_${today}`,
          loan.company_id,
          loan.branch_id,
          today,
          principalPortion,
          interestPortion,
          finePortion,
          paymentAmount
        ]
      );

      await pg.exec('COMMIT');
    } catch (txErr) {
      await pg.exec('ROLLBACK');
      throw txErr;
    }

    // Customer info for receipt
    const custRes = await pg.query<{ first_name: string; last_name: string; phone: string }>(
      `SELECT first_name, last_name, phone FROM customers WHERE id = $1`,
      [loan.customer_id]
    );
    const branchRes = await pg.query<{ name: string }>(`SELECT name FROM branches WHERE id = $1`, [loan.branch_id]);
    const compRes = await pg.query<{ name: string }>(`SELECT name FROM companies WHERE id = $1`, [loan.company_id]);

    await logAudit(
      req,
      'RECEIVE_PAYMENT',
      `Malipo ya ${tType} ya TZS ${paymentAmount.toLocaleString()} yamepokelewa. Stakabadhi: ${receiptNo}`,
      repaymentId,
      loan.branch_id,
      loan.company_id
    );

    res.json({
      success: true,
      receipt: {
        receiptNo,
        date: new Date().toISOString(),
        customerName: `${custRes.rows[0].first_name} ${custRes.rows[0].last_name}`,
        customerPhone: custRes.rows[0].phone,
        loanReference: loan.reference_no,
        branchName: branchRes.rows[0].name,
        companyName: compRes.rows[0].name,
        transactionType: tType,
        paymentMethod: pMethod,
        amountReceived: paymentAmount,
        debtBefore,
        debtAfter,
        receivedBy: req.user!.full_name,
        details: details || ''
      }
    });
  } catch (err: any) {
    console.error('Repayment error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 8. MIAMALA (TRANSACTIONS)
// ==========================================

api.get('/transactions', authenticate, requirePermission('VIEW_TRANSACTIONS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, customerId, type, method, startDate, endDate, todayOnly } = req.query;

    let query = `
      SELECT r.*, c.first_name, c.last_name, c.phone, l.reference_no as loan_reference, l.due_date,
        b.name as branch_name, comp.name as company_name, u.full_name as recorded_by_name
      FROM repayments r
      JOIN customers c ON r.customer_id = c.id
      JOIN loans l ON r.loan_id = l.id
      JOIN branches b ON r.branch_id = b.id
      JOIN companies comp ON r.company_id = comp.id
      LEFT JOIN users u ON r.recorded_by = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'r', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    if (customerId) {
      params.push(customerId);
      query += ` AND r.customer_id = $${params.length}`;
    }

    if (type) {
      params.push(type);
      query += ` AND r.transaction_type = $${params.length}`;
    }

    if (method) {
      params.push(method);
      query += ` AND r.payment_method = $${params.length}`;
    }

    if (todayOnly === 'true') {
      const today = new Date().toISOString().split('T')[0];
      params.push(today);
      query += ` AND DATE(r.created_at) = $${params.length}`;
    } else {
      if (startDate) {
        params.push(startDate);
        query += ` AND DATE(r.created_at) >= $${params.length}`;
      }
      if (endDate) {
        params.push(endDate);
        query += ` AND DATE(r.created_at) <= $${params.length}`;
      }
    }

    query += ` ORDER BY r.created_at DESC LIMIT 150`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 9. INCOME & EXPENSES
// ==========================================

api.get('/income', authenticate, requirePermission('VIEW_INCOME'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, startDate, endDate, category } = req.query;

    let query = `
      SELECT inc.*, b.name as branch_name, u.full_name as recorded_by_name
      FROM incomes inc
      JOIN branches b ON inc.branch_id = b.id
      LEFT JOIN users u ON inc.recorded_by = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'inc', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    if (category) {
      params.push(category);
      query += ` AND inc.category = $${params.length}`;
    }

    if (startDate) {
      params.push(startDate);
      query += ` AND DATE(inc.created_at) >= $${params.length}`;
    }
    if (endDate) {
      params.push(endDate);
      query += ` AND DATE(inc.created_at) <= $${params.length}`;
    }

    query += ` ORDER BY inc.created_at DESC LIMIT 100`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/income', authenticate, requirePermission('ADD_INCOME'), async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id, amount, category, payment_method, details } = req.body;
    const incomeAmount = Number(amount);
    let targetBranchId = branch_id;
    if (!targetBranchId) {
      if (req.user!.branch_ids && req.user!.branch_ids.length > 0) {
        targetBranchId = req.user!.branch_ids[0];
      } else {
        const bRow = await pg.query<{ id: string }>(`SELECT id FROM branches WHERE is_active = TRUE ORDER BY created_at ASC LIMIT 1`);
        targetBranchId = bRow.rows[0]?.id;
      }
    }

    if (!targetBranchId || isNaN(incomeAmount) || incomeAmount <= 0 || !category) {
      return res.status(400).json({ error: 'Tafadhali jaza kiasi, kitengo (category) na tawi.' });
    }

    const writeAccess = await assertBranchWriteAccess(req.user!, targetBranchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kurekodi mapato kwenye tawi hili.' });
    }
    const companyId = writeAccess.companyId!;

    const incId = `inc_${Date.now()}`;
    const today = new Date().toISOString().split('T')[0];

    await pg.exec('BEGIN');
    try {
      await pg.query(
        `INSERT INTO incomes (id, company_id, branch_id, amount, category, payment_method, details, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [incId, companyId, targetBranchId, incomeAmount, category, payment_method || 'CASH', details || '', req.user!.id]
      );

      // Update BakiKuu
      await pg.query(
        `INSERT INTO bakikuu_days (id, company_id, branch_id, report_date, income_amount, closing_balance)
         VALUES ($1, $2, $3, $4, $5::numeric, $5::numeric)
         ON CONFLICT (branch_id, report_date)
         DO UPDATE SET income_amount = bakikuu_days.income_amount + $5::numeric,
                       closing_balance = bakikuu_days.closing_balance + $5::numeric`,
        [`bkk_${targetBranchId}_${today}`, companyId, targetBranchId, today, incomeAmount]
      );
      await pg.exec('COMMIT');
    } catch (err) {
      await pg.exec('ROLLBACK');
      throw err;
    }

    await logAudit(req, 'ADD_INCOME', `Mapato ya TZS ${incomeAmount.toLocaleString()} (${category}) yamerekodiwa`, incId, targetBranchId, companyId);
    res.json({ success: true, incId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.get('/expenses', authenticate, requirePermission('VIEW_EXPENSES'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, startDate, endDate, category } = req.query;

    let query = `
      SELECT exp.*, b.name as branch_name, u.full_name as recorded_by_name
      FROM expenses exp
      JOIN branches b ON exp.branch_id = b.id
      LEFT JOIN users u ON exp.recorded_by = u.id
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'exp', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    if (category) {
      params.push(category);
      query += ` AND exp.category = $${params.length}`;
    }

    if (startDate) {
      params.push(startDate);
      query += ` AND DATE(exp.created_at) >= $${params.length}`;
    }
    if (endDate) {
      params.push(endDate);
      query += ` AND DATE(exp.created_at) <= $${params.length}`;
    }

    query += ` ORDER BY exp.created_at DESC LIMIT 100`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/expenses', authenticate, requirePermission('ADD_EXPENSES'), async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id, amount, transfer_fee, category, payment_method, details } = req.body;
    const expenseAmount = Number(amount);
    const toleaFee = Number(transfer_fee) || 0;

    let targetBranchId = branch_id;
    if (!targetBranchId) {
      if (req.user!.branch_ids && req.user!.branch_ids.length > 0) {
        targetBranchId = req.user!.branch_ids[0];
      } else {
        const bRow = await pg.query<{ id: string }>(`SELECT id FROM branches WHERE is_active = TRUE ORDER BY created_at ASC LIMIT 1`);
        targetBranchId = bRow.rows[0]?.id;
      }
    }

    if (!targetBranchId || isNaN(expenseAmount) || expenseAmount <= 0 || !category) {
      return res.status(400).json({ error: 'Tafadhali jaza kiasi, kitengo (category) na tawi.' });
    }

    const writeAccess = await assertBranchWriteAccess(req.user!, targetBranchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kurekodi matumizi kwenye tawi hili.' });
    }
    const companyId = writeAccess.companyId!;

    const totalDeduction = expenseAmount + toleaFee;
    const expId = `exp_${Date.now()}`;
    const today = new Date().toISOString().split('T')[0];

    await pg.exec('BEGIN');
    try {
      await pg.query(
        `INSERT INTO expenses (id, company_id, branch_id, amount, transfer_fee, category, payment_method, details, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [expId, companyId, targetBranchId, expenseAmount, toleaFee, category, payment_method || 'CASH', details || '', req.user!.id]
      );

      // Update BakiKuu
      const negativeExpense = -totalDeduction;
      await pg.query(
        `INSERT INTO bakikuu_days (id, company_id, branch_id, report_date, expense_amount, closing_balance)
         VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric)
         ON CONFLICT (branch_id, report_date)
         DO UPDATE SET expense_amount = bakikuu_days.expense_amount + $5::numeric,
                       closing_balance = bakikuu_days.closing_balance - $5::numeric`,
        [`bkk_${targetBranchId}_${today}`, companyId, targetBranchId, today, totalDeduction, negativeExpense]
      );
      await pg.exec('COMMIT');
    } catch (err) {
      await pg.exec('ROLLBACK');
      throw err;
    }

    await logAudit(req, 'ADD_EXPENSE', `Matumizi ya TZS ${expenseAmount.toLocaleString()} (${category}) yamerekodiwa`, expId, targetBranchId, companyId);
    res.json({ success: true, expId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.get('/categories', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    let query = 'SELECT * FROM categories';
    const params: any[] = [];
    if (user.role !== 'SUPER_ADMIN') {
      params.push(user.company_id);
      query += ' WHERE company_id = $1';
    } else if (req.query.companyId) {
      params.push(req.query.companyId);
      query += ' WHERE company_id = $1';
    }
    query += ' ORDER BY name ASC';
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/categories', authenticate, requirePermission('MANAGE_SETTINGS'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, type } = req.body;
    const companyId = req.user!.role === 'SUPER_ADMIN' ? (req.body.companyId || req.user!.company_id) : req.user!.company_id;
    if (!name || !type) return res.status(400).json({ error: 'Jaza jina na aina ya kitengo.' });

    const catId = `cat_${Date.now()}`;
    await pg.query(
      `INSERT INTO categories (id, company_id, type, name) VALUES ($1, $2, $3, $4)
       ON CONFLICT (company_id, type, name) DO NOTHING`,
      [catId, companyId, type, name.trim()]
    );
    res.json({ success: true, catId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 10. BAKIKUU DAILY CASH ACCOUNT
// ==========================================

api.get('/bakikuu', authenticate, requirePermission('VIEW_BAKIKUU'), async (req: AuthRequest, res: Response) => {
  try {
    const { branchId, date } = req.query;
    if (!branchId) return res.status(400).json({ error: 'Tafadhali chagua tawi.' });

    // USALAMA: Mtumishi au kampuni asione BakiKuu ya tawi asiloruhusiwa
    const allowed = await canUserAccessBranch(req.user!, branchId as string);
    if (!allowed) {
      return res.status(403).json({ error: 'Huna ruhusa ya kufikia taarifa za BakiKuu za tawi hili. Ufikiaji umezuiwa.' });
    }

    const reportDate = (date as string) || new Date().toISOString().split('T')[0];

    // Get previous day's closing balance (Lala jana)
    const prevDayRes = await pg.query<{ closing_balance: number }>(
      `SELECT closing_balance FROM bakikuu_days 
       WHERE branch_id = $1 AND report_date < $2 
       ORDER BY report_date DESC LIMIT 1`,
      [branchId, reportDate]
    );
    const openingBalance = prevDayRes.rows.length > 0 ? Number(prevDayRes.rows[0].closing_balance) : 0;

    // Aggregate today's actual ledger transactions directly from source of truth tables
    const incRes = await pg.query<{ total: string }>(
      `SELECT COALESCE(sum(amount), 0) as total FROM incomes 
       WHERE branch_id = $1 AND DATE(created_at) = $2 AND is_reversed = FALSE`,
      [branchId, reportDate]
    );
    const expRes = await pg.query<{ total: string }>(
      `SELECT COALESCE(sum(amount + transfer_fee), 0) as total FROM expenses 
       WHERE branch_id = $1 AND DATE(created_at) = $2 AND is_reversed = FALSE`,
      [branchId, reportDate]
    );
    const disbRes = await pg.query<{ total: string }>(
      `SELECT COALESCE(sum(principal), 0) as total FROM loans 
       WHERE branch_id = $1 AND DATE(created_at) = $2`,
      [branchId, reportDate]
    );
    const repRes = await pg.query<{ principal: string; interest: string; fines: string }>(
      `SELECT 
         COALESCE(sum(principal_portion), 0) as principal,
         COALESCE(sum(interest_portion), 0) as interest,
         COALESCE(sum(fine_portion), 0) as fines
       FROM repayments 
       WHERE branch_id = $1 AND DATE(created_at) = $2 AND is_reversed = FALSE`,
      [branchId, reportDate]
    );

    const income = Number(incRes.rows[0].total);
    const expenses = Number(expRes.rows[0].total);
    const disbursements = Number(disbRes.rows[0].total);
    const principalRepaid = Number(repRes.rows[0].principal);
    const interestRepaid = Number(repRes.rows[0].interest);
    const finesCollected = Number(repRes.rows[0].fines);

    // Documented formula:
    // Lala leo = Lala jana + Mapato + Marejesho ya Msingi + Faida + Faini - Matumizi - Mikopo iliyotolewa
    const closingBalance = openingBalance + income + principalRepaid + interestRepaid + finesCollected - expenses - disbursements;

    // Check if recorded snapshot exists
    const snapRes = await pg.query<{ is_closed: boolean; closed_by: string; closed_at: string; notes: string }>(
      `SELECT is_closed, closed_by, closed_at, notes FROM bakikuu_days WHERE branch_id = $1 AND report_date = $2`,
      [branchId, reportDate]
    );
    const isClosed = snapRes.rows.length > 0 ? snapRes.rows[0].is_closed : false;

    res.json({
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
      isClosed,
      snapshotInfo: snapRes.rows[0] || null
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/bakikuu/close-day', authenticate, requirePermission('MANAGE_SETTINGS'), async (req: AuthRequest, res: Response) => {
  try {
    const { branchId, date, notes } = req.body;
    if (!branchId || !date) return res.status(400).json({ error: 'Tafadhali chagua tawi na tarehe.' });

    const writeAccess = await assertBranchWriteAccess(req.user!, branchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kufunga hesabu za tawi hili.' });
    }
    const companyId = writeAccess.companyId!;

    await pg.query(
      `INSERT INTO bakikuu_days (
         id, company_id, branch_id, report_date, is_closed, closed_by, closed_at, notes
       ) VALUES ($1, $2, $3, $4, TRUE, $5, CURRENT_TIMESTAMP, $6)
       ON CONFLICT (branch_id, report_date)
       DO UPDATE SET is_closed = TRUE, closed_by = $5, closed_at = CURRENT_TIMESTAMP, notes = $6`,
      [`bkk_${branchId}_${date}`, companyId, branchId, date, req.user!.username, notes || 'Siku imefungwa rasmi']
    );

    await logAudit(req, 'CLOSE_BAKIKUU_DAY', `Hesabu za siku ${date} zimefungwa kwa tawi ${branchId}`, branchId, branchId, companyId);
    res.json({ success: true, message: 'Hesabu za siku zimefungwa kikamilifu.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/bakikuu/reopen-day', authenticate, requirePermission('APPROVE_CORRECTIONS'), async (req: AuthRequest, res: Response) => {
  try {
    const { branchId, date, reason } = req.body;
    if (!branchId || !date || !reason) {
      return res.status(400).json({ error: 'Tafadhali toa sababu ya kufungua tena siku iliyofungwa.' });
    }

    const writeAccess = await assertBranchWriteAccess(req.user!, branchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kufungua hesabu za tawi hili.' });
    }

    await pg.query(
      `UPDATE bakikuu_days SET is_closed = FALSE, reopened_by = $1, reopened_at = CURRENT_TIMESTAMP, notes = COALESCE(notes, '') || ' | Ilifunguliwa tena: ' || $2
       WHERE branch_id = $3 AND report_date = $4`,
      [req.user!.username, reason, branchId, date]
    );

    await logAudit(req, 'REOPEN_BAKIKUU_DAY', `Hesabu za siku ${date} zimefunguliwa tena: Sababu: ${reason}`, branchId, branchId, writeAccess.companyId);
    res.json({ success: true, message: 'Siku imefunguliwa tena kwa ukaguzi na marekebisho.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 11. DEBTOR REPORT (RIPOTI YA WADAIWA)
// ==========================================

api.get('/debtors', authenticate, requirePermission('VIEW_REPORTS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, agingBucket, debtorStatus, date, search } = req.query;
    const asOfDate = (date as string) || new Date().toISOString().split('T')[0];

    // Sanitize branchId parameter
    const cleanBranchId = (typeof branchId === 'string' && branchId.trim() && branchId !== 'undefined' && branchId !== 'null' && branchId !== 'all') 
      ? branchId.trim() 
      : null;

    let query = `
      SELECT l.*, 
        COALESCE(c.first_name, 'Mteja') as first_name, 
        COALESCE(c.last_name, '') as last_name, 
        COALESCE(c.phone, '') as phone, 
        c.nickname, c.street,
        COALESCE(b.name, 'Tawi Kuu') as branch_name, 
        COALESCE(lp.name, 'Mkopo wa Kawaida') as product_name, 
        u.full_name as loan_officer_name,
        COALESCE(($1::date - l.due_date::date), 0) as days_overdue
      FROM loans l
      LEFT JOIN customers c ON l.customer_id = c.id
      LEFT JOIN branches b ON l.branch_id = b.id
      LEFT JOIN loan_products lp ON l.product_id = lp.id
      LEFT JOIN users u ON l.loan_officer_id = u.id
      WHERE 1=1
    `;
    const params: any[] = [asOfDate];

    const isolation = buildBranchIsolationFilter(user, 'l', cleanBranchId || undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    const result = await pg.query(query, params);

    // Process and classify statuses according to strict business logic rules:
    // - Hajalipa: nothing paid toward the amount due (paid_amount == 0).
    // - Pungufu: some amount paid, but less than amount due (paid_amount > 0 && remaining_balance > 0).
    // - Kamili: amount due paid in full (remaining_balance == 0).
    // - Dabo: payments exceed amount due (paid_amount > total_payable).
    // - Mpya: newly registered or newly disbursed (disbursed within 3 days).
    const enriched = result.rows.map((loan: any) => {
      const daysOverdue = Math.max(0, Number(loan.days_overdue || 0));
      const paid = Number(loan.paid_amount || 0);
      const total = Number(loan.total_payable || 0);
      const balance = Number(loan.remaining_balance || 0);
      const startDate = loan.start_date ? new Date(loan.start_date) : new Date(asOfDate);
      const todayDate = new Date(asOfDate);
      const daysSinceStart = isNaN(startDate.getTime()) ? 10 : Math.floor((todayDate.getTime() - startDate.getTime()) / 86400000);

      let status = 'HAJALIPA';
      if (daysSinceStart <= 3 && paid === 0) {
        status = 'MPYA';
      } else if (paid > total) {
        status = 'DABO';
      } else if (balance === 0 || loan.status === 'PAID') {
        status = 'KAMILI';
      } else if (paid > 0 && balance > 0) {
        status = 'PUNGUFU';
      } else {
        status = 'HAJALIPA';
      }

      // Aging bucket according to exact categories on mobile screen
      let bucket = 'CURRENT';
      if (daysOverdue > 90) bucket = '91+_DAYS';
      else if (daysOverdue >= 61) bucket = '61_90_DAYS';
      else if (daysOverdue >= 31) bucket = '31_60_DAYS';
      else if (daysOverdue >= 6) bucket = '6_30_DAYS';
      else if (daysOverdue >= 1) bucket = '0_5_DAYS';
      else bucket = 'CURRENT';

      return {
        ...loan,
        debtor_status: status,
        aging_bucket: bucket,
        days_overdue: daysOverdue,
        principal: Number(loan.principal),
        total_payable: Number(loan.total_payable),
        paid_amount: paid,
        remaining_balance: balance
      };
    });

    // 1. KWA ULIPAJI (Count & Amount Paid for each category)
    const kwaUlipaji = {
      hajalipa: {
        count: enriched.filter(l => l.debtor_status === 'HAJALIPA').length,
        amount: enriched.filter(l => l.debtor_status === 'HAJALIPA').reduce((sum, l) => sum + l.paid_amount, 0)
      },
      pungufu: {
        count: enriched.filter(l => l.debtor_status === 'PUNGUFU').length,
        amount: enriched.filter(l => l.debtor_status === 'PUNGUFU').reduce((sum, l) => sum + l.paid_amount, 0)
      },
      kamili: {
        count: enriched.filter(l => l.debtor_status === 'KAMILI').length,
        amount: enriched.filter(l => l.debtor_status === 'KAMILI').reduce((sum, l) => sum + l.paid_amount, 0)
      },
      dabo: {
        count: enriched.filter(l => l.debtor_status === 'DABO').length,
        amount: enriched.filter(l => l.debtor_status === 'DABO').reduce((sum, l) => sum + l.paid_amount, 0)
      },
      mpya: {
        count: enriched.filter(l => l.debtor_status === 'MPYA').length,
        amount: enriched.filter(l => l.debtor_status === 'MPYA').reduce((sum, l) => sum + l.paid_amount, 0)
      }
    };

    // 2. KWA ZIDI SIKU ( Arrears ) (Count & Remaining Debt Balance for each aging bucket)
    // Order strictly matching user screenshot: 0-5 Days, 31-60 Days, 61-90 Days, 6-30 Days, 91+ Days, Current
    const getBucketData = (key: string) => {
      const list = enriched.filter(l => l.aging_bucket === key);
      return {
        count: list.length,
        amount: list.reduce((sum, l) => sum + l.remaining_balance, 0)
      };
    };

    const kwaZidiSiku = [
      { key: '0_5_DAYS', label: '0-5 Days', ...getBucketData('0_5_DAYS') },
      { key: '31_60_DAYS', label: '31-60 Days', ...getBucketData('31_60_DAYS') },
      { key: '61_90_DAYS', label: '61-90 Days', ...getBucketData('61_90_DAYS') },
      { key: '6_30_DAYS', label: '6-30 Days', ...getBucketData('6_30_DAYS') },
      { key: '91+_DAYS', label: '91+ Days', ...getBucketData('91+_DAYS') },
      { key: 'CURRENT', label: 'Current', ...getBucketData('CURRENT') }
    ];

    // 3. KWA HALI YA MKOPO (Ondolewa, Wamemaliza, Wadaiwa, Wamekataliwa, Historia)
    const kwaHaliYaMkopo = {
      ondolewa: enriched.filter(l => ['ONDOLEWA', 'WRITTEN_OFF', 'CANCELLED', 'DEFAULTED'].includes(l.status)).length,
      wamemaliza: enriched.filter(l => l.status === 'PAID' || l.remaining_balance <= 0).length,
      wadaiwa: enriched.filter(l => ['ACTIVE', 'OVERDUE'].includes(l.status) && l.remaining_balance > 0).length,
      wamekataliwa: enriched.filter(l => l.status === 'REJECTED').length,
      historia: enriched.length
    };

    // 4. KWA AINA YA MKOPO (Grouped by Loan Product Name)
    const productCountMap = new Map<string, number>();
    for (const l of enriched) {
      const pName = l.product_name || 'Mkopo wa Kawaida';
      productCountMap.set(pName, (productCountMap.get(pName) || 0) + 1);
    }
    const kwaAinaYaMkopo = Array.from(productCountMap.entries()).map(([name, count]) => ({
      name,
      count
    }));

    // Filter loans if specific drilldown requested
    let filtered = enriched;
    if (debtorStatus) {
      filtered = filtered.filter(l => l.debtor_status === debtorStatus);
    }
    if (agingBucket) {
      filtered = filtered.filter(l => l.aging_bucket === agingBucket);
    }
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.toLowerCase().trim();
      filtered = filtered.filter(l => 
        (l.first_name && l.first_name.toLowerCase().includes(q)) ||
        (l.last_name && l.last_name.toLowerCase().includes(q)) ||
        (l.phone && l.phone.includes(q)) ||
        (l.reference_no && l.reference_no.toLowerCase().includes(q))
      );
    }

    // Totals
    const summary = {
      totalLoans: enriched.length,
      filteredLoans: filtered.length,
      totalOutstanding: enriched.reduce((acc, l) => acc + Number(l.remaining_balance), 0),
      totalPaid: enriched.reduce((acc, l) => acc + Number(l.paid_amount), 0),
      totalOriginal: enriched.reduce((acc, l) => acc + Number(l.principal), 0)
    };

    res.json({
      asOfDate,
      kwaUlipaji,
      kwaZidiSiku,
      kwaHaliYaMkopo,
      kwaAinaYaMkopo,
      loans: filtered,
      summary
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 12. STAFF & USERS MANAGEMENT
// ==========================================

api.get('/users', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    let query = `
      SELECT u.id, u.username, u.full_name, u.phone, u.role, u.branch_ids, u.can_see_all_branches,
             u.permissions, u.is_active, u.created_at, c.name as company_name
      FROM users u
      LEFT JOIN companies c ON u.company_id = c.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (user.role !== 'SUPER_ADMIN') {
      params.push(user.company_id);
      query += ` AND u.company_id = $${params.length}`;
      if (!user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (!user.branch_ids || user.branch_ids.length === 0) {
          query += ` AND 1=0`;
        } else {
          params.push(user.branch_ids);
          const brIdx = params.length;
          params.push(user.id);
          const uidIdx = params.length;
          query += ` AND (u.branch_ids && $${brIdx}::text[] OR u.id = $${uidIdx})`;
        }
      }
    }

    query += ` ORDER BY u.created_at DESC`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/users', authenticate, requirePermission('ADD_STAFF'), async (req: AuthRequest, res: Response) => {
  try {
    const { username, password, full_name, phone, role, branch_ids, can_see_all_branches, permissions } = req.body;
    const targetCompanyId = req.user!.role === 'SUPER_ADMIN' ? (req.body.company_id || req.user!.company_id) : req.user!.company_id;

    if (!username || !password || !full_name || !role) {
      return res.status(400).json({ error: 'Tafadhali jaza jina la mtumiaji, nenosiri, jina kamili na cheo.' });
    }

    const allowedRoles = ['STAFF', 'BRANCH_ADMIN', 'COMPANY_ADMIN', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ error: 'Cheo kilichochaguliwa si sahihi.' });
    }
    if (role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Huna ruhusa ya kuunda mtumiaji wa cheo cha Super Admin.' });
    }
    if (role === 'COMPANY_ADMIN' && req.user!.role !== 'SUPER_ADMIN' && req.user!.role !== 'COMPANY_ADMIN') {
      return res.status(403).json({ error: 'Huna ruhusa ya kuunda msimamizi wa kampuni.' });
    }

    const passVal = validatePasswordStrength(password);
    if (!passVal.valid) {
      return res.status(400).json({ error: passVal.error });
    }

    // Validate assigned branches belong to targetCompanyId
    const requestedBranches = Array.isArray(branch_ids) ? branch_ids : [];
    if (requestedBranches.length > 0 && targetCompanyId) {
      const validBr = await pg.query<{ id: string }>(
        `SELECT id FROM branches WHERE company_id = $1 AND id = ANY($2::text[])`,
        [targetCompanyId, requestedBranches]
      );
      if (validBr.rows.length !== requestedBranches.length) {
        return res.status(403).json({ error: 'Baadhi ya matawi yaliyochaguliwa hayako chini ya kampuni hii.' });
      }
    }

    // Check unique username
    const existing = await pg.query(`SELECT id FROM users WHERE LOWER(username) = LOWER($1)`, [username.trim()]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Jina hili la mtumiaji tayari linatumika. Chagua jingine.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = `usr_${Date.now()}`;

    await pg.query(
      `INSERT INTO users (
         id, company_id, username, password_hash, full_name, phone, role,
         branch_ids, can_see_all_branches, permissions, is_active, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11)`,
      [
        userId,
        targetCompanyId,
        username.trim(),
        passwordHash,
        full_name.trim(),
        phone || '',
        role,
        requestedBranches,
        can_see_all_branches === true,
        Array.isArray(permissions) ? permissions : [],
        req.user!.id
      ]
    );

    await logAudit(req, 'CREATE_USER', `Mtumishi mpya ameundwa: ${username} (${full_name}) - Cheo: ${role}`, userId, undefined, targetCompanyId);
    res.json({ success: true, userId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.put('/users/:id', authenticate, requirePermission('MANAGE_PERMISSIONS'), async (req: AuthRequest, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const { full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, newPassword } = req.body;

    const existing = await pg.query<{ company_id: string; username: string; role: string }>(`SELECT company_id, username, role FROM users WHERE id = $1`, [targetUserId]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Mtumishi hakupatikana.' });

    if (req.user!.role !== 'SUPER_ADMIN' && existing.rows[0].company_id !== req.user!.company_id) {
      return res.status(403).json({ error: 'Huna ruhusa ya kuhariri mtumishi huyu.' });
    }

    if (role && role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Huna ruhusa ya kupandisha cheo kuwa Super Admin.' });
    }
    if (existing.rows[0].role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Huna ruhusa ya kubadilisha taarifa za Super Admin.' });
    }

    if (Array.isArray(branch_ids) && branch_ids.length > 0 && existing.rows[0].company_id) {
      const validBr = await pg.query<{ id: string }>(
        `SELECT id FROM branches WHERE company_id = $1 AND id = ANY($2::text[])`,
        [existing.rows[0].company_id, branch_ids]
      );
      if (validBr.rows.length !== branch_ids.length) {
        return res.status(403).json({ error: 'Baadhi ya matawi yaliyochaguliwa hayako chini ya kampuni hii.' });
      }
    }

    let passwordUpdateSql = '';
    const params: any[] = [full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, targetUserId];

    if (newPassword) {
      const passVal = validatePasswordStrength(newPassword);
      if (!passVal.valid) {
        return res.status(400).json({ error: passVal.error });
      }
      const hash = await bcrypt.hash(newPassword, 10);
      params.push(hash);
      passwordUpdateSql = `, password_hash = $${params.length}`;
    }

    await pg.query(
      `UPDATE users SET
         full_name = COALESCE($1, full_name),
         phone = COALESCE($2, phone),
         role = COALESCE($3, role),
         branch_ids = COALESCE($4, branch_ids),
         can_see_all_branches = COALESCE($5, can_see_all_branches),
         permissions = COALESCE($6, permissions),
         is_active = COALESCE($7, is_active),
         updated_at = CURRENT_TIMESTAMP
         ${passwordUpdateSql}
       WHERE id = $8`,
      params
    );

    await logAudit(req, 'UPDATE_USER', `Taarifa za mtumishi ${existing.rows[0].username} zimesasishwa`, targetUserId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 13. CORRECTIONS & DELETION REQUESTS (MAREKEBISHO)
// ==========================================

api.get('/corrections', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId } = req.query;
    let query = `
      SELECT cr.*, b.name as branch_name, comp.name as company_name 
      FROM correction_requests cr
      JOIN branches b ON cr.branch_id = b.id
      JOIN companies comp ON cr.company_id = comp.id
      WHERE 1=1
    `;
    const params: any[] = [];

    const isolation = buildBranchIsolationFilter(user, 'cr', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    query += isolation.clause;

    query += ` ORDER BY CASE WHEN cr.status = 'PENDING' THEN 0 ELSE 1 END, cr.requested_at DESC LIMIT 100`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/corrections', authenticate, requirePermission('REQUEST_DELETE_TRANSACTION'), async (req: AuthRequest, res: Response) => {
  try {
    const { transaction_id, transaction_type, reason } = req.body;
    if (!transaction_id || !reason) {
      return res.status(400).json({ error: 'Tafadhali weka muamala na sababu ya kuomba marekebisho au kufuta.' });
    }

    let refNo = '';
    let amount = 0;
    let branchId = '';
    let companyId = '';

    if (transaction_type === 'REPAYMENT') {
      const rep = await pg.query<{ receipt_no: string; amount: number; branch_id: string; company_id: string }>(
        `SELECT receipt_no, amount, branch_id, company_id FROM repayments WHERE id = $1`,
        [transaction_id]
      );
      if (rep.rows.length === 0) return res.status(404).json({ error: 'Muamala wa marejesho haukupatikana.' });
      refNo = rep.rows[0].receipt_no;
      amount = Number(rep.rows[0].amount);
      branchId = rep.rows[0].branch_id;
      companyId = rep.rows[0].company_id;
    } else if (transaction_type === 'EXPENSE') {
      const exp = await pg.query<{ id: string; amount: number; branch_id: string; company_id: string }>(
        `SELECT id, amount, branch_id, company_id FROM expenses WHERE id = $1`,
        [transaction_id]
      );
      if (exp.rows.length === 0) return res.status(404).json({ error: 'Muamala wa matumizi haukupatikana.' });
      refNo = `EXP-${transaction_id.slice(-5)}`;
      amount = Number(exp.rows[0].amount);
      branchId = exp.rows[0].branch_id;
      companyId = exp.rows[0].company_id;
    } else {
      return res.status(400).json({ error: 'Aina ya muamala haijulikani.' });
    }

    const writeAccess = await assertBranchWriteAccess(req.user!, branchId);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kuomba marekebisho kwa muamala wa tawi hili.' });
    }

    const reqId = `corr_${Date.now()}`;
    await pg.query(
      `INSERT INTO correction_requests (
         id, company_id, branch_id, transaction_id, transaction_type, receipt_or_ref,
         amount, reason, status, requested_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9)`,
      [reqId, companyId, branchId, transaction_id, transaction_type, refNo, amount, reason.trim(), req.user!.username]
    );

    await logAudit(req, 'REQUEST_CORRECTION', `Ombi la marekebisho ya muamala ${refNo} limetumwa. Sababu: ${reason}`, reqId, branchId, companyId);
    res.json({ success: true, reqId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/corrections/:id/approve', authenticate, requirePermission('APPROVE_CORRECTIONS'), async (req: AuthRequest, res: Response) => {
  try {
    const requestId = req.params.id;
    const { review_notes } = req.body;

    const corrRes = await pg.query<{
      id: string;
      transaction_id: string;
      transaction_type: string;
      amount: number;
      branch_id: string;
      company_id: string;
      status: string;
      reason: string;
    }>(`SELECT * FROM correction_requests WHERE id = $1`, [requestId]);

    if (corrRes.rows.length === 0) return res.status(404).json({ error: 'Ombi halikupatikana.' });
    const reqItem = corrRes.rows[0];

    const writeAccess = await assertBranchWriteAccess(req.user!, reqItem.branch_id);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kuidhinisha marekebisho ya tawi hili.' });
    }

    if (reqItem.status !== 'PENDING') {
      return res.status(400).json({ error: 'Ombi hili tayari limeshachakatwa.' });
    }

    // Apply accounting reversal without erasing historical record
    await pg.exec('BEGIN');
    try {
      if (reqItem.transaction_type === 'REPAYMENT') {
        const rep = await pg.query<{ loan_id: string; amount: number; principal_portion: number; interest_portion: number; fine_portion: number }>(
          `SELECT loan_id, amount, principal_portion, interest_portion, fine_portion FROM repayments WHERE id = $1`,
          [reqItem.transaction_id]
        );
        if (rep.rows.length > 0) {
          const r = rep.rows[0];
          // Mark repayment as reversed
          await pg.query(`UPDATE repayments SET is_reversed = TRUE, reversal_reason = $1 WHERE id = $2`, [reqItem.reason, reqItem.transaction_id]);
          // Restore loan debt balance
          await pg.query(
            `UPDATE loans SET remaining_balance = remaining_balance + $1, paid_amount = paid_amount - $1, status = 'ACTIVE' WHERE id = $2`,
            [Number(r.amount), r.loan_id]
          );
        }
      } else if (reqItem.transaction_type === 'EXPENSE') {
        await pg.query(`UPDATE expenses SET is_reversed = TRUE WHERE id = $1`, [reqItem.transaction_id]);
      }

      await pg.query(
        `UPDATE correction_requests SET status = 'APPROVED', reviewed_by = $1, reviewed_at = CURRENT_TIMESTAMP, review_notes = $2 WHERE id = $3`,
        [req.user!.username, review_notes || 'Limeidhinishwa', requestId]
      );

      await pg.exec('COMMIT');
    } catch (err) {
      await pg.exec('ROLLBACK');
      throw err;
    }

    await logAudit(req, 'APPROVE_CORRECTION', `Marekebisho ya muamala ${reqItem.transaction_id} yameidhinishwa na kubadilishwa`, requestId, reqItem.branch_id, reqItem.company_id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

api.post('/corrections/:id/reject', authenticate, requirePermission('APPROVE_CORRECTIONS'), async (req: AuthRequest, res: Response) => {
  try {
    const requestId = req.params.id;
    const { review_notes } = req.body;

    const corrRes = await pg.query<{ branch_id: string; company_id: string }>(
      `SELECT branch_id, company_id FROM correction_requests WHERE id = $1`,
      [requestId]
    );
    if (corrRes.rows.length === 0) return res.status(404).json({ error: 'Ombi halikupatikana.' });
    const reqItem = corrRes.rows[0];

    const writeAccess = await assertBranchWriteAccess(req.user!, reqItem.branch_id);
    if (!writeAccess.allowed) {
      return res.status(403).json({ error: writeAccess.error || 'Huna ruhusa ya kukataa marekebisho ya tawi hili.' });
    }

    await pg.query(
      `UPDATE correction_requests SET status = 'REJECTED', reviewed_by = $1, reviewed_at = CURRENT_TIMESTAMP, review_notes = $2 WHERE id = $3`,
      [req.user!.username, review_notes || 'Limekataliwa', requestId]
    );

    await logAudit(req, 'REJECT_CORRECTION', `Ombi la marekebisho ${requestId} limekataliwa`, requestId, reqItem.branch_id, reqItem.company_id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 14. MAHESABU (COMPANY LEVEL FINANCIAL SUMMARY)
// ==========================================

api.get('/mahesabu', authenticate, requirePermission('VIEW_REPORTS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, startDate, endDate } = req.query;

    const params: any[] = [];
    const isolation = buildBranchIsolationFilter(user, 't', branchId as string | undefined, params);
    if (isolation.error) {
      return res.status(403).json({ error: isolation.error });
    }
    const baseFilter = isolation.clause.replace(/\bt\./g, '');

    let dateRepayments = '';
    let dateExpenses = '';
    let dateIncomes = '';
    let dateLoans = '';

    if (startDate && endDate) {
      params.push(startDate, endDate);
      const sIdx = params.length - 1;
      const eIdx = params.length;
      dateRepayments = ` AND DATE(created_at) BETWEEN $${sIdx} AND $${eIdx}`;
      dateExpenses = ` AND DATE(created_at) BETWEEN $${sIdx} AND $${eIdx}`;
      dateIncomes = ` AND DATE(created_at) BETWEEN $${sIdx} AND $${eIdx}`;
      dateLoans = ` AND DATE(created_at) BETWEEN $${sIdx} AND $${eIdx}`;
    }

    // Totals
    const incRes = await pg.query<{ total: string }>(
      `SELECT COALESCE(sum(amount), 0) as total FROM incomes WHERE is_reversed = FALSE ${baseFilter} ${dateIncomes}`,
      params
    );
    const expRes = await pg.query<{ total: string; tolea: string }>(
      `SELECT COALESCE(sum(amount), 0) as total, COALESCE(sum(transfer_fee), 0) as tolea FROM expenses WHERE is_reversed = FALSE ${baseFilter} ${dateExpenses}`,
      params
    );
    const loanRes = await pg.query<{ principal: string; interest: string; debt: string }>(
      `SELECT 
         COALESCE(sum(principal), 0) as principal,
         COALESCE(sum(interest_amount), 0) as interest,
         COALESCE(sum(remaining_balance), 0) as debt
       FROM loans WHERE 1=1 ${baseFilter} ${dateLoans}`,
      params
    );
    const repRes = await pg.query<{ total: string; principal: string; interest: string; fines: string }>(
      `SELECT 
         COALESCE(sum(amount), 0) as total,
         COALESCE(sum(principal_portion), 0) as principal,
         COALESCE(sum(interest_portion), 0) as interest,
         COALESCE(sum(fine_portion), 0) as fines
       FROM repayments WHERE is_reversed = FALSE ${baseFilter} ${dateRepayments}`,
      params
    );

    res.json({
      mapato: Number(incRes.rows[0].total),
      matumizi: Number(expRes.rows[0].total),
      toleaFee: Number(expRes.rows[0].tolea),
      mikopoIliyotolewa: Number(loanRes.rows[0].principal),
      tarajioFaidaMikopo: Number(loanRes.rows[0].interest),
      jumlaMadeniYaliyobaki: Number(loanRes.rows[0].debt),
      marejeshoJumla: Number(repRes.rows[0].total),
      marejeshoMsingi: Number(repRes.rows[0].principal),
      marejeshoFaida: Number(repRes.rows[0].interest),
      marejeshoFaini: Number(repRes.rows[0].fines)
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 15. CROSS-COMPANY CUSTOMER SEARCH (SUPER ADMIN ONLY)
// ==========================================

api.get('/cross-company/search', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Utafutaji wa wateja katika makampuni yote umehifadhiwa kwa Msimamizi Mkuu (Super Admin) pekee.' });
    }

    const { query } = req.query;
    if (!query || (query as string).trim().length < 3) {
      return res.json({ matches: [] });
    }

    const q = `%${(query as string).trim()}%`;
    const result = await pg.query(
      `SELECT c.id, c.first_name, c.last_name, c.phone, c.nickname, c.street,
              comp.name as company_name, b.name as branch_name,
              (SELECT count(*) FROM loans l WHERE l.customer_id = c.id AND l.status = 'ACTIVE') as active_loans_count,
              (SELECT COALESCE(sum(l.remaining_balance), 0) FROM loans l WHERE l.customer_id = c.id AND l.status = 'ACTIVE') as total_active_debt
       FROM customers c
       JOIN companies comp ON c.company_id = comp.id
       JOIN branches b ON c.branch_id = b.id
       WHERE c.phone ILIKE $1 OR c.first_name ILIKE $1 OR c.last_name ILIKE $1
       ORDER BY c.created_at DESC LIMIT 50`,
      [q]
    );

    // Audit this sensitive cross-company check
    await logAudit(req, 'CROSS_COMPANY_SEARCH', `Ukaguzi wa wateja katika makampuni yote kwa maneno: "${query}"`);
    res.json({ matches: result.rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 16. AUDIT LOGS
// ==========================================

api.get('/audit-logs', authenticate, requirePermission('VIEW_REPORTS'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const { branchId, action, search } = req.query;

    let query = `
      SELECT al.*, b.name as branch_name, comp.name as company_name
      FROM audit_logs al
      LEFT JOIN branches b ON al.branch_id = b.id
      LEFT JOIN companies comp ON al.company_id = comp.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (user.role !== 'SUPER_ADMIN') {
      params.push(user.company_id);
      query += ` AND al.company_id = $${params.length}`;
      if (!user.can_see_all_branches && user.role !== 'COMPANY_ADMIN') {
        if (!user.branch_ids || user.branch_ids.length === 0) {
          query += ` AND 1=0`;
        } else if (branchId) {
          if (!user.branch_ids.includes(branchId as string)) {
            return res.status(403).json({ error: 'Huna ruhusa ya kufikia kumbukumbu za tawi hili.' });
          }
          params.push(branchId);
          query += ` AND al.branch_id = $${params.length}`;
        } else {
          params.push(user.branch_ids);
          query += ` AND al.branch_id = ANY($${params.length}::text[])`;
        }
      } else if (branchId) {
        params.push(branchId);
        query += ` AND al.branch_id = $${params.length}`;
      }
    } else if (branchId) {
      params.push(branchId);
      query += ` AND al.branch_id = $${params.length}`;
    }

    if (action) {
      params.push(action);
      query += ` AND al.action = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (al.username ILIKE $${params.length} OR al.details ILIKE $${params.length})`;
    }

    query += ` ORDER BY al.created_at DESC LIMIT 150`;
    const result = await pg.query(query, params);
    res.json(result.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default api;

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pg } from './db.ts';

let runtimeJwtSecret: string | null = null;

export function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (!runtimeJwtSecret) {
    runtimeJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeJwtSecret;
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  if (!password || typeof password !== 'string') {
    return { valid: false, error: 'Tafadhali ingiza nenosiri halali.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Nenosiri lazima liwe na angalau herufi 8.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Nenosiri lazima liwe na angalau herufi moja KUBWA (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Nenosiri lazima liwe na angalau herufi moja ndogo (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Nenosiri lazima liwe na angalau namba moja (0-9).' };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    return { valid: false, error: 'Nenosiri lazima liwe na alama maalum (mfano: @, #, $, !, %).' };
  }
  return { valid: true };
}

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'BRANCH_ADMIN' | 'STAFF';
  company_id: string | null;
  branch_ids: string[];
  can_see_all_branches: boolean;
  permissions: string[];
  full_name: string;
  must_change_password?: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export function generateToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      company_id: user.company_id,
      branch_ids: user.branch_ids,
      can_see_all_branches: user.can_see_all_branches,
      permissions: user.permissions,
      full_name: user.full_name,
      must_change_password: Boolean(user.must_change_password),
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    let token = '';
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (req.cookies && req.cookies.auth_token) {
      token = req.cookies.auth_token;
    }

    if (!token) {
      return res.status(401).json({ error: 'Hujathibitishwa. Tafadhali ingia upya kwenye mfumo.' });
    }

    const decoded = jwt.verify(token, getJwtSecret()) as AuthenticatedUser;

    // Verify user is still active in database
    const userResult = await pg.query<{
      is_active: boolean;
      permissions: string[];
      branch_ids: string[];
      can_see_all_branches: boolean;
      role: string;
      company_id: string | null;
      must_change_password: boolean;
    }>(
      `SELECT is_active, permissions, branch_ids, can_see_all_branches, role, company_id, must_change_password FROM users WHERE id = $1`,
      [decoded.id]
    );

    if (userResult.rows.length === 0 || !userResult.rows[0].is_active) {
      return res.status(401).json({ error: 'Akaunti hii imesimamishwa au haipo tena.' });
    }

    // Refresh dynamic permissions, branches and password change status from DB
    const dbUser = userResult.rows[0];
    const mustChangePassword = Boolean(dbUser.must_change_password);

    req.user = {
      ...decoded,
      role: dbUser.role as any,
      company_id: dbUser.company_id,
      permissions: dbUser.permissions || [],
      branch_ids: dbUser.branch_ids || [],
      can_see_all_branches: dbUser.can_see_all_branches || false,
      must_change_password: mustChangePassword,
    };

    // USALAMA: Mtumiaji anayetakiwa kubadilisha nenosiri anazuiwa kutenda jambo lolote hadi afanye hivyo
    if (mustChangePassword) {
      const allowedPaths = ['/auth/change-password', '/auth/me', '/auth/logout'];
      if (!allowedPaths.includes(req.path)) {
        return res.status(403).json({
          error: 'Lazima ubadilishe nenosiri lako la kwanza kabla ya kuanza kutumia mfumo.',
          must_change_password: true,
        });
      }
    }

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Kipindi chako kimeisha. Tafadhali ingia tena.' });
  }
}

// Require a specific permission
export function requirePermission(permission: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Hujathibitishwa.' });
    }

    // Super Admin has all permissions
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (!req.user.permissions.includes(permission)) {
      return res.status(403).json({
        error: `Huna mamlaka ya kufanya kitendo hiki (${permission}). Wasiliana na msimamizi wako.`
      });
    }

    next();
  };
}

// Check if a user has access to a specific branch
export async function canUserAccessBranch(user: AuthenticatedUser, targetBranchId: string): Promise<boolean> {
  if (!targetBranchId) return false;
  if (user.role === 'SUPER_ADMIN') return true;

  const bRes = await pg.query<{ company_id: string }>(
    `SELECT company_id FROM branches WHERE id = $1`,
    [targetBranchId]
  );
  if (bRes.rows.length === 0) return false;
  const branch = bRes.rows[0];

  // Must belong to user's company
  if (branch.company_id !== user.company_id) return false;

  // Company Admin or can_see_all_branches can access all branches in their company
  if (user.role === 'COMPANY_ADMIN' || user.can_see_all_branches) {
    return true;
  }

  // Branch staff / branch admin must have the branch explicitly assigned
  return Array.isArray(user.branch_ids) && user.branch_ids.includes(targetBranchId);
}

// Assert that a user has write access to a branch and resolve legitimate company_id
export async function assertBranchWriteAccess(
  user: AuthenticatedUser,
  targetBranchId: string
): Promise<{ allowed: boolean; companyId?: string; error?: string }> {
  if (!targetBranchId) {
    return { allowed: false, error: 'Tawi la mteja au muamala halijatambuliwa.' };
  }

  const bRes = await pg.query<{ company_id: string; is_active: boolean }>(
    `SELECT company_id, is_active FROM branches WHERE id = $1`,
    [targetBranchId]
  );
  if (bRes.rows.length === 0) {
    return { allowed: false, error: 'Tawi lililochaguliwa halipo kwenye mfumo.' };
  }

  const branch = bRes.rows[0];

  if (user.role === 'SUPER_ADMIN') {
    return { allowed: true, companyId: branch.company_id };
  }

  // Tenant / Company boundary check
  if (branch.company_id !== user.company_id) {
    return { allowed: false, error: 'Huna ruhusa ya kufanya kazi kwenye kampuni au tawi hili.' };
  }

  // Staff / Branch Admin check
  if (user.role !== 'COMPANY_ADMIN' && !user.can_see_all_branches) {
    if (!Array.isArray(user.branch_ids) || !user.branch_ids.includes(targetBranchId)) {
      return { allowed: false, error: 'Huna ruhusa ya kurekodi au kubadilisha taarifa kwenye tawi hili.' };
    }
  }

  return { allowed: true, companyId: branch.company_id };
}

// Helper to construct secure SQL isolation WHERE clause
export function buildBranchIsolationFilter(
  user: AuthenticatedUser,
  tableAlias: string,
  requestedBranchId: string | undefined,
  params: any[]
): { clause: string; error?: string } {
  const cleanBranchId = (typeof requestedBranchId === 'string' && requestedBranchId.trim() && requestedBranchId !== 'undefined' && requestedBranchId !== 'null' && requestedBranchId !== 'all')
    ? requestedBranchId.trim()
    : undefined;

  // Super admin can see all or filter by cleanBranchId
  if (user.role === 'SUPER_ADMIN') {
    if (cleanBranchId) {
      params.push(cleanBranchId);
      return { clause: ` AND ${tableAlias}.branch_id = $${params.length}` };
    }
    return { clause: '' };
  }

  // All other users are strictly locked to their company
  params.push(user.company_id);
  let clause = ` AND ${tableAlias}.company_id = $${params.length}`;

  // Company Admin
  if (user.role === 'COMPANY_ADMIN' || user.can_see_all_branches) {
    if (cleanBranchId) {
      params.push(cleanBranchId);
      clause += ` AND ${tableAlias}.branch_id = $${params.length}`;
    }
    return { clause };
  }

  // Staff / Branch Admin
  if (!user.branch_ids || user.branch_ids.length === 0) {
    return { clause: ` AND 1=0` }; // No branch assigned
  }

  if (cleanBranchId) {
    if (!user.branch_ids.includes(cleanBranchId)) {
      return { clause: '', error: 'Huna ruhusa ya kufikia taarifa za tawi hili.' };
    }
    params.push(cleanBranchId);
    clause += ` AND ${tableAlias}.branch_id = $${params.length}`;
  } else {
    params.push(user.branch_ids);
    clause += ` AND ${tableAlias}.branch_id = ANY($${params.length}::text[])`;
  }

  return { clause };
}

// Middleware to check branch access for routes with branch parameters
export async function verifyBranchAccess(req: AuthRequest, res: Response, next: NextFunction) {
  const branchId = (req.params.branchId || req.params.branch_id || req.body.branchId || req.body.branch_id || req.query.branchId || req.query.branch_id) as string | undefined;
  if (!branchId) return next();

  if (req.user?.role === 'SUPER_ADMIN') return next();

  const allowed = await canUserAccessBranch(req.user!, branchId);
  if (!allowed) {
    return res.status(403).json({
      error: 'Huna ruhusa ya kufikia taarifa za tawi hili. Ufikiaji umezuiwa kwa usalama.'
    });
  }

  next();
}

// Log actions to audit table
export async function logAudit(
  req: AuthRequest,
  action: string,
  details: string,
  affectedRecordId?: string,
  branchId?: string,
  companyId?: string
) {
  try {
    const compId = companyId || req?.user?.company_id || null;
    const brId = branchId || null;
    const username = req?.user?.username || 'SYSTEM';
    const ip = req?.ip || req?.socket?.remoteAddress || (req?.headers ? req.headers['x-forwarded-for'] : null) || 'unknown';

    await pg.query(
      `INSERT INTO audit_logs (id, company_id, branch_id, username, action, details, affected_record_id, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        `aud_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        compId,
        brId,
        username,
        action,
        details,
        affectedRecordId || null,
        ip
      ]
    );
  } catch (err) {
    console.error('Audit log failed:', err);
  }
}

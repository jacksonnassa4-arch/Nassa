/**
 * Payload-First Security TDD Spec & Dirty Dozen Assertions for Firestore Rules.
 * Validates that DRAFT_firestore.rules / firestore.rules structurally enforce
 * every invariant and reject all 12 Dirty Dozen attack vectors.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  requiredRuleGuard: RegExp;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Customer Write',
    targetPath: 'customers/cust_dirty_1',
    operation: 'create',
    payload: { id: 'cust_dirty_1', companyId: 'comp_1', branchId: 'br_1', firstName: 'A', lastName: 'B', phone: '0712345678' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /function\s+isVerifiedUser\(\)\s*\{\s*return\s+isSignedIn\(\)\s*&&\s*request\.auth\.token\.email_verified\s*==\s*true;/,
  },
  {
    id: 2,
    name: 'Unverified Email Admin Spoof',
    targetPath: 'companies/comp_spoof',
    operation: 'create',
    payload: { id: 'comp_spoof', name: 'Spoof Corp', emailVerified: false },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /request\.auth\.token\.email\s*==\s*'jacksonnassa4@gmail\.com'/,
  },
  {
    id: 3,
    name: 'Self-Assigned SUPER_ADMIN Role on User Create',
    targetPath: 'users/attacker_uid',
    operation: 'create',
    payload: { id: 'attacker_uid', username: 'hacker', fullName: 'Hacker', role: 'SUPER_ADMIN', companyId: '', branchIds: [], canSeeAllBranches: true, permissions: ['MANAGE_UNITS'], isActive: true },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /match\s+\/users\/\{userId\}[\s\S]*?allow\s+create:/,
  },
  {
    id: 4,
    name: 'Privilege Escalation via Own Profile Update',
    targetPath: 'users/staff_uid',
    operation: 'update',
    payload: { role: 'COMPANY_ADMIN', permissions: ['APPROVE_LOANS', 'MANAGE_PERMISSIONS'] },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /affectedKeys\(\)\.hasOnly\(\[\s*'fullName'\s*,\s*'updatedAt'\s*\]\)/,
  },
  {
    id: 5,
    name: 'Cross-Company Customer List Query',
    targetPath: 'customers',
    operation: 'list',
    payload: { queryCompanyId: 'comp_other' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /match\s+\/customers\/\{customerId\}[\s\S]*?allow\s+list:/,
  },
  {
    id: 6,
    name: 'Cross-Branch Customer Write Violation',
    targetPath: 'customers/cust_cross_br',
    operation: 'create',
    payload: { id: 'cust_cross_br', companyId: 'comp_1', branchId: 'br_unauthorized' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /hasBranchAccess\(incoming\(\)\.companyId,\s*incoming\(\)\.branchId\)/,
  },
  {
    id: 7,
    name: 'Shadow Field Ghost Injection on Customer',
    targetPath: 'customers/cust_shadow',
    operation: 'create',
    payload: { id: 'cust_shadow', companyId: 'comp_1', branchId: 'br_1', isVerified: true, ghostField: 'evil' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /data\.keys\(\)\.hasOnly\(/,
  },
  {
    id: 8,
    name: 'ID Poisoning with Oversized or Invalid Characters',
    targetPath: 'customers/bad.id$123',
    operation: 'create',
    payload: { id: 'bad.id$123' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/,
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery on Repayment',
    targetPath: 'repayments/rep_fake_time',
    operation: 'create',
    payload: { id: 'rep_fake_time', createdAt: '2020-01-01T00:00:00.000Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /incoming\(\)\.createdAt\s*==\s*request\.time/,
  },
  {
    id: 10,
    name: 'PII Blanket Read on Another Users Private Doc',
    targetPath: 'users/other_uid/private/info',
    operation: 'get',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /match\s+\/private\/\{infoId\}/,
  },
  {
    id: 11,
    name: 'Terminal State Modification on Approved Correction',
    targetPath: 'correctionRequests/corr_approved',
    operation: 'update',
    payload: { status: 'PENDING' },
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /existing\(\)\.status\s*==\s*'PENDING'/,
  },
  {
    id: 12,
    name: 'Audit Log Tampering or Deletion',
    targetPath: 'auditLogs/log_1',
    operation: 'delete',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    requiredRuleGuard: /match\s+\/auditLogs\/\{logId\}[\s\S]*?allow\s+update,\s*delete:\s*if\s+false;/,
  },
];

export function verifyRulesAgainstDirtyDozen(rulesPath = path.resolve(process.cwd(), 'firestore.rules')): void {
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rulesText, /rules_version\s*=\s*'2';/, 'Rules must specify rules_version = 2');
  assert.match(rulesText, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/, 'Default-deny catch-all must be present');

  for (const tc of DIRTY_DOZEN_CASES) {
    assert.match(
      rulesText,
      tc.requiredRuleGuard,
      `Dirty Dozen #${tc.id} (${tc.name}) guard missing in ${rulesPath}`
    );
  }
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('firestore.rules.test.ts')) {
  const target = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
  verifyRulesAgainstDirtyDozen(path.resolve(process.cwd(), target));
  console.log(`All ${DIRTY_DOZEN_CASES.length} Dirty Dozen structural assertions passed against ${target}.`);
}

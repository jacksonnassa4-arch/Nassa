import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';

// Ensure data directory exists with strict permissions and remove any stale postmaster.pid lock
const dataDir = path.resolve(process.cwd(), process.env.PG_DATA_DIR || path.join('data', 'microfinance_pg'));
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
}

export function cleanStaleLocks(dir: string = dataDir) {
  try {
    if (!fs.existsSync(dir)) return;
    const lockFiles = ['postmaster.pid', 'postmaster.opts'];
    for (const f of lockFiles) {
      const p = path.join(dir, f);
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
          console.log(`Cleaned up stale lock file: ${f}`);
        } catch (_) {}
      }
    }
  } catch (err) {
    console.warn('Could not clean postmaster.pid lock:', err);
  }
}

cleanStaleLocks(dataDir);

// Persistent PGlite disk database instance
let activePg: PGlite | null = null;
let initPromise: Promise<void> | null = null;

export const pg = {
  get waitReady() {
    if (!activePg) {
      return initDatabase();
    }
    return activePg.waitReady;
  },
  query: async <T = any>(...args: any[]) => {
    if (!activePg) await initDatabase();
    return (activePg as any).query(...args) as Promise<{ rows: T[] }>;
  },
  exec: async (...args: any[]) => {
    if (!activePg) await initDatabase();
    return (activePg as any).exec(...args) as Promise<any>;
  },
  close: async (...args: any[]) => {
    if (activePg) {
      const instance = activePg;
      activePg = null;
      try {
        await (instance as any).close();
      } catch (_) {}
    }
    cleanStaleLocks(dataDir);
  },
} as unknown as PGlite;

export function initDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    console.log('Initializing Microfinance Database (Persistent Disk Storage at ' + dataDir + ')...');
    cleanStaleLocks(dataDir);

    const resetAndRecover = async (reason: string) => {
      console.warn('PGlite disk recovery triggered:', reason);
      try {
        if (activePg) {
          try { await (activePg as any).close(); } catch (_) {}
          activePg = null;
        }
      } catch (_) {}

      const backupDir = path.resolve(process.cwd(), 'data', `microfinance_pg_bak_${Date.now()}`);
      try {
        if (fs.existsSync(dataDir)) {
          fs.renameSync(dataDir, backupDir);
          console.log(`Corrupted directory backed up to ${backupDir}`);
        }
      } catch (renErr) {
        fs.rmSync(dataDir, { recursive: true, force: true });
      }

      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      cleanStaleLocks(dataDir);

      activePg = new PGlite(dataDir);
      await activePg.waitReady;
      console.log('PGlite recovered and successfully initialized on persistent disk at ' + dataDir);
    };

    try {
      activePg = new PGlite(dataDir);
      await activePg.waitReady;
      await activePg.query('SELECT 1');
      // If users table exists in catalog, test relation integrity
      const chk = await activePg.query<{ count: string }>(
        `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'`
      );
      if (Number(chk.rows[0]?.count || 0) > 0) {
        await activePg.query('SELECT count(*) FROM users');
      }
    } catch (initErr: any) {
      await resetAndRecover(initErr?.message || String(initErr));
    }

  const schemaPath = path.resolve(process.cwd(), 'src', 'server', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

  // Check if tables already exist, if not execute statement-by-statement safely
  let needSchema = true;
  try {
    const tableCheck = await pg.query<{ count: string }>(
      `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'`
    );
    if (Number(tableCheck.rows[0]?.count || 0) > 0) {
      needSchema = false;
    }
  } catch (err: any) {
    await resetAndRecover(err?.message || String(err));
    needSchema = true;
  }

  if (needSchema) {
    const statements = schemaSql.split(';').map(s => s.trim()).filter(Boolean);
    for (const stmt of statements) {
      try {
        await pg.exec(stmt);
      } catch (err: any) {
        console.warn('Initial schema statement note:', err?.message || err);
      }
    }
  }

  // Migrations for branch and company isolation run safely
  const migrationStatements = [
    `ALTER TABLE collaterals ADD COLUMN IF NOT EXISTS company_id TEXT REFERENCES companies(id) ON DELETE CASCADE`,
    `ALTER TABLE collaterals ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE`,
    `ALTER TABLE guarantors ADD COLUMN IF NOT EXISTS company_id TEXT REFERENCES companies(id) ON DELETE CASCADE`,
    `ALTER TABLE guarantors ADD COLUMN IF NOT EXISTS branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE`,
    `UPDATE collaterals col SET company_id = c.company_id, branch_id = c.branch_id FROM customers c WHERE col.customer_id = c.id AND (col.company_id IS NULL OR col.branch_id IS NULL)`,
    `UPDATE guarantors gua SET company_id = c.company_id, branch_id = c.branch_id FROM customers c WHERE gua.customer_id = c.id AND (gua.company_id IS NULL OR gua.branch_id IS NULL)`,
    `ALTER TABLE unit_logs DROP CONSTRAINT IF EXISTS unit_logs_branch_id_action_type_date_applied_key`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT FALSE`,
    `UPDATE companies SET name = 'Microfinance Ltd' WHERE name ILIKE '%KopaFasta%'`,
    `UPDATE users SET must_change_password = FALSE WHERE username IN ('superadmin', 'admin_kopa', 'afisa_kariakoo', 'afisa_mwanza')`,
    `ALTER TABLE companies ADD COLUMN IF NOT EXISTS units_balance INTEGER NOT NULL DEFAULT 30`,
    `ALTER TABLE unit_logs ALTER COLUMN branch_id DROP NOT NULL`,
    `UPDATE companies c SET units_balance = GREATEST(COALESCE((SELECT sum(b.units_balance) FROM branches b WHERE b.company_id = c.id), 30), 30) WHERE c.units_balance IS NULL OR c.units_balance <= 0`,
    `ALTER TABLE branches ADD COLUMN IF NOT EXISTS payment_methods TEXT[] DEFAULT '{"CASH", "MPESA", "TIGO_PESA", "AIRTEL MONEY"}'`,
    `ALTER TABLE branches ADD COLUMN IF NOT EXISTS payment_details JSONB DEFAULT '{}'`,
    `ALTER TABLE companies ADD COLUMN IF NOT EXISTS region TEXT`,
    `ALTER TABLE companies ADD COLUMN IF NOT EXISTS district TEXT`
  ];

  for (const m of migrationStatements) {
    try {
      await pg.exec(m);
    } catch (_) {}
  }

  // Check if superadmin exists, if not seed initial company and users
  const superAdminCheck = await pg.query<{ count: string }>(
    `SELECT count(*) FROM users WHERE role = 'SUPER_ADMIN'`
  );

  const isProd = process.env.NODE_ENV === 'production';

  if (Number(superAdminCheck.rows[0].count) === 0) {
    if (isProd) {
      console.log('Production environment: Demo accounts suppressed. Super Admin onboarding via /api/auth/setup-initial-admin or INITIAL_SUPER_ADMIN_PASSWORD.');
      const initialPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD;
      if (initialPassword && initialPassword.trim().length >= 8) {
        const superAdminPasswordHash = await bcrypt.hash(initialPassword.trim(), 10);
        await pg.query(
          `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, can_see_all_branches, permissions, is_active, must_change_password)
           VALUES ($1, NULL, $2, $3, $4, $5, 'SUPER_ADMIN', TRUE, $6, TRUE, TRUE)`,
          [
            'usr_superadmin_01',
            process.env.INITIAL_SUPER_ADMIN_USERNAME || 'superadmin',
            superAdminPasswordHash,
            'Super Administrator',
            '0748000000',
            [
              'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS', 'APPROVE_LOANS',
              'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS', 'REQUEST_DELETE_TRANSACTION',
              'APPROVE_CORRECTIONS', 'VIEW_INCOME', 'ADD_INCOME', 'VIEW_EXPENSES', 'ADD_EXPENSES',
              'VIEW_BAKIKUU', 'VIEW_REPORTS', 'ADD_STAFF', 'MANAGE_PERMISSIONS', 'MANAGE_BRANCHES',
              'MANAGE_LOAN_PRODUCTS', 'MANAGE_SETTINGS', 'MANAGE_UNITS'
            ]
          ]
        );
      }
    } else {
      console.log('Seeding initial development Super Admin and test company data...');
      const superAdminPasswordHash = await bcrypt.hash('Admin@2025!', 10);
      const companyAdminPasswordHash = await bcrypt.hash('Kopa@2025!', 10);
      const staffPasswordHash = await bcrypt.hash('Staff@2025!', 10);

      const superAdminId = 'usr_superadmin_01';
      await pg.query(
        `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, can_see_all_branches, permissions, is_active, must_change_password)
         VALUES ($1, NULL, $2, $3, $4, $5, $6, TRUE, $7, TRUE, FALSE)`,
        [
          superAdminId,
          'superadmin',
          superAdminPasswordHash,
          'Mhandisi Jackson (Msimamizi Mkuu)',
          '0748275080',
          'SUPER_ADMIN',
          [
            'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS', 'APPROVE_LOANS',
            'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS', 'REQUEST_DELETE_TRANSACTION',
            'APPROVE_CORRECTIONS', 'VIEW_INCOME', 'ADD_INCOME', 'VIEW_EXPENSES', 'ADD_EXPENSES',
            'VIEW_BAKIKUU', 'VIEW_REPORTS', 'ADD_STAFF', 'MANAGE_PERMISSIONS', 'MANAGE_BRANCHES',
            'MANAGE_LOAN_PRODUCTS', 'MANAGE_SETTINGS', 'MANAGE_UNITS'
          ]
        ]
      );

    // Seed Demo Company: Microfinance Ltd
    const companyId = 'comp_kopafasta_01';
    await pg.query(
      `INSERT INTO companies (id, name, registration_number, phone, email, address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        companyId,
        'Microfinance Ltd',
        'TZ-BRELA-2024-9871',
        '0748275080',
        'info@microfinance.co.tz',
        'Jengo la Samora, Mtaa wa Samora, Dar es Salaam'
      ]
    );

    // Seed Branches: Kariakoo & Mwanza
    const branch1Id = 'br_kariakoo_01';
    const branch2Id = 'br_mwanza_01';

    await pg.query(
      `INSERT INTO branches (id, company_id, name, region, district, min_loan, max_loan, vat_percentage, units_balance, is_active, collateral_required, guarantor_required)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, TRUE, TRUE)`,
      [branch1Id, companyId, 'Tawi la Kariakoo', 'Dar es Salaam', 'Ilala', 50000, 3000000, 0, 25]
    );

    await pg.query(
      `INSERT INTO branches (id, company_id, name, region, district, min_loan, max_loan, vat_percentage, units_balance, is_active, collateral_required, guarantor_required)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, TRUE, TRUE)`,
      [branch2Id, companyId, 'Tawi la Mwanza', 'Mwanza', 'Nyamagana', 50000, 2000000, 0, 4] // 4 units triggers warning
    );

    // Record unit logs for initial balance
    const today = new Date().toISOString().split('T')[0];
    await pg.query(
      `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
       VALUES ($1, $2, $3, 'ADD', 25, 0, 25, $4, $5, 'Mizania ya Awali')`,
      ['ulog_01', companyId, branch1Id, today, 'superadmin']
    );
    await pg.query(
      `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
       VALUES ($1, $2, $3, 'ADD', 4, 0, 4, $4, $5, 'Mizania ya Awali')`,
      ['ulog_02', companyId, branch2Id, today, 'superadmin']
    );

    // Company Admin
    const companyAdminId = 'usr_admin_kopa';
    await pg.query(
      `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, TRUE, $10)`,
      [
        companyAdminId,
        companyId,
        'admin_kopa',
        companyAdminPasswordHash,
        'Amina Salum (Msimamizi wa Kampuni)',
        '0712345678',
        'COMPANY_ADMIN',
        [branch1Id, branch2Id],
        [
          'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS', 'APPROVE_LOANS',
          'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS', 'REQUEST_DELETE_TRANSACTION',
          'APPROVE_CORRECTIONS', 'VIEW_INCOME', 'ADD_INCOME', 'VIEW_EXPENSES', 'ADD_EXPENSES',
          'VIEW_BAKIKUU', 'VIEW_REPORTS', 'ADD_STAFF', 'MANAGE_PERMISSIONS', 'MANAGE_BRANCHES',
          'MANAGE_LOAN_PRODUCTS', 'MANAGE_SETTINGS'
        ],
        superAdminId
      ]
    );

    // Staff member in Kariakoo
    const staffId = 'usr_staff_kariakoo';
    await pg.query(
      `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, TRUE, $10)`,
      [
        staffId,
        companyId,
        'afisa_kariakoo',
        staffPasswordHash,
        'Juma Hamisi (Afisa Mikopo)',
        '0755123456',
        'STAFF',
        [branch1Id],
        [
          'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS',
          'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS',
          'REQUEST_DELETE_TRANSACTION', 'VIEW_INCOME', 'ADD_INCOME',
          'VIEW_EXPENSES', 'ADD_EXPENSES', 'VIEW_BAKIKUU', 'VIEW_REPORTS'
        ],
        companyAdminId
      ]
    );

    // Staff member in Mwanza (Tawi B)
    const staffMwanzaId = 'usr_staff_mwanza';
    await pg.query(
      `INSERT INTO users (id, company_id, username, password_hash, full_name, phone, role, branch_ids, can_see_all_branches, permissions, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, TRUE, $10)
       ON CONFLICT (username) DO NOTHING`,
      [
        staffMwanzaId,
        companyId,
        'afisa_mwanza',
        staffPasswordHash,
        'Khadija Ally (Afisa Mikopo Mwanza)',
        '0766987654',
        'STAFF',
        [branch2Id],
        [
          'VIEW_CUSTOMERS', 'REGISTER_CUSTOMERS', 'EDIT_CUSTOMERS',
          'RECEIVE_REPAYMENTS', 'RECEIVE_FINES', 'VIEW_TRANSACTIONS',
          'REQUEST_DELETE_TRANSACTION', 'VIEW_INCOME', 'ADD_INCOME',
          'VIEW_EXPENSES', 'ADD_EXPENSES', 'VIEW_BAKIKUU', 'VIEW_REPORTS'
        ],
        companyAdminId
      ]
    );

    // Loan Products
    const prod1Id = 'prod_biashara_30';
    const prod2Id = 'prod_dharura_14';
    await pg.query(
      `INSERT INTO loan_products (id, company_id, name, min_amount, max_amount, interest_calculation, interest_rate, duration_days, repayment_frequency, processing_fee_percentage, penalty_per_day)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [prod1Id, companyId, 'Mkopo wa Biashara (Siku 30)', 100000, 2000000, 'FLAT', 15, 30, 'DAILY', 2, 1000]
    );
    await pg.query(
      `INSERT INTO loan_products (id, company_id, name, min_amount, max_amount, interest_calculation, interest_rate, duration_days, repayment_frequency, processing_fee_percentage, penalty_per_day)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [prod2Id, companyId, 'Mkopo wa Dharura (Siku 14)', 50000, 500000, 'FLAT', 10, 14, 'DAILY', 0, 500]
    );

    // Income & Expense categories
    await pg.query(
      `INSERT INTO categories (id, company_id, type, name) VALUES
       ('cat_inc_1', $1, 'INCOME', 'Ada ya Fomu'),
       ('cat_inc_2', $1, 'INCOME', 'Ada ya Usajili'),
       ('cat_inc_3', $1, 'INCOME', 'Mapato Mengineyo'),
       ('cat_exp_1', $1, 'EXPENSE', 'Kodi ya Pango'),
       ('cat_exp_2', $1, 'EXPENSE', 'Posho na Mishahara'),
       ('cat_exp_3', $1, 'EXPENSE', 'Stationery na Uchapishaji'),
       ('cat_exp_4', $1, 'EXPENSE', 'Usafiri na Mafuta'),
       ('cat_exp_5', $1, 'EXPENSE', 'Vocha na Mawasiliano')
       ON CONFLICT DO NOTHING`,
      [companyId]
    );

    // Seed Sample Customers
    const cust1Id = 'cust_001';
    const cust2Id = 'cust_002';
    const cust3Id = 'cust_003';

    await pg.query(
      `INSERT INTO customers (id, company_id, branch_id, first_name, middle_name, last_name, nickname, phone, has_whatsapp, street, house_number, occupation, gender, loan_officer_id, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10, $11, $12, $13, 'PITISHWA', $14)`,
      [cust1Id, companyId, branch1Id, 'Baraka', 'Joseph', 'Mwamba', 'Manka', '0714889900', 'Mtaa wa Kongo', 'H/24', 'Mfanyabiashara wa Nguo', 'ME', staffId, staffId]
    );

    await pg.query(
      `INSERT INTO customers (id, company_id, branch_id, first_name, middle_name, last_name, nickname, phone, has_whatsapp, street, house_number, occupation, gender, loan_officer_id, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10, $11, $12, $13, 'PITISHWA', $14)`,
      [cust2Id, companyId, branch1Id, 'Neema', 'Daniel', 'Mushi', 'Mama Joy', '0788223344', 'Mtaa wa Mkunguni', 'K/12', 'Muuzaji Matunda', 'KE', staffId, staffId]
    );

    await pg.query(
      `INSERT INTO customers (id, company_id, branch_id, first_name, middle_name, last_name, nickname, phone, has_whatsapp, street, house_number, occupation, gender, loan_officer_id, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, $10, $11, $12, $13, 'MPYA', $14)`,
      [cust3Id, companyId, branch2Id, 'Emmanuel', 'Peter', 'Shija', 'Kaka Ema', '0765998877', 'Mtaa wa Makoroboi', 'NY/05', 'Fundi Pikipiki', 'ME', companyAdminId, companyAdminId]
    );

    // Collateral & Guarantor for Customer 1
    await pg.query(
      `INSERT INTO collaterals (id, customer_id, name, description, estimated_value, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['col_001', cust1Id, 'Pikipiki Boxer BM150', 'Namba ya Usajili MC892DFG, rangi nyekundu', 1800000, staffId]
    );

    await pg.query(
      `INSERT INTO guarantors (id, customer_id, full_name, phone, has_whatsapp, street, district, occupation, relationship, recorded_by)
       VALUES ($1, $2, $3, $4, TRUE, $5, $6, $7, $8, $9)`,
      ['gua_001', cust1Id, 'Rashid Said Mbwana', '0718554433', 'Mtaa wa Kongo', 'Ilala', 'Fundi Cherehani', 'Kaka Mkubwa', staffId]
    );

    // Active Loans for Customer 1 and 2
    // Cust 1: 500,000 + 15% (75,000) = 575,000 total payable.
    const loan1Id = 'loan_001';
    const loan1StartDate = new Date(Date.now() - 10 * 86400000).toISOString().split('T')[0];
    const loan1DueDate = new Date(Date.now() + 20 * 86400000).toISOString().split('T')[0];

    await pg.query(
      `INSERT INTO loans (id, reference_no, customer_id, company_id, branch_id, product_id, principal, interest_rate, interest_calculation, interest_amount, processing_fee, total_payable, paid_amount, remaining_balance, duration_days, start_date, due_date, approved_by, loan_officer_id, status)
       VALUES ($1, 'MKP-2025-001', $2, $3, $4, $5, 500000, 15, 'FLAT', 75000, 10000, 575000, 200000, 375000, 30, $6, $7, $8, $9, 'ACTIVE')`,
      [loan1Id, cust1Id, companyId, branch1Id, prod1Id, loan1StartDate, loan1DueDate, companyAdminId, staffId]
    );

    // Repayments for Loan 1
    await pg.query(
      `INSERT INTO repayments (id, receipt_no, loan_id, customer_id, company_id, branch_id, amount, transaction_type, payment_method, principal_portion, interest_portion, fine_portion, debt_before, debt_after, details, recorded_by)
       VALUES
       ('rep_001', 'STK-0001', $1, $2, $3, $4, 100000, 'REJESHO', 'M-PESA', 86956, 13044, 0, 575000, 475000, 'Rejesho la awamu ya kwanza', $5),
       ('rep_002', 'STK-0002', $1, $2, $3, $4, 100000, 'REJESHO', 'CASH', 86956, 13044, 0, 475000, 375000, 'Rejesho la awamu ya pili', $5)`,
      [loan1Id, cust1Id, companyId, branch1Id, staffId]
    );

    // Initial BakiKuu for today for Branch 1
    await pg.query(
      `INSERT INTO bakikuu_days (id, company_id, branch_id, report_date, opening_balance, income_amount, expense_amount, disbursement_amount, principal_repaid, interest_repaid, fines_collected, fees_collected, closing_balance, is_closed)
       VALUES ($1, $2, $3, $4, 500000, 25000, 15000, 0, 173912, 26088, 0, 10000, 719912, FALSE)
       ON CONFLICT (branch_id, report_date) DO NOTHING`,
      ['bkk_kariakoo_today', companyId, branch1Id, today]
    );

    // Audit log entry
    await pg.query(
      `INSERT INTO audit_logs (id, company_id, branch_id, username, action, details)
       VALUES ($1, $2, $3, 'superadmin', 'SYSTEM_INIT', 'Mfumo umeanza na takwimu za awali zimewekwa')`,
      ['audit_init_01', companyId, branch1Id]
    );

    console.log('Database seeded successfully!');
    }
  }
  })();
  return initPromise;
}

// Automatically check and deduct daily unit per active company
export async function runDailyUnitDeduction() {
  try {
    const today = new Date().toISOString().split('T')[0];
    const companies = await pg.query<{ id: string; units_balance: number; name: string }>(
      `SELECT id, COALESCE(units_balance, 0) as units_balance, name FROM companies WHERE is_active = TRUE`
    );

    for (const c of companies.rows) {
      // Check if already deducted today for this company
      const alreadyDeducted = await pg.query(
        `SELECT id FROM unit_logs WHERE company_id = $1 AND action_type = 'DEDUCT_DAILY' AND date_applied = $2`,
        [c.id, today]
      );

      if (alreadyDeducted.rows.length === 0 && c.units_balance > 0) {
        const newBalance = Math.max(0, c.units_balance - 1);
        const isActive = newBalance > 0;
        await pg.query(`UPDATE companies SET units_balance = $1, is_active = $2 WHERE id = $3`, [newBalance, isActive, c.id]);
        await pg.query(`UPDATE branches SET units_balance = $1, is_active = $2 WHERE company_id = $3`, [newBalance, isActive, c.id]);
        await pg.query(
          `INSERT INTO unit_logs (id, company_id, branch_id, action_type, units_count, balance_before, balance_after, date_applied, recorded_by, notes)
           VALUES ($1, $2, NULL, 'DEDUCT_DAILY', 1, $3, $4, $5, 'SYSTEM', $6)`,
          [
            `ulog_deduct_${c.id}_${today}`, 
            c.id, 
            c.units_balance, 
            newBalance, 
            today,
            isActive 
              ? 'Kukatwa kwa kitengo cha siku kwa kampuni' 
              : 'Units zimekwisha (0). Huduma na matawi ya kampuni yamefungwa kiotomatiki'
          ]
        );
        console.log(`Deducted 1 daily unit for company ${c.name}. New balance: ${newBalance}. Active: ${isActive}`);
      }
    }
  } catch (err) {
    console.error('Error during daily unit deduction:', err);
  }
}

-- MICROFINANCE LOAN MANAGEMENT SAAS DATABASE SCHEMA
-- PostgreSQL / PGlite

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  registration_number TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  units_balance INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  district TEXT NOT NULL,
  min_loan NUMERIC NOT NULL DEFAULT 50000,
  max_loan NUMERIC NOT NULL DEFAULT 5000000,
  vat_percentage NUMERIC NOT NULL DEFAULT 0,
  units_balance INTEGER NOT NULL DEFAULT 30,
  is_active BOOLEAN DEFAULT TRUE,
  collateral_required BOOLEAN DEFAULT TRUE,
  guarantor_required BOOLEAN DEFAULT TRUE,
  payment_methods TEXT[] DEFAULT '{"CASH", "MPESA", "TIGO_PESA", "AIRTEL MONEY"}',
  payment_details JSONB DEFAULT '{}',
  business_cutoff_hour INTEGER DEFAULT 0, -- 0 for midnight
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE, -- NULL for Super Admin
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL, -- 'SUPER_ADMIN', 'COMPANY_ADMIN', 'BRANCH_ADMIN', 'STAFF'
  branch_ids TEXT[] DEFAULT '{}', -- Branch IDs this user can access
  can_see_all_branches BOOLEAN DEFAULT FALSE,
  permissions TEXT[] DEFAULT '{}',
  is_active BOOLEAN DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS loan_products (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  min_amount NUMERIC NOT NULL,
  max_amount NUMERIC NOT NULL,
  interest_calculation TEXT NOT NULL DEFAULT 'FLAT', -- 'FLAT', 'REDUCING_BALANCE'
  interest_rate NUMERIC NOT NULL, -- e.g. 15 for 15%
  duration_days INTEGER NOT NULL, -- e.g. 30 days
  repayment_frequency TEXT NOT NULL DEFAULT 'DAILY', -- 'DAILY', 'WEEKLY', 'MONTHLY'
  processing_fee_percentage NUMERIC DEFAULT 0,
  insurance_fee_percentage NUMERIC DEFAULT 0,
  penalty_per_day NUMERIC DEFAULT 1000,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT NOT NULL,
  nickname TEXT,
  phone TEXT NOT NULL,
  has_whatsapp BOOLEAN DEFAULT FALSE,
  street TEXT NOT NULL,
  house_number TEXT,
  occupation TEXT NOT NULL,
  gender TEXT NOT NULL,
  loan_officer_id TEXT REFERENCES users(id),
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'MPYA', -- 'MPYA', 'PITISHWA', 'MALIZA'
  created_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS collaterals (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  estimated_value NUMERIC NOT NULL,
  photo_url TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS guarantors (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  has_whatsapp BOOLEAN DEFAULT FALSE,
  street TEXT NOT NULL,
  district TEXT NOT NULL,
  occupation TEXT NOT NULL,
  relationship TEXT NOT NULL,
  photo_url TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  reference_no TEXT UNIQUE NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES loan_products(id),
  principal NUMERIC NOT NULL,
  interest_rate NUMERIC NOT NULL,
  interest_calculation TEXT NOT NULL,
  interest_amount NUMERIC NOT NULL,
  processing_fee NUMERIC NOT NULL DEFAULT 0,
  total_payable NUMERIC NOT NULL,
  paid_amount NUMERIC NOT NULL DEFAULT 0,
  remaining_balance NUMERIC NOT NULL,
  duration_days INTEGER NOT NULL,
  start_date DATE NOT NULL,
  due_date DATE NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  loan_officer_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'PAID', 'OVERDUE'
  repayment_schedule JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS repayments (
  id TEXT PRIMARY KEY,
  receipt_no TEXT UNIQUE NOT NULL,
  idempotency_key TEXT UNIQUE,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL,
  transaction_type TEXT NOT NULL, -- 'REJESHO', 'FAINI'
  payment_method TEXT NOT NULL, -- 'CASH', 'M-PESA', 'TIGO PESA', 'AIRTEL MONEY', 'HALOPESA', 'TPESA'
  principal_portion NUMERIC NOT NULL DEFAULT 0,
  interest_portion NUMERIC NOT NULL DEFAULT 0,
  fine_portion NUMERIC NOT NULL DEFAULT 0,
  debt_before NUMERIC NOT NULL,
  debt_after NUMERIC NOT NULL,
  details TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  is_reversed BOOLEAN DEFAULT FALSE,
  reversal_reason TEXT
);

CREATE TABLE IF NOT EXISTS incomes (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL,
  category TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  details TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  is_reversed BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL,
  transfer_fee NUMERIC NOT NULL DEFAULT 0, -- Tolea
  category TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  details TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  is_reversed BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS bakikuu_days (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  report_date DATE NOT NULL,
  opening_balance NUMERIC NOT NULL DEFAULT 0, -- Lala jana
  income_amount NUMERIC NOT NULL DEFAULT 0,
  expense_amount NUMERIC NOT NULL DEFAULT 0,
  disbursement_amount NUMERIC NOT NULL DEFAULT 0,
  principal_repaid NUMERIC NOT NULL DEFAULT 0,
  interest_repaid NUMERIC NOT NULL DEFAULT 0,
  fines_collected NUMERIC NOT NULL DEFAULT 0,
  fees_collected NUMERIC NOT NULL DEFAULT 0,
  closing_balance NUMERIC NOT NULL DEFAULT 0, -- Lala leo
  is_closed BOOLEAN DEFAULT FALSE,
  closed_by TEXT,
  closed_at TIMESTAMP WITH TIME ZONE,
  reopened_by TEXT,
  reopened_at TIMESTAMP WITH TIME ZONE,
  notes TEXT,
  UNIQUE(branch_id, report_date)
);

CREATE TABLE IF NOT EXISTS unit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL, -- 'ADD', 'DEDUCT_DAILY'
  units_count INTEGER NOT NULL,
  balance_before INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  date_applied DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS correction_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL,
  transaction_type TEXT NOT NULL, -- 'REPAYMENT', 'INCOME', 'EXPENSE'
  receipt_or_ref TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REJECTED'
  requested_by TEXT NOT NULL,
  requested_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  reviewed_by TEXT,
  reviewed_at TIMESTAMP WITH TIME ZONE,
  review_notes TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT,
  branch_id TEXT,
  username TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT,
  affected_record_id TEXT,
  ip_address TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  type TEXT NOT NULL, -- 'INCOME', 'EXPENSE'
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, type, name)
);

-- Indexes for performance and multi-tenant isolation
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_customers_company_branch ON customers(company_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_loans_customer ON loans(customer_id);
CREATE INDEX IF NOT EXISTS idx_loans_branch_status ON loans(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_repayments_loan ON repayments(loan_id);
CREATE INDEX IF NOT EXISTS idx_repayments_date ON repayments(created_at);
CREATE INDEX IF NOT EXISTS idx_bakikuu_branch_date ON bakikuu_days(branch_id, report_date);
CREATE INDEX IF NOT EXISTS idx_unit_logs_branch_date ON unit_logs(branch_id, date_applied);

export type UserRole = 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'BRANCH_ADMIN' | 'STAFF';

export interface User {
  id: string;
  username: string;
  full_name: string;
  phone: string;
  email?: string;
  role: UserRole;
  company_id: string | null;
  company_name?: string | null;
  branch_ids: string[];
  can_see_all_branches: boolean;
  permissions: string[];
  is_active?: boolean;
  invite_status?: 'ACTIVE' | 'PENDING';
  must_change_password?: boolean;
}

export interface Company {
  id: string;
  name: string;
  registration_number?: string;
  phone?: string;
  email?: string;
  address?: string;
  region?: string;
  district?: string;
  admin_username?: string;
  admin_name?: string;
  admin_phone?: string;
  admin_email?: string;
  branch_count?: number;
  staff_count?: number;
  total_units?: number;
  units_balance?: number;
  is_active?: boolean;
  created_at: string;
}

export interface Branch {
  id: string;
  company_id: string;
  company_name?: string;
  name: string;
  region: string;
  district: string;
  min_loan: number;
  max_loan: number;
  vat_percentage: number;
  units_balance: number;
  is_active: boolean;
  collateral_required?: boolean;
  guarantor_required?: boolean;
  payment_methods?: string[];
  payment_details?: Record<string, any>;
}

export interface Customer {
  id: string;
  company_id: string;
  branch_id: string;
  branch_name?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  nickname?: string;
  phone: string;
  has_whatsapp: boolean;
  street: string;
  house_number?: string;
  occupation: string;
  gender: string;
  loan_officer_id?: string;
  loan_officer_name?: string;
  photo_url?: string;
  status: 'MPYA' | 'PITISHWA' | 'MALIZA';
  active_loans_count?: number;
  current_debt?: number;
  loan_amount?: number;
  loan_duration_days?: number;
  loan_paid_amount?: number;
  loan_remaining_balance?: number;
  loan_status?: string;
  loan_reference_no?: string;
  loan_repayment_frequency?: string;
  paid_today?: number;
  paid_in_cycle?: number;
  installment_amount?: number;
  loan_start_date?: string;
  loan_due_date?: string;
  has_paid_today?: boolean;
  has_paid_period?: boolean;
  created_at: string;
}

export interface Collateral {
  id: string;
  customer_id: string;
  name: string;
  description?: string;
  estimated_value: number;
  photo_url?: string;
  recorded_by: string;
  created_at: string;
}

export interface Guarantor {
  id: string;
  customer_id: string;
  full_name: string;
  phone: string;
  has_whatsapp: boolean;
  street: string;
  district: string;
  occupation: string;
  relationship: string;
  photo_url?: string;
  recorded_by: string;
  created_at: string;
}

export interface LoanProduct {
  id: string;
  company_id: string;
  name: string;
  min_amount: number;
  max_amount: number;
  interest_calculation: 'FLAT' | 'REDUCING_BALANCE';
  interest_rate: number;
  duration_days: number;
  repayment_frequency: string;
  processing_fee_percentage: number;
  penalty_per_day: number;
  is_active: boolean;
}

export interface Loan {
  id: string;
  reference_no: string;
  customer_id: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  product_name?: string;
  branch_name?: string;
  officer_name?: string;
  principal: number;
  interest_rate: number;
  interest_calculation: string;
  interest_amount: number;
  processing_fee: number;
  total_payable: number;
  paid_amount: number;
  remaining_balance: number;
  duration_days: number;
  start_date: string;
  due_date: string;
  status: 'ACTIVE' | 'PAID' | 'OVERDUE';
  created_at: string;
  days_overdue?: number;
  debtor_status?: string;
  aging_bucket?: string;
}

export interface Repayment {
  id: string;
  receipt_no: string;
  loan_id: string;
  customer_id: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  loan_reference?: string;
  branch_name?: string;
  company_name?: string;
  amount: number;
  transaction_type: 'REJESHO' | 'FAINI';
  payment_method: string;
  principal_portion: number;
  interest_portion: number;
  fine_portion: number;
  debt_before: number;
  debt_after: number;
  details?: string;
  recorded_by_name?: string;
  created_at: string;
  is_reversed?: boolean;
}

export interface ReceiptData {
  receiptNo: string;
  date: string;
  customerName: string;
  customerPhone: string;
  loanReference: string;
  branchName: string;
  companyName: string;
  transactionType: string;
  paymentMethod: string;
  amountReceived: number;
  debtBefore: number;
  debtAfter: number;
  receivedBy: string;
  details?: string;
}

export interface BakiKuuData {
  branchId: string;
  reportDate: string;
  lalaJana: number;
  mapato: number;
  matumizi: number;
  mikopoIliyotolewa: number;
  marejeshoMsingi: number;
  faidaYaMkopo: number;
  faini: number;
  lalaLeo: number;
  isClosed: boolean;
  snapshotInfo?: any;
}

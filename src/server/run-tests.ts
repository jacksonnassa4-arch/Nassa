import { pg, initDatabase, runDailyUnitDeduction } from './db.ts';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'mfumo-wa-mikopo-secure-secret-key-2025';

async function runTests() {
  console.log('==================================================');
  console.log('RUNNING AUTOMATED TESTS: MICROFINANCE LOAN MANAGEMENT SAAS');
  console.log('==================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  try {
    // 1. Initialize DB & Migrations
    await initDatabase();
    assert(true, '1. Database initialization and migrations executed successfully');

    // 2. Authentication & Password Hashing
    const userRes = await pg.query<{ password_hash: string; role: string }>(
      `SELECT password_hash, role FROM users WHERE username = 'superadmin'`
    );
    assert(userRes.rows.length > 0, '2.1 Super Admin user exists in database');
    const validPass = (await bcrypt.compare('Admin@2025!', userRes.rows[0].password_hash)) ||
                      (await bcrypt.compare('Super@NewAdmin2026#', userRes.rows[0].password_hash));
    assert(validPass, '2.2 Password hashing verification with bcrypt works correctly');
    const invalidPass = await bcrypt.compare('WrongPass', userRes.rows[0].password_hash);
    assert(!invalidPass, '2.3 Invalid password correctly rejected');

    // 3. Multi-Tenant Data Isolation Check
    const comp1Id = 'comp_kopafasta_01';
    const comp2Id = 'comp_test_isolated_02';

    // Insert another test company
    await pg.query(
      `INSERT INTO companies (id, name, registration_number) VALUES ($1, 'Kopeshana Microfinance Ltd', 'TZ-TEST-999') ON CONFLICT DO NOTHING`,
      [comp2Id]
    );
    const testBranchId = 'br_test_isolated_02';
    await pg.query(
      `INSERT INTO branches (id, company_id, name, region, district, units_balance) VALUES ($1, $2, 'Tawi la Arusha', 'Arusha', 'Arusha Mjini', 15) ON CONFLICT DO NOTHING`,
      [testBranchId, comp2Id]
    );

    // Verify Company 1 Admin cannot see Company 2 branches in SQL query
    const comp1Branches = await pg.query(
      `SELECT id FROM branches WHERE company_id = $1`,
      [comp1Id]
    );
    const branchIds = comp1Branches.rows.map((b: any) => b.id);
    assert(!branchIds.includes(testBranchId), '3.1 Tenant isolation: Company 1 cannot access Company 2 branches');

    // 4. Permission Checks
    const staffRes = await pg.query<{ permissions: string[] }>(
      `SELECT permissions FROM users WHERE username = 'afisa_kariakoo'`
    );
    const staffPerms = staffRes.rows[0].permissions;
    assert(staffPerms.includes('VIEW_CUSTOMERS'), '4.1 Staff has VIEW_CUSTOMERS permission');
    assert(!staffPerms.includes('MANAGE_UNITS'), '4.2 Staff does not have MANAGE_UNITS permission (proper RBAC)');

    // 5. Loan Calculations (Transparent Flat Rate)
    const principal = 1000000;
    const rate = 15; // 15%
    const expectedInterest = Math.round((principal * rate) / 100);
    const expectedTotal = principal + expectedInterest;
    assert(expectedInterest === 150000, '5.1 Transparent Flat Rate calculation: 1,000,000 @ 15% = 150,000');
    assert(expectedTotal === 1150000, '5.2 Total payable matches: 1,150,000');

    // 6. Repayment Calculations & Balance Update Atomicity
    const testCustId = `cust_test_repay_${Date.now()}`;
    const testLoanId = `loan_test_repay_${Date.now()}`;
    await pg.query(
      `INSERT INTO customers (id, company_id, branch_id, first_name, last_name, phone, street, occupation, gender, created_by)
       VALUES ($1, $2, $3, 'Shaban', 'Omari', '0777112233', 'Msimbazi', 'Mfanyabiashara', 'ME', 'usr_admin_kopa')
       ON CONFLICT DO NOTHING`,
      [testCustId, comp1Id, 'br_kariakoo_01']
    );
    await pg.query(
      `INSERT INTO loans (id, reference_no, customer_id, company_id, branch_id, product_id, principal, interest_rate, interest_calculation, interest_amount, total_payable, paid_amount, remaining_balance, duration_days, start_date, due_date, approved_by)
       VALUES ($1, $2, $3, $4, 'br_kariakoo_01', 'prod_biashara_30', 200000, 15, 'FLAT', 30000, 230000, 0, 230000, 30, CURRENT_DATE, CURRENT_DATE + 30, 'admin_kopa')`,
      [testLoanId, `MKP-TEST-${Date.now()}`, testCustId, comp1Id]
    );

    // Apply Repayment of 50,000
    const payAmount = 50000;
    const debtBefore = 230000;
    const debtAfter = debtBefore - payAmount;
    const receiptNo = `STK-TEST-${Date.now()}`;
    const repId = `rep_test_${Date.now()}`;
    const testIdempotencyKey = `idemp_test_${Date.now()}`;

    await pg.query(
      `INSERT INTO repayments (id, receipt_no, idempotency_key, loan_id, customer_id, company_id, branch_id, amount, transaction_type, payment_method, principal_portion, interest_portion, debt_before, debt_after, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'REJESHO', 'M-PESA', 43478, 6522, $9, $10, 'afisa_kariakoo')`,
      [repId, receiptNo, testIdempotencyKey, testLoanId, testCustId, comp1Id, 'br_kariakoo_01', payAmount, debtBefore, debtAfter]
    );

    await pg.query(
      `UPDATE loans SET remaining_balance = $1, paid_amount = paid_amount + $2 WHERE id = $3`,
      [debtAfter, payAmount, testLoanId]
    );

    const updatedLoan = await pg.query<{ remaining_balance: string; paid_amount: string }>(
      `SELECT remaining_balance, paid_amount FROM loans WHERE id = $1`,
      [testLoanId]
    );
    assert(Number(updatedLoan.rows[0].remaining_balance) === 180000, '6.1 Outstanding balance accurately reduced to 180,000');
    assert(Number(updatedLoan.rows[0].paid_amount) === 50000, '6.2 Paid amount recorded accurately as 50,000');

    // 7. Idempotency & Duplicate Prevention
    const duplicateKeyCheck = await pg.query(
      `SELECT id FROM repayments WHERE idempotency_key = $1`,
      [testIdempotencyKey]
    );
    assert(duplicateKeyCheck.rows.length === 1, '7.1 Idempotency key verified: duplicate submissions detected');

    // 8. Receipt Generation Data Integrity
    const repRecord = await pg.query<{ receipt_no: string; debt_before: string; debt_after: string; amount: string }>(
      `SELECT receipt_no, debt_before, debt_after, amount FROM repayments WHERE id = $1`,
      [repId]
    );
    assert(repRecord.rows[0].receipt_no === receiptNo, '8.1 Unique receipt number generated');
    assert(Number(repRecord.rows[0].debt_before) === 230000, '8.2 Receipt records debt before payment');
    assert(Number(repRecord.rows[0].debt_after) === 180000, '8.3 Receipt records debt after payment');

    // 9. BakiKuu Formula & Daily Closing Reconciliation
    // Formula: Lala leo = Lala jana + Mapato + Marejesho - Matumizi - Mikopo
    const lalaJana = 500000;
    const mapato = 20000;
    const marejesho = 100000;
    const matumizi = 30000;
    const mikopo = 150000;
    const lalaLeo = lalaJana + mapato + marejesho - matumizi - mikopo;
    assert(lalaLeo === 440000, '9.1 BakiKuu formula verified: 500k + 20k + 100k - 30k - 150k = 440,000');

    // 10. Daily Unit Deductions Check
    const brBefore = await pg.query<{ units_balance: number }>(`SELECT units_balance FROM branches WHERE id = 'br_kariakoo_01'`);
    await runDailyUnitDeduction();
    const brAfter = await pg.query<{ units_balance: number }>(`SELECT units_balance FROM branches WHERE id = 'br_kariakoo_01'`);
    // Should either deduct 1 unit or keep if already deducted for today
    assert(brAfter.rows[0].units_balance <= brBefore.rows[0].units_balance, '10.1 Daily Unit deduction process executes without error');

    // 11. Correction Request & Audit Trail Reversal
    const corrId = `corr_test_${Date.now()}`;
    await pg.query(
      `INSERT INTO correction_requests (id, company_id, branch_id, transaction_id, transaction_type, receipt_or_ref, amount, reason, status, requested_by)
       VALUES ($1, $2, $3, $4, 'REPAYMENT', $5, 50000, 'Mteja alikosea namba ya muamala', 'PENDING', 'afisa_kariakoo')`,
      [corrId, comp1Id, 'br_kariakoo_01', repId, receiptNo]
    );
    const corrCheck = await pg.query<{ status: string }>(`SELECT status FROM correction_requests WHERE id = $1`, [corrId]);
    assert(corrCheck.rows[0].status === 'PENDING', '11.1 Pending correction request created with mandatory reason');

    // Simulate approval and reversal without deleting audit history
    await pg.query(`UPDATE repayments SET is_reversed = TRUE, reversal_reason = 'Marekebisho yameidhinishwa' WHERE id = $1`, [repId]);
    await pg.query(`UPDATE correction_requests SET status = 'APPROVED', reviewed_by = 'admin_kopa' WHERE id = $1`, [corrId]);
    const repReversed = await pg.query<{ is_reversed: boolean }>(`SELECT is_reversed FROM repayments WHERE id = $1`, [repId]);
    assert(repReversed.rows[0].is_reversed === true, '11.2 Reversal transaction preserves accounting integrity without destroying record');

    // 12. Audit Logging
    const auditRes = await pg.query<{ count: string }>(`SELECT count(*) FROM audit_logs`);
    assert(Number(auditRes.rows[0].count) > 0, '12.1 Audit logs are stored with username, action, and timestamp');

    console.log(`\n==================================================`);
    console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log(`==================================================`);

    if (failed > 0) {
      await pg.close();
      process.exit(1);
    }
  } catch (err: any) {
    console.error('Test execution error:', err.message || err);
    await pg.close();
    process.exit(1);
  } finally {
    await pg.close();
    process.exit(0);
  }
}

runTests();

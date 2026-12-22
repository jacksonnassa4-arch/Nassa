# Security Specification — Microfinance SaaS (Firestore)

## 1. Data Invariants
1. **Verified Identity Gate**: Every read and write operation (except the public health-check sentinel `test/connection`) requires an authenticated Firebase user with `request.auth.token.email_verified == true`.
2. **No Self-Assigned Roles / Privilege Escalation**:
   - Only the bootstrapped Super Admin (`jacksonnassa4@gmail.com` with `email_verified == true`) or UIDs present in `/admins/{uid}` possess `SUPER_ADMIN` privileges.
   - No user may create or update `/admins/{uid}` unless already a verified Super Admin.
   - No user may self-create `/users/{uid}` with `SUPER_ADMIN`, `COMPANY_ADMIN`, or arbitrary `companyId` / `branchIds` / `permissions` unless matching an active admin-issued `/staffInvites/{inviteId}` bound to `request.auth.token.email`.
3. **Strict Multi-Tenant Company & Branch Isolation**:
   - Every operational record (`branches`, `loanProducts`, `customers`, `collaterals`, `guarantors`, `loans`, `repayments`, `incomes`, `expenses`, `categories`, `bakikuuDays`, `unitLogs`, `correctionRequests`) MUST contain valid `companyId` (and `branchId` for branch-scoped records).
   - Non-SuperAdmin users can ONLY read, list, create, or update records belonging to their active user profile's `companyId` (`isActive == true`), and where branch-restricted (`role != 'COMPANY_ADMIN' && !canSeeAllBranches`), ONLY within `branchId in userDoc().branchIds`.
4. **Immutable Ownership & Temporal Integrity**:
   - `companyId`, `branchId`, `customerId`, `loanId`, `createdBy`, and `createdAt` are immutable once created (`incoming().field == existing().field`).
   - `createdAt` on create and `updatedAt` on update MUST equal `request.time`.
5. **PII Isolation**:
   - User email and phone are strictly isolated in `/users/{userId}/private/{infoId}`, readable only by the owner, a Super Admin, or the owning Company Admin.
6. **Zero Shadow Fields & Bounded Sizes**:
   - Every write executes standalone `isValid[Entity](incoming())` checking `keys().hasAll(...)` and `keys().hasOnly(...)`, exact primitive types, regex ID validation (`^[a-zA-Z0-9_\-]+$`, max 128 chars), string `.size()` limits, and array size bounds.
   - Every `update` explicitly constrains mutable keys using `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
7. **Immutable Audit Trail & Terminal Locking**:
   - `auditLogs` and `unitLogs` are append-only (updates and deletes forbidden).
   - `correctionRequests` cannot be modified once `status` reaches `'APPROVED'` or `'REJECTED'`.

---

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Write**: Any write to `customers/cust_1` with `request.auth == null`.
2. **Email Spoof Attack**: Write to `companies/comp_1` with `request.auth.token.email == 'jacksonnassa4@gmail.com'` and `email_verified == false`.
3. **Self-Assigned Super Admin**: Authenticated regular user attempts `create` on `/users/$(uid)` with `role: 'SUPER_ADMIN'` and no verified invite.
4. **Privilege Escalation via Own Profile Update**: Regular `STAFF` user updates `/users/$(uid)` changing `role` to `'COMPANY_ADMIN'` or appending `'APPROVE_LOANS'` to `permissions`.
5. **Cross-Company Read/List**: Staff of `comp_A` executes `list` on `/customers` querying `where('companyId', '==', 'comp_B')`.
6. **Cross-Branch Customer Injection**: Branch-restricted staff assigned only to `br_1` attempts `create` on `/customers/cust_x` with `branchId: 'br_2'`.
7. **Shadow Field Injection ("Ghost Field")**: Valid branch staff creates `/customers/cust_x` including all required fields plus `"isVerified": true` or `"creditOverride": 999999`.
8. **ID Poisoning / 1MB Resource Exhaustion**: Client attempts `create` on `/customers/../../../etc/passwd` or with a 200-character document ID or invalid characters (`$`, `.`).
9. **Client Timestamp Forgery**: Valid user creates `/repayments/rep_1` setting `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **PII Blanket Access**: Regular `STAFF` user A attempts `get` on `/users/{staffB}/private/info`.
11. **Terminal State Bypass on CorrectionRequest**: Staff attempts `update` on `/correctionRequests/corr_1` when `existing().status == 'APPROVED'`, changing `status` back to `'PENDING'`.
12. **Audit Log Tampering / Deletion**: Any user (even Super Admin or Company Admin) attempts `update` or `delete` on `/auditLogs/log_1`.

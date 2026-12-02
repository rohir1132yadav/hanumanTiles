# Hanuman Tiles ERP — Admin Panel

The ERP is the staff-only back office for Hanuman Tiles. It is built in 10 phases.

* **Phase 1:** login, Super Admin setup, roles & permissions, user management, dashboard, audit logs.
* **Phase 2:** product catalog (categories, brands, products, variants), the **approval engine** and the Approval Center.
* **Phase 3:** branches, warehouses (rack/bin locations), stock by batch & shade, adjustments, transfers, physical counts, branch-level security.
* **Phase 4:** suppliers & supplier ledger, purchase requests, quotations & comparison, purchase orders, goods receipt (GRN) with landed cost, supplier bills with 3-way match, payments, returns, payables.
* **Phase 5:** customers (CRM), POS, sales invoices, quotations, receipts & advances, sales returns/refunds, discount & shade & credit controls, commission, tile calculator, GST invoice printing.
* **Phase 10:** notification bell & reminders, private document library with expiry alerts, system settings (company profile on printouts, security, notifications), two-factor login with recovery codes, database backups & restore, approvals for new staff logins / access changes / deletions.
* **Phase 9:** report hub (29 reports: sales, GST, purchases, stock, money, deliveries, people, approvals, master lists) with filters, charts, totals, CSV export and print; approval response-time targets & overdue flags, bulk approve/reject, out-of-office delegation.
* **Phase 8:** employees (salary approval, ERP login link), attendance register + self check-in/out, holidays, leave with balances, salary advances, payroll (prorated, overtime, sales commission, PF/ESI/PT/TDS, advance recovery) with approval, posting to the books, salary & statutory payments, payslips, "My HR" self service.
* **Phase 7:** double-entry books filled automatically (sales, receipts, returns, supplier bills & payments, stock value), chart of accounts, cash & bank accounts, transfers, manual journals with approval, expenses & staff claims with bill photos and GST input credit, lock date, trial balance, P&L, balance sheet, GST summary, ledgers, day book.
* **Phase 6:** sales orders that reserve exact lots, delivery planning, loading, dispatch with an invoice per trip, WhatsApp delivery code, proof of delivery (photos), refusals → automatic returns, vehicles / drivers / transporters with document expiry alerts, Driver role, delivery challan, pending-deliveries report.

---

## 1. How the pieces fit together

```
hanumanTiles/
├── frontend/      Customer website (React)        → served at  /
├── admin/         ERP admin panel (React)  ← here  → served at  /erp
└── backend/       One Express + MongoDB server for both
    ├── models/    Shared data models (User, Tile, Sale, Purchase, Customer)
    ├── routes/    Website APIs   → /api/user, /api/products
    └── erp/       ERP APIs       → /api/erp/...
```

* The website and the ERP share **one database**. Products, sales and stock entered in the ERP
  are the same records the website shows.
* Website customers and ERP staff live in the same `users` collection. Only users with
  `isStaff: true` or `isSuperAdmin: true` can sign in to the ERP. A website login cannot open the ERP.

### Request flow

```
Browser (/erp)  →  api/client.js adds "Authorization: Bearer <token>"
                →  backend /api/erp/...
                →  erpAuth          (is the token valid? re-loads the user from the DB)
                →  requirePermission("users.create")   (does the role allow it?)
                →  controller       (does the work, writes an audit log)
```

Because the user is re-loaded on **every** request, suspending a user or changing their role
takes effect on their very next click.

---

## 2. Roles and permissions

* A **permission** is `module.action`, e.g. `products.create`, `approvals.approve`.
  The full list is in [`backend/erp/permissions.js`](../backend/erp/permissions.js).
* A **role** is a named list of permissions (stored in the `roles` collection).
* **Super Admin** is not a role. It is a flag on the user (`isSuperAdmin`) that passes every check.
* 14 default roles are created automatically the first time the server connects to MongoDB:
  Main Admin, Branch Admin, Store Manager, Inventory Manager, Purchase Manager, Sales Manager,
  Accountant, Cashier, Warehouse Manager, Delivery Manager, HR Manager, Sales Executive,
  Customer Support, Viewer / Auditor.
  The Super Admin can change their permissions or create custom roles at **Roles & Permissions**.

> Hiding a button in the UI is only for convenience. The backend checks the permission again
> on every request, so a user cannot get around it by calling the API directly.

### Adding a permission for a new module (later phases)

1. Add the module to `MODULES` in `backend/erp/permissions.js`.
2. Protect its routes with `can("module.action")` in `backend/erp/routes.js`.
3. Add it to the sidebar in `admin/src/config/navigation.js` with the same permission.

---

## 2b. The approval engine (Phase 2)

File: [`backend/erp/services/approvalEngine.js`](../backend/erp/services/approvalEngine.js)

```
Product Manager edits the price of a live product
        │
        ▼
products.controller ── checkApproval("product.price_change", user)
        │                 └─ reads the ApprovalRule set by the Super Admin
        │
        ├─ not needed (rule off, or Super Admin) → change applied now, logged
        │
        └─ needed → submitApproval(...)  → ApprovalRequest APR-2026-00012
                     product.pendingAction = "update"
                     (the live product keeps its OLD price)
                              │
            Approver opens Approval Center → Approve / Reject / Request changes / Forward / Comment
                              │
                   last level approved
                              │
                              ▼
        engine calls the product handler ── applies the new price,
        in ONE database transaction           writes revision + price history
```

**Rules** (Approval Center → Approval rules, Super Admin only), one per request type:

* *Requires approval* on/off.
* *Super Admin skips approval*: the Super Admin's own actions apply directly.
* *Allow self-approval*: off by default; nobody approves their own request.
* Up to **5 levels**. Each level lists the roles that may approve it (none = Super Admin only).
  For money requests (later phases), a level can apply only from a minimum amount,
  e.g. *Level 2: Super Admin, only from ₹1,00,000*.
* A request copies the rule's levels when it is submitted, so changing a rule never changes
  requests already in progress.

**Who may decide a step:** the Super Admin always; otherwise a user with `approvals.approve`
whose role is on the current level, or the person the request was forwarded to.

**Safety:** two approvers clicking at the same moment → only one succeeds (optimistic concurrency).
Approving and applying the change happen in one transaction, so it is all-or-nothing.

### How a later phase plugs in

```js
// 1. add the type to backend/erp/approvalTypes.js (already listed for every phase)
// 2. in the module's service:
registerApprovalHandler("inventory.adjustment", {
  async onApproved({ approval, actor, session }) { /* apply the stock change */ },
  async onRejected({ approval, session }) { /* clean up */ },
});
// 3. in the controller:
const check = await checkApproval("inventory.adjustment", request.erpUser);
if (check.needed) await submitApproval({ request, rule: check.rule, type: "inventory.adjustment", amount, ... });
```

## 2c. Products (Phase 2)

* **Statuses:** draft → pending approval → active / rejected / changes requested; active ⇄ inactive; deleted = archived (restorable by Super Admin).
* **One open request per product.** While a request is pending, the product cannot be edited or deleted.
* **Edits to a live product** are stored in the request; the website keeps showing the old values until approved.
* **SKU** is generated as `CATEGORY-BRAND-00001` when left empty. Category and brand codes never change.
* **Tiles:** sq ft and sq m per box are calculated from size × tiles per box.
  **Batch, shade, calibration, slab/bundle/lot numbers** belong to stock and arrive in Phase 3 (Inventory).
* **History:** every version (including rejected ones) is in *Revision history*; every price in *Price history*. Both are permanent.
* **Website:** active, approved products with *Show on website* appear in `GET /api/products` (marked `source: "erp"`).
* **Import website tiles** (Super Admin, Products page) copies the old tile list into the catalog once.

## 2d. Inventory (Phase 3)

### The key idea: a lot

A **lot** (`StockLot`) is one pile of identical stock:

```text
product × warehouse × batch × shade × calibration × lot/bundle/slab no. × rack location × condition (good / damaged)
```

* Two boxes of the same tile with **different shades are always different lots**. Nothing ever merges them;
  every "stock out" (adjustment, transfer, and later sales) must pick the exact lot.
* Quantities are in the product's **stock unit** (`units.base`). Boxes, pieces, slabs, sets and cartons must be whole numbers.
* Each lot has **on hand**, **reserved** (promised to an open transfer) and **available = on hand − reserved**.
* Each lot keeps a **weighted average cost**, used for stock valuation.

### Every change is a movement

[`stockService.postMovement`](../backend/erp/services/stockService.js) is the only code that changes quantities. It
refuses to go below available stock (unless the warehouse allows negative stock) and writes a permanent
`StockMovement` with balance after, value, document number, who did it and who approved it.

### Documents

| Document | Flow | Approval type |
|---|---|---|
| Adjustment `ADJ-…` | opening / increase / decrease / damage (good → damaged, same batch & shade) / write-off / count | `inventory.adjustment` (amount = stock value) |
| Transfer `TRF-…` | create (stock **reserved**) → approve → **dispatch** by sending branch (stock leaves) → **receive** by receiving branch (good / damaged / missing) | `inventory.transfer` |
| Stock count `CNT-…` | snapshot → staff enter counted quantities (+ found items) → submit → differences become a `count` adjustment | via the adjustment |
| New branch / warehouse | created as *pending approval* until approved | `branch.create`, `warehouse.create` |

If stock changed while a request waited (e.g. some boxes were sold), approval fails with a clear message
instead of producing negative stock.

### Branch security

* Each staff user has **assigned branches** (User Management).
* Users whose role has `branches.access_all` (and the Super Admin) see everything; everyone else sees only
  their branches' warehouses, stock, documents **and approval requests**.
* A transfer is dispatched by the sending branch and received by the receiving branch.

### Moving the website's old stock

1. Products → **Import website tiles** (Phase 2).
2. Inventory → **Move website stock** → choose a warehouse. Each tile's pieces become opening stock and the old tile
   record is switched off; the website then shows the ERP product with ERP stock.

## 2e. Buying (Phase 4)

```text
Purchase request (PR) ─► Purchase Manager ─► Super Admin          (rule "purchase.request", 2 levels by default)
      │
      ▼
Supplier quotations ─► comparison (lowest price per product, best complete total incl. freight)
      │
      ▼
Purchase order (PO) ─► approval ("purchase.order", amount = grand total; credit-limit warning shown)
      │
      ▼
Goods receipt (GRN) ─► accepted / rejected (quality check), batch & shade & rack,
      │                 actual freight/loading → landed cost ─► stock up ("purchase_in")
      ▼
Supplier bill ─► 3-way match: billed qty ≤ received − already billed; price above PO is flagged
      │          ─► supplier ledger: credit (we owe more)
      ▼
Payment ─► approval ("supplier.payment") ─► bills marked paid (oldest first or chosen) ─► ledger debit
Return  ─► approval ("purchase.return")  ─► stock out ("purchase_return_out") + debit note on the ledger
```

* **Supplier ledger** (`SupplierLedger`) is permanent: opening balance, bills (credit), payments,
  returns and cancellations (debit). *We owe* = credits − debits. The statement shows a running balance.
* **GST:** supplier state = branch state → CGST + SGST (half each); different state → IGST.
  Charges (freight etc.) are added without tax.
* **Landed cost:** actual GRN charges are spread over accepted items by value. GST is not part of stock
  cost (input tax credit).
* **Quantities** on requests, orders, receipts and bills are in the product's stock unit; prices are per stock unit.
* A payment approved later re-checks every bill: if a bill was meanwhile paid by another payment, the approval
  fails safely instead of overpaying.
* Product purchase prices are **not** changed by receipts (price changes need product approval).
  The supplier's catalog keeps the last purchase price and lead time.
* New permissions: `purchases.request` (raise requests only) and `purchases.receive` (record GRNs).
  Payments need `accounting.create`.

## 2f. Selling (Phase 5)

```text
POS / invoice ─► each line from ONE exact lot (batch + shade) ─► stock out ("sale_out")
     │
     ├─ discount above the product's max %, or price below minimum ─► "sales.discount" approval (stock held)
     ├─ same product from 2+ shades ─► needs a tick + a manager (sales.approve); flagged on the invoice
     ├─ walk-in ─► must pay in full │ registered customer ─► credit only within the approved credit limit
     ▼
Customer ledger (debit = owes more) ◄── receipts (oldest invoice first; extra = advance) ◄── returns (credit note)
```

* **Prices per stock unit.** Products can be priced per sq ft but counted in boxes; `services/pricing.js`
  converts with the tile's sq ft per box (or a stone slab's size). ₹50/sq ft × 15.5 sq ft = ₹775 per box.
* **Price levels:** dealer/distributor → dealer price; contractor/builder/construction company → wholesale; others → retail.
  Only a manager (`sales.approve`) can override a customer's level.
* **Credit limit** changes go through the `customer.credit_limit` approval. Limit 0 = no credit.
* **Invoices, receipts and credit notes** are numbered per financial year: `INV/26-27/00001`.
  Totals round to the rupee; GST is CGST+SGST or IGST from the customer's billing state; HSN codes print.
* **Returns:** good stock back into the same batch/shade, damaged into the damaged lot. The credit note first
  reduces the invoice balance; the rest becomes advance or is refunded (`sales.refund` approval when money is paid out).
  Walk-in returns are always refunded.
* **Cancelling an invoice** (`sales.approve`) puts stock back into the same lots; money already paid becomes advance.
* **Commission** = salesperson's % (User Management) of taxable value, reduced proportionally by returns.
* **Tile calculator** (POS): room size or area + wastage % → boxes, always rounded up.
* **CRM:** activity log (notes, calls, visits, follow-ups, complaints, feedback), follow-ups due, receivables with WhatsApp reminders.
* Counter sales hand over the goods with the invoice; booked orders go through Phase 6 deliveries.

## 2g. Orders & deliveries (Phase 6)

```text
Sales order SO/26-27/00001 ─► exact batch & shade per line, stock RESERVED (POS can't sell it)
   │   discount over limit → "sales.discount" approval (same rule as invoices), stock held meanwhile
   │   credit: owes now + other open orders + this order ≤ credit limit (an advance counts)
   ▼
Delivery DLV/26-27/00001: planned ─► loaded ─► dispatched ─► delivered / part refused / failed
                              │           │              └─ POD: received by, photos, customer's 4-digit code
                              │           │                 refused / failed goods → sales return (approval rules)
                              │           └─ TAX INVOICE for exactly this trip (reserved → sold), advance used,
                              │              4-digit code created → manager sends it on WhatsApp
                              └─ vehicle & driver checked: expired insurance / fitness / permit / PUC / licence blocks dispatch
Order status follows the trips: confirmed → delivery planned → in transit → part delivered → delivered
```

* **One invoice per truck.** Orders often go in several loads, so each dispatch bills what is on that truck
  (plus that trip's delivery / loading charge). Invoices made this way cannot be cancelled; use a return.
* **Close vs cancel.** Cancel = nothing sent yet (all stock released). Close = part sent, customer doesn't want
  the rest (unsent stock released). Cancelling a planned trip keeps the goods reserved for the order.
* **Customer code.** Only people with `deliveries.create` see it. The driver gets it from the customer at the door.
  Proof needs the code **or** at least one photo.
* **Driver role** (`deliveries.view`, `deliveries.edit`): link the user to a Driver record (Fleet → Drivers) and
  they see only their own trips, can load, dispatch and record delivery from a phone (camera opens directly).
* **Fleet alerts:** anything expiring within 30 days shows on Fleet, Deliveries and the dashboard.

## 2h. Accounting & expenses (Phase 7)

Every business event already passes through one of three permanent ledgers. Each one now also writes a
balanced double-entry journal **in the same transaction**, so the books can never disagree with the
customer, supplier or stock records:

| Where | Event | Journal |
|---|---|---|
| customer ledger | sale (incl. walk-in / POS / order dispatch) | Dr Customers · Cr Sales, Output CGST/SGST/IGST, Delivery charges, ± Round off |
| | receipt / refund | Dr Cash or Bank (by payment method) · Cr Customers (refund: the other way) |
| | credit note | Dr Sales returns + Output GST · Cr Customers |
| supplier ledger | bill | Dr Goods-received-bill-pending + Input GST · Cr Suppliers |
| | payment / debit note | Dr Suppliers · Cr Bank / Cr Input GST + Purchase price difference |
| stock movements | sale / return / cancel | Cost of goods sold ↔ Stock |
| | GRN | Dr Stock · Cr Goods-received-bill-pending (landed cost) |
| | opening, adjustments, counts, write-offs, transfers | Opening balance equity / Stock gain-loss / Stock in transit |
| cancellations | invoice, receipt, bill, expense, journal | a **reversal** journal (entries are never edited or deleted) |

* **Chart of accounts** is seeded (Cash, Bank, Customers, Stock, GST, Sales, COGS, expense heads…). Accounts marked
  **AUTO** (Customers, Suppliers, Stock, Sales, COGS…) are fed only by documents: manual journals cannot touch them.
* **Payment accounts:** Settings maps each method (cash, UPI, card, bank transfer, cheque) to a cash/bank account.
* **Expenses (`EXP/26-27/00001`):** any staff member can file a claim ("I paid") with a bill photo; managers can also pay
  from a business account. `expense.claim` approval (amount based). GST is claimed as input credit only with the
  vendor's GSTIN. Approved claims sit in *Staff reimbursements payable* until the accountant reimburses them.
  Staff without `expenses.edit` / `accounting.view` see only their own expenses.
* **Cash can't go negative** for expenses, reimbursements and transfers ("Only ₹X in Cash in hand").
* **Manual journals (`MJ/…`)** need balanced lines and the `finance.adjustment` approval; posted ones are reversed, never edited.
* **Lock date:** after closing a month, `accounting.approve` locks it — no backdated receipts, journals or expenses.
* **History sync:** on first start (and from Settings → Sync) everything recorded before Phase 7 is posted. Safe to repeat.
* **Reports:** Profit & loss (by branch), Balance sheet, Trial balance, GST summary by month, any account's ledger
  (also per customer/supplier/staff), Day book, Expense report. All export to CSV and print.

## 2i. HR & payroll (Phase 8)

```text
Employee EMP00001 ─ salary structure → "hr.salary_change" approval (also for new joiners); history kept
Attendance ─ daily register (mark only exceptions: unmarked working day = present) or self check-in/out
           ─ late after the shift start, overtime after the working hours (half-hour steps)
Leave LV/… ─ staff apply in My HR → HR approves (hr.approve, never your own) → attendance filled; yearly quotas
Advance ADV/… ─ HR requests → accounts pays (Dr Employee advances / Cr Bank) → recovered monthly in payroll
Payroll PAY-… (branch × finished month) ─ calculate → adjust bonus/deduction (with reason) → "hr.payroll" approval
   → books: Dr Salaries + Commission + Employer PF/ESI · Cr Salaries payable (per employee), PF/ESI/PT/TDS payable, Advances
   → pay all or selected employees (Dr Salaries payable · Cr Bank) → payslips
```

* **Paid days (monthly staff)** = present + ½ × half days + paid leave + holidays + week offs (+ unmarked days).
  Pay = structure × paid days ÷ days in month. **Daily wage** = days actually worked × rate.
* **Statutory:** PF 12% of basic (capped at ₹15,000 wages) employee + employer; ESI 0.75% / 3.25% when monthly gross ≤ ₹21,000
  (not on bonus); professional tax and TDS fixed per employee. All rates are in HR settings.
* **Sales commission** from Phase 5 invoices (salesperson = the employee's ERP login) is paid in that month's payroll.
* **Locks:** once a payroll is submitted, that month's attendance and leave are locked; if the approver sends it back they open
  again (recalculate keeps bonuses). An approved payroll is final; corrections go into next month.
* **Privacy:** salaries and bank details only for `hr.view`; Aadhaar stored as last 4 digits; employees see only their own payslips.
* **Money** is paid out only by accounting (`accounting.create`): advances, salaries and PF/ESI/PT/TDS challans.

## 2j. Reports & Approval Center polish (Phase 9)

**Reports** (`/reports`): one engine (`backend/erp/services/reportsService.js`), one viewer screen. Each report declares its
filters, columns (text/number/qty/money/percent/date), totals, an optional chart and row links back to the record.

| Group | Reports |
|---|---|
| Sales | Sales register (B2B/B2C, channel), by product (margin), by category, by brand, by customer, monthly trend |
| GST | HSN summary (GSTR-1), credit note register, GST summary (3B) → books |
| Purchases | Purchase register, purchases by supplier |
| Stock | Valuation, ageing (0-30/31-90/91-180/180+), slow & dead stock, reorder list, movement summary |
| Money | Receivables ageing, payables ageing, P&L, balance sheet, expenses |
| Deliveries | Driver/vehicle performance (on-time %, code-verified %, failures, refusals), pending deliveries |
| People | Attendance summary, payroll register |
| Approvals | Turnaround by type, approver activity (incl. delegate decisions) |
| Master lists | Customer list (with balance), product price list (with free stock) |

* Access = `reports.view` **and** the report's module permission (e.g. payroll register needs `hr.edit` or `accounting.view`).
  Branch-limited users only see their branches. **CSV export** needs `reports.export` and is written to the audit log.
* Pin favourite reports (kept in the browser); filters are in the URL, so a report link can be shared.

**Approval Center:**
* **Response-time target** per rule (`slaHours`, default 24, 0 = none), counted from when the current level started.
  Late requests are marked **Overdue** (filter, dashboard card, summary counts).
* **Bulk approve / reject** from "Awaiting me" (max 50; rejection needs a reason). Each request is still checked and applied
  by its own module; failures are reported one by one.
* **Out of office** (`/approvals/delegations`): an approver hands their approvals to a colleague for up to 90 days.
  Decisions are recorded "on behalf of". The delegate can never approve their own request or the delegator's; a Super Admin's
  delegate only gets Super-Admin-only steps.
* Fixes: payroll/salary visibility tightened to `hr.edit` / `accounting.view` (attendance markers no longer see pay);
  expense claims with bill photos now reach approval correctly.

## 2k. Notifications, documents, settings, 2FA, backups (Phase 10)

* **Notifications** (bell, `/notifications`): approval waiting / decided / forwarded, leave request & decision, delivery assigned
  to a driver, payslip ready, expense reimbursed. **Hourly reminders**: overdue approvals, vehicle papers & licences, expiring
  documents, daily low-stock digest — each reminder once (dedupe key). Optional e-mail copy for approvals (needs `RESEND_API`).
* **Documents** (`/documents`, and a Documents panel on employees, customers, suppliers): PDF/images/office files up to 10 MB,
  stored in `backend/private/documents` (never public), opened only through the API, every opening audit-logged, expiry reminders.
  Deleting needs the `data.delete` approval.
* **System settings** (`/settings`): company profile (name, GSTIN, address, logo, bank, invoice terms) used on every printout;
  security (2FA policy, minimum password length, session hours); notification options; backups.
* **Two-factor login** (Profile → Security): authenticator-app codes (RFC 6238, no outside service), secret stored encrypted,
  10 one-time recovery codes, 5 wrong codes → 15-minute lock. Can be made compulsory for Super Admins or for everyone
  (users without it can only set it up). The Super Admin can reset a lost phone.
* **Backups** (Super Admin): gzip file of every collection with a SHA-256 checksum in `backend/private/backups`
  (`BACKUP_DIR`), automatic daily backup at a set hour keeping the newest N, download, upload, and **restore** (type the file name;
  a safety backup is taken first; audit logs are never overwritten; everyone is logged out).
  ⚠ On Render the disk is temporary unless a persistent disk is attached — download backups.
* **New approvals:** `user.create` (a new staff login stays inactive until approved), `user.permission_change` (role / branch
  changes), `data.delete` (deleting a staff login or a document). The Super Admin's own actions apply directly.

## 3. Security built in

| Feature | Where |
|---|---|
| One-time Super Admin setup protected by `ERP_SETUP_KEY` | `erp/controllers/auth.controller.js` → `runSetup` |
| Passwords hashed with bcrypt, min 8 chars with letters + numbers | `validatePassword` |
| 5 wrong passwords → account locked for 15 minutes | `login` |
| Every login and failed login recorded (login history) | audit log `auth.login`, `auth.login_failed` |
| "Log out of all devices" and automatic sign-out after password change / suspension | `tokenVersion` on the user |
| Sessions expire after 12 hours | `erpAuth.js` |
| Users cannot suspend, delete or change the role of their own account | `users.controller.js` |
| Only a Super Admin can manage a Super Admin; the last Super Admin cannot be deleted | `users.controller.js` |
| Staff accounts are soft-deleted (kept for the audit trail) | `deletedAt` on the user |
| Audit logs cannot be updated or deleted, even from code | hooks in `erp/models/auditLog.model.js` |

---

## 4. Running it on your computer

You need the backend running (port 5000) and the admin app (port 5174).

```bash
# Terminal 1 — backend
cd backend
npm install
npm run dev

# Terminal 2 — admin panel
cd admin
npm install
npm run dev
```

Open **http://localhost:5174/erp/**

### First-time setup

1. Make sure `backend/.env` has `ERP_SETUP_KEY=...` (it was generated for you).
2. Open `/erp` → you are sent to **First-time setup**.
3. Enter the setup key, your name, email and password → **Create Super Admin**.
   * If your email already has a website account, type that account's current password —
     the account is upgraded instead of duplicated.
4. Sign in. Setup is now closed for good.
5. Go to **User Management → Add user** to create staff accounts and give each one a role.

---

## 5. Deploying (Render)

`render.yaml` already builds the website and the ERP. Before deploying:

1. In the Render dashboard → Environment, add **`ERP_SETUP_KEY`** (any long random text).
2. Deploy, then open `https://<your-site>/erp` and complete the setup once.

---

## 6. File map (admin app)

| File | What it does |
|---|---|
| `src/main.jsx` | Starts the app; `basename="/erp"` |
| `src/App.jsx` | All page routes and their permission guards |
| `src/api/client.js` | Axios instance; adds the token; logs out on 401 |
| `src/auth/AuthProvider.jsx` | Who is logged in; `login`, `logout`, `can()` |
| `src/auth/Guards.jsx` | `RequireAuth`, `RequirePermission` |
| `src/config/navigation.js` | Sidebar menu, permission per item, phase per item |
| `src/layout/` | Sidebar + top bar |
| `src/components/ui/` | Buttons, fields, cards, badges, modal, pagination, empty/error/loading states |
| `src/pages/dashboard/` | Dashboard |
| `src/pages/users/` | User Management |
| `src/pages/roles/` | Roles list + permission grid editor |
| `src/pages/audit/` | Audit Logs |
| `src/pages/profile/` | Change password, log out everywhere |

## 7. API (Phase 1)

All under `/api/erp`. Everything except setup and login needs `Authorization: Bearer <token>`.

| Method | Path | Permission |
|---|---|---|
| GET | `/setup/status` | public |
| POST | `/setup` | public, needs `ERP_SETUP_KEY`, works once |
| POST | `/auth/login` | public |
| GET | `/auth/me` | logged in |
| POST | `/auth/logout`, `/auth/logout-all`, `/auth/change-password` | logged in |
| GET | `/dashboard?from=&to=` | `dashboard.view` (sections depend on other permissions) |
| GET | `/users?search=&role=&status=&sort=&order=&page=` | `users.view` |
| POST | `/users` | `users.create` |
| GET / PATCH / DELETE | `/users/:id` | `users.view` / `users.edit` / `users.delete` |
| POST | `/users/:id/reset-password`, `/users/:id/unlock` | `users.edit` |
| GET | `/roles`, `/roles/permissions` | `roles.view` or `users.view` |
| POST | `/roles` | `roles.create` |
| GET / PATCH / DELETE | `/roles/:id` | `roles.view` / `roles.edit` / `roles.delete` |
| GET | `/audit-logs?search=&module=&status=&from=&to=&page=` | `audit.view` |

### Phase 2

| Method | Path | Permission |
|---|---|---|
| GET | `/approvals?view=awaiting\|pending\|mine\|all&queue=&status=&search=&page=` | logged in (without `approvals.view` only your own) |
| GET | `/approvals/summary` | logged in |
| GET | `/approvals/:id` | `approvals.view` or the requester |
| POST | `/approvals/:id/decide` `{ action: approve\|reject\|request_changes\|forward\|comment, comment, forwardTo }` | approver of the current step (comment: anyone who can see it) |
| POST | `/approvals/:id/cancel` | requester or Super Admin |
| GET | `/approvals/approvers` | `approvals.approve` |
| GET | `/approvals/rules` | `approvals.view` |
| PUT | `/approvals/rules/:type` | Super Admin |
| GET / POST | `/categories` | `categories.view` or `products.view` / `categories.create` |
| PATCH / DELETE | `/categories/:id` | `categories.edit` / `categories.delete` (deactivates) |
| GET / POST | `/brands` | `brands.view` or `products.view` / `brands.create` |
| PATCH / DELETE | `/brands/:id` | `brands.edit` / `brands.delete` (deactivates) |
| GET | `/products/options` | `products.view` |
| GET | `/products?search=&category=&brand=&status=&productType=&deleted=1&sort=&order=&page=` | `products.view` |
| POST | `/products` | `products.create` |
| GET / PATCH / DELETE | `/products/:id` | `products.view` / `products.edit` / `products.delete` |
| POST | `/products/:id/restore`, `/products/import-legacy` | Super Admin |
| POST | `/uploads/product-image` (multipart `image`, max 2 MB) | `products.create` or `products.edit` |

### Phase 3

| Method | Path | Permission |
|---|---|---|
| GET / POST | `/branches` | `branches.view` (or warehouses/users/inventory view) / `branches.create` |
| PATCH | `/branches/:id` (edit, `status: active\|inactive`, resubmit) | `branches.edit` |
| GET / POST | `/warehouses?all=1` | `warehouses.view` or `inventory.view`/`inventory.transfer` / `warehouses.create` |
| PATCH | `/warehouses/:id` (edit, locations, status, resubmit) | `warehouses.edit` |
| GET | `/inventory/stock?search=&warehouse=&branch=&stockStatus=out\|low\|over\|ok&inStock=1` | `inventory.view` |
| GET | `/inventory/lots?product=&warehouse=&condition=&available=1` | `inventory.view` |
| GET | `/inventory/movements?product=&warehouse=&type=&from=&to=&search=` | `inventory.view` |
| GET | `/inventory/summary` | `inventory.view` |
| GET / POST | `/inventory/adjustments` | `inventory.view` / `inventory.adjust` |
| GET / PATCH | `/inventory/adjustments/:id` (PATCH = fix & resubmit) | `inventory.view` / `inventory.adjust` |
| POST | `/inventory/adjustments/:id/cancel` | `inventory.adjust` |
| GET / POST | `/inventory/transfers` | `inventory.view` or `inventory.transfer` / `inventory.transfer` |
| POST | `/inventory/transfers/:id/dispatch`, `/receive`, `/cancel` | `inventory.transfer` + branch access |
| GET / POST | `/inventory/counts` | `inventory.view` / `inventory.adjust` |
| PATCH | `/inventory/counts/:id` `{ lines:[{lineId,countedQty}], addLines, removeLineIds }` | `inventory.adjust` |
| POST | `/inventory/counts/:id/submit`, `/cancel` | `inventory.adjust` |
| POST | `/inventory/import-legacy-stock` `{ warehouse }` | Super Admin |

### Phase 4

| Method | Path | Permission |
|---|---|---|
| GET / POST | `/suppliers` | suppliers/purchases/accounting view / `suppliers.create` |
| GET / PATCH | `/suppliers/:id` | `suppliers.view` or `accounting.view` / `suppliers.edit` |
| GET | `/suppliers/:id/statement?from=&to=` | `suppliers.view` or `accounting.view` |
| GET | `/purchases/payables` | `purchases.view` or `accounting.view` |
| GET / POST | `/purchases/requisitions` | `purchases.view`/`purchases.request` / `purchases.request` or `purchases.create` |
| GET / PATCH | `/purchases/requisitions/:id` (PATCH = fix & resubmit) | same |
| POST | `/purchases/requisitions/:id/cancel` | `purchases.request` or `purchases.create` |
| GET | `/purchases/requisitions/:id/comparison` | `purchases.view` |
| POST / GET | `/purchases/quotations`, `/purchases/quotations/:id`, `/:id/reject` | `purchases.create` / `purchases.view` |
| GET / POST | `/purchases/orders` | `purchases.view` or `purchases.receive` / `purchases.create` |
| GET / PATCH | `/purchases/orders/:id` | same / `purchases.create` |
| POST | `/purchases/orders/:id/cancel`, `/close` | `purchases.create`/`purchases.edit`, `purchases.edit` |
| POST | `/purchases/orders/:id/receive` (GRN) | `purchases.receive` + branch access |
| POST | `/purchases/orders/:id/invoice` (bill) | `purchases.create` or `accounting.create` |
| GET | `/purchases/receipts`, `/purchases/receipts/:id` | `purchases.view` or `purchases.receive` |
| GET | `/purchases/invoices`, `/:id`; POST `/:id/cancel` | purchases/accounting view; edit to cancel |
| GET / POST | `/purchases/payments`; POST `/:id/cancel` | accounting/purchases view / `accounting.create` |
| GET / POST | `/purchases/returns`; POST `/:id/cancel` | `purchases.view` / `purchases.create` |

### Phase 5

| Method | Path | Permission |
|---|---|---|
| GET / POST | `/customers` | `customers.view` / `customers.create` |
| GET / PATCH | `/customers/:id` (PATCH: price level needs `sales.approve`; credit limit → approval) | `customers.view` / `customers.edit` |
| GET | `/customers/lookup?q=`, `/customers/:id/statement` | `customers.view` (lookup also `pos.view`) |
| GET / POST | `/customers/activities?customer=&type=&status=&due=1&mine=1`; POST `/:id/close` | `customers.view` |
| GET | `/sales/lookup?code=&q=&warehouse=` (POS: prices per stock unit + available lots) | `pos.view`, `sales.create` or `sales.view` |
| GET / POST | `/sales/quotations`; GET `/:id`; POST `/:id/status` (lost/cancelled) | `sales.view` / `sales.create` |
| GET / POST | `/sales/invoices` `{ warehouse, customer \| walkIn, lines:[{product, lot, quantity, unitPrice, discountPercent}], payments, charges, allowMixedShades, quotation }` | `sales.view` / `sales.create` or `pos.create` |
| GET | `/sales/invoices/:id`; POST `/:id/cancel` | `sales.view` / `sales.approve` |
| GET / POST | `/sales/receipts`; POST `/:id/cancel` | sales/accounting view / `sales.collect`, cancel `sales.approve` |
| GET / POST | `/sales/returns`; POST `/:id/cancel` | `sales.view` / `sales.return` |
| GET | `/sales/receivables`, `/sales/reports/salespeople?from=&to=` | `sales.view` (or accounting / reports) |

### Phase 6

| Method | Path | Permission |
|---|---|---|
| GET / POST | `/orders` `{ warehouse, customer, expectedDate, lines:[{product, lot, quantity, unitPrice, discountPercent}], charges, deliveryAddress, siteContact }` | `orders.view` / `orders.create` |
| GET | `/orders/:id`, `/orders/pending-deliveries` | `orders.view` (report also needs `deliveries.create`) |
| POST | `/orders/:id/cancel`, `/orders/:id/close` `{ reason }` | `orders.edit` |
| POST | `/orders/:id/deliveries` `{ scheduledDate, slot, vehicle, driver, lines:[{orderLine, quantity}], charges }` | `deliveries.create` |
| GET | `/deliveries?status=&date=&mine=1&search=`, `/deliveries/:id` (drivers: own trips only) | `deliveries.view` |
| PATCH / POST | `/deliveries/:id` (change), `/deliveries/:id/cancel` | `deliveries.create` |
| POST | `/deliveries/:id/pack`, `/dispatch`, `/deliver` `{ receivedBy, code, photos, lines:[{line, refusedQty, reason, condition}] }`, `/fail` | `deliveries.edit` |
| POST | `/uploads/delivery-photo` (multipart `image`) | `deliveries.edit` |
| GET / POST / PATCH | `/fleet/vehicles`, `/fleet/drivers`, `/fleet/transporters`; GET `/fleet/alerts?days=30` | view `deliveries.view`, change `deliveries.create` |

### Phase 7

| Method | Path | Permission |
|---|---|---|
| GET | `/accounting/summary`, `/accounting/accounts?type=&kind=money`, `/accounting/accounts/:id/ledger?from=&to=&party=` | `accounting.view` |
| GET | `/accounting/accounts/options` (expense categories + cash/bank) | `accounting.view` or `expenses.view/create` |
| POST / PATCH | `/accounting/accounts` `{ code, name, type, group, kind, bank, openingBalance }` / `/:id` | `accounting.create` / `accounting.edit` |
| GET | `/accounting/journals?kind=&from=&to=&search=&hideStock=1`, `/accounting/journals/:id` | `accounting.view` |
| GET / POST | `/accounting/manual-journals` `{ date, narration, lines:[{account, debit, credit}] }`; POST `/:id/cancel`, `/:id/reverse` | view / `accounting.create`; reverse `accounting.approve` |
| POST | `/accounting/transfers` `{ from, to, amount, date, reference }` | `accounting.create` |
| GET / PATCH | `/accounting/settings` `{ methodAccounts, lockDate }`; POST `/accounting/sync` | edit / approve |
| GET | `/accounting/reports/profit-loss?from=&to=&branch=`, `/balance-sheet?asOf=`, `/trial-balance?asOf=`, `/gst?from=&to=` | `accounting.view` or `reports.view` |
| GET / POST | `/expenses` `{ category, description, amount, gstRate, vendorGstin, paidBy: staff\|account, paidFrom, attachments }` | `expenses.view` / `expenses.create` |
| GET | `/expenses/:id`, `/expenses/report?from=&to=` | `expenses.view` / managers |
| POST | `/expenses/:id/reimburse` `{ account }`, `/expenses/:id/cancel` `{ reason }`, `/uploads/expense-bill` | `accounting.create` / owner or approver / `expenses.create` |

### Phase 8

| Method | Path | Permission |
|---|---|---|
| GET / POST | `/hr/me`, `/hr/me/check-in`, `/hr/me/check-out`, `/hr/holidays`, POST `/hr/leaves` (own), `/hr/leaves/:id/cancel` | any logged-in staff linked to an employee |
| GET / POST / PATCH | `/hr/employees` `{ name, mobile, branch, joiningDate, …, user, salary }`, `/hr/employees/:id` | `employees.view` / `create` / `edit` (salary needs `hr.view` to see) |
| POST | `/hr/employees/:id/salary` `{ salary, effectiveFrom, reason }` → approval | `hr.edit` |
| GET / POST | `/hr/attendance/day?date=&branch=`, `/hr/attendance/month?month=&branch=`, POST `/hr/attendance` `{ date, branch, entries }` | `hr.view` / `hr.create` |
| POST / DELETE | `/hr/holidays`, `/hr/holidays/:id`; GET/PATCH `/hr/settings` | `hr.edit` |
| GET / POST | `/hr/leaves?status=`, `/hr/leaves/:id/decide` `{ action, note }` | `hr.view` / `hr.approve` |
| GET / POST | `/hr/advances`; POST `/:id/pay` `{ account }`, `/:id/cancel` | `hr.view` / `hr.create`; pay `accounting.create` |
| GET / POST | `/hr/payroll` `{ branch, month }`, `/:id`, `/:id/recalculate`, PATCH `/:id/lines/:lineId`, `/:id/submit`, `/:id/cancel` | `hr.view` / `hr.create` / `hr.edit` |
| POST | `/hr/payroll/:id/pay` `{ account, employees }`, `/hr/statutory-payments` `{ type, amount, account }` | `accounting.create` |
| GET | `/hr/payroll/:id/payslip/:employeeId`, `/hr/statutory-dues` | own payslip, or `hr.edit` / `accounting.view` |

### Phase 9

| Method | Path | Permission |
|---|---|---|
| GET | `/reports` (catalog), `/reports/:key?from=&to=&branch=…` | `reports.view` + the report's module permission |
| GET | `/reports/:key/csv?…` (audit-logged download) | + `reports.export` |
| GET | `/approvals?view=awaiting&overdue=1`, `/approvals/summary` (adds `overdueMine`, `overdueAll`, `delegatedToMe`) | logged in |
| POST | `/approvals/bulk` `{ ids, action: approve\|reject, comment }` | `approvals.approve` |
| GET / POST | `/approvals/delegations` `{ to, from? (Super Admin), startDate, endDate, reason }`; POST `/:id/cancel` | own approvals; Super Admin for anyone |
| PUT | `/approvals/rules/:type` now also takes `slaHours` | Super Admin |

### Phase 10

| Method | Path | Permission |
|---|---|---|
| POST | `/auth/login` → `{ twoFactorRequired, challenge }`; `/auth/login/2fa { challenge, code }` | public |
| POST | `/auth/2fa/setup`, `/auth/2fa/enable { code }`, `/auth/2fa/disable { password, code }`, `/auth/2fa/recovery-codes { code }` | logged in |
| POST | `/users/:id/reset-2fa` | `users.edit` |
| GET / POST | `/notifications?unread=1`, `/notifications/count`, `/notifications/:id/read`, `/notifications/read-all` | own only |
| GET / POST | `/documents?category=&entityType=&entityId=&expiring=1`, POST (multipart `file`) | `documents.view` / `documents.create` |
| GET / PATCH / POST | `/documents/:id/file`, PATCH `/documents/:id`, POST `/documents/:id/delete { reason }` | view / edit / delete (→ approval) |
| GET / PATCH | `/settings/company` (everyone), `/settings`, POST `/settings/run-reminders`, `/uploads/logo` | `settings.view` / `settings.edit` (security & backup: Super Admin) |
| GET / POST / DELETE | `/backups`, `/backups/upload`, `/backups/:id/download`, `/backups/:id/restore { confirm }` | Super Admin |

---

## 8. Roadmap

| Phase | Module | Status |
|---|---|---|
| 1 | Auth, Super Admin, roles, permissions, dashboard, audit log | ✅ Done |
| 2 | Product catalog, categories, brands, variants, **approval engine** + product approvals | ✅ Done |
| 3 | Branches, warehouses, inventory, batches & shade tracking, stock transfers | ✅ Done |
| 4 | Suppliers, purchase requests, purchase orders, GRN | ✅ Done |
| 5 | Customers, quotations, POS, sales invoices, tile area calculator | ✅ Done |
| 6 | Orders, deliveries, vehicles, drivers | ✅ Done |
| 7 | Accounting, payments, expenses | ✅ Done |
| 8 | Employees, HR, attendance, payroll | ✅ Done |
| 9 | Approval center, reports & exports | ✅ Done |
| 10 | Notifications, documents, settings, 2FA, backups | ✅ Done |

Note: the approval engine is moved to Phase 2 because product approval needs it, and every later
module (stock adjustments, discounts, payments…) plugs into the same engine.

import { Router } from "express";
import { asyncHandler as h, requireDatabase, erpErrorHandler } from "./utils/http.js";
import { erpAuth, requirePermission as can, requireSuperAdmin } from "./middleware/erpAuth.js";
import { productImageUpload, deliveryPhotoUpload, expenseBillUpload, documentUpload, backupUpload, brandingUpload } from "../middleware/upload.js";
import { registerProductApprovalHandlers } from "./services/productService.js";
import * as auth from "./controllers/auth.controller.js";
import * as users from "./controllers/users.controller.js";
import * as roles from "./controllers/roles.controller.js";
import * as dashboard from "./controllers/dashboard.controller.js";
import * as audit from "./controllers/audit.controller.js";
import * as approvals from "./controllers/approvals.controller.js";
import * as categories from "./controllers/categories.controller.js";
import * as brands from "./controllers/brands.controller.js";
import * as products from "./controllers/products.controller.js";
import * as uploads from "./controllers/uploads.controller.js";
import * as locations from "./controllers/locations.controller.js";
import * as inventory from "./controllers/inventory.controller.js";
import { registerInventoryApprovalHandlers } from "./services/inventoryService.js";
import { registerLocationApprovalHandlers } from "./services/locationService.js";
import { registerPurchaseApprovalHandlers } from "./services/purchaseService.js";
import * as suppliers from "./controllers/suppliers.controller.js";
import * as purchases from "./controllers/purchases.controller.js";
import * as customers from "./controllers/customers.controller.js";
import * as sales from "./controllers/sales.controller.js";
import { registerSalesApprovalHandlers } from "./services/salesService.js";
import { registerOrderApprovalHandlers } from "./services/orderService.js";
import * as orders from "./controllers/orders.controller.js";
import * as fleet from "./controllers/fleet.controller.js";
import * as accounting from "./controllers/accounting.controller.js";
import * as expenses from "./controllers/expenses.controller.js";
import { registerAccountingApprovalHandlers } from "./services/expenseService.js";
import * as hrc from "./controllers/hr.controller.js";
import { registerHrApprovalHandlers } from "./services/hrService.js";
import * as reports from "./controllers/reports.controller.js";
import * as system from "./controllers/system.controller.js";
import { registerAdminApprovalHandlers } from "./services/adminApprovalService.js";

// Tell the approval engine what to do when product requests are decided.
registerProductApprovalHandlers();
registerInventoryApprovalHandlers();
registerLocationApprovalHandlers();
registerPurchaseApprovalHandlers();
registerSalesApprovalHandlers();
registerOrderApprovalHandlers();
registerAccountingApprovalHandlers();
registerHrApprovalHandlers();
registerAdminApprovalHandlers();

// Everything here is mounted at /api/erp (see backend/index.js).
const erpRouter = Router();

erpRouter.use(requireDatabase);

// ── Public: first-time setup and login ──
erpRouter.get("/setup/status", h(auth.setupStatus));
erpRouter.post("/setup", h(auth.runSetup));
erpRouter.post("/auth/login", h(auth.login));
erpRouter.post("/auth/login/2fa", h(auth.loginTwoFactor));

// ── Everything below needs a valid ERP login ──
erpRouter.use(erpAuth);

erpRouter.get("/auth/me", h(auth.me));
erpRouter.post("/auth/logout", h(auth.logout));
erpRouter.post("/auth/logout-all", h(auth.logoutAll));
erpRouter.post("/auth/change-password", h(auth.changePassword));
erpRouter.post("/auth/2fa/setup", h(auth.setupTwoFactor));
erpRouter.post("/auth/2fa/enable", h(auth.enableTwoFactor));
erpRouter.post("/auth/2fa/disable", h(auth.disableTwoFactor));
erpRouter.post("/auth/2fa/recovery-codes", h(auth.regenerateRecoveryCodes));

// Dashboard
erpRouter.get("/dashboard", can("dashboard.view"), h(dashboard.getDashboard));

// Users (staff accounts)
erpRouter.get("/users", can("users.view"), h(users.listUsers));
erpRouter.post("/users", can("users.create"), h(users.createUser));
erpRouter.get("/users/:id", can("users.view"), h(users.getUser));
erpRouter.patch("/users/:id", can("users.edit"), h(users.updateUser));
erpRouter.post("/users/:id/reset-password", can("users.edit"), h(users.resetUserPassword));
erpRouter.post("/users/:id/unlock", can("users.edit"), h(users.unlockUser));
erpRouter.post("/users/:id/reset-2fa", can("users.edit"), h(users.resetTwoFactor));
erpRouter.delete("/users/:id", can("users.delete"), h(users.deleteUser));

// Roles & permissions
erpRouter.get("/roles/permissions", can("roles.view", "users.view"), h(roles.permissionCatalog));
erpRouter.get("/roles", can("roles.view", "users.view", "approvals.view"), h(roles.listRoles));
erpRouter.post("/roles", can("roles.create"), h(roles.createRole));
erpRouter.get("/roles/:id", can("roles.view"), h(roles.getRole));
erpRouter.patch("/roles/:id", can("roles.edit"), h(roles.updateRole));
erpRouter.delete("/roles/:id", can("roles.delete"), h(roles.deleteRole));

// Audit logs (read-only, forever)
erpRouter.get("/audit-logs", can("audit.view"), h(audit.listAuditLogs));

// Approval Center
// Anyone logged in can list/see THEIR OWN requests; the controller limits what others see.
erpRouter.get("/approvals", h(approvals.listApprovals));
erpRouter.get("/approvals/summary", h(approvals.approvalSummary));
erpRouter.get("/approvals/approvers", can("approvals.approve"), h(approvals.listApprovers));
erpRouter.get("/approvals/rules", can("approvals.view"), h(approvals.listRules));
erpRouter.put("/approvals/rules/:type", requireSuperAdmin, h(approvals.updateRule));
erpRouter.post("/approvals/bulk", can("approvals.approve"), h(approvals.bulkDecide));
erpRouter.get("/approvals/delegations", h(approvals.listDelegations));
erpRouter.post("/approvals/delegations", h(approvals.createDelegation)); // own approvals; Super Admin for anyone
erpRouter.post("/approvals/delegations/:id/cancel", h(approvals.cancelDelegation));
erpRouter.get("/approvals/:id", h(approvals.getApproval));
erpRouter.post("/approvals/:id/decide", h(approvals.decideApproval));
erpRouter.post("/approvals/:id/cancel", h(approvals.cancelApprovalRequest));

// Categories
erpRouter.get("/categories", can("categories.view", "products.view"), h(categories.listCategories));
erpRouter.post("/categories", can("categories.create"), h(categories.createCategory));
erpRouter.patch("/categories/:id", can("categories.edit"), h(categories.updateCategory));
erpRouter.delete("/categories/:id", can("categories.delete"), h(categories.deactivateCategory));

// Brands
erpRouter.get("/brands", can("brands.view", "products.view"), h(brands.listBrands));
erpRouter.post("/brands", can("brands.create"), h(brands.createBrand));
erpRouter.patch("/brands/:id", can("brands.edit"), h(brands.updateBrand));
erpRouter.delete("/brands/:id", can("brands.delete"), h(brands.deactivateBrand));

// Products
erpRouter.get("/products/options", can("products.view"), h(products.productOptions));
erpRouter.post("/products/import-legacy", requireSuperAdmin, h(products.importLegacyTiles));
erpRouter.post("/products/import-website", requireSuperAdmin, h(products.importWebsiteCatalog));
erpRouter.get("/products", can("products.view"), h(products.listProducts));
erpRouter.post("/products", can("products.create"), h(products.createProduct));
erpRouter.get("/products/:id", can("products.view"), h(products.getProduct));
erpRouter.patch("/products/:id", can("products.edit"), h(products.updateProduct));
erpRouter.delete("/products/:id", can("products.delete"), h(products.deleteProduct));
erpRouter.post("/products/:id/restore", requireSuperAdmin, h(products.restoreProduct));

// Uploads
erpRouter.post(
  "/uploads/product-image",
  can("products.create", "products.edit"),
  productImageUpload.single("image"),
  h(uploads.uploadProductImage)
);

// Branches & warehouses
erpRouter.get("/branches", can("branches.view", "warehouses.view", "users.view", "inventory.view"), h(locations.listBranches));
erpRouter.post("/branches", can("branches.create"), h(locations.createBranch));
erpRouter.patch("/branches/:id", can("branches.edit"), h(locations.updateBranch));
erpRouter.get("/warehouses", can("warehouses.view", "inventory.view", "inventory.transfer"), h(locations.listWarehouses));
erpRouter.post("/warehouses", can("warehouses.create"), h(locations.createWarehouse));
erpRouter.patch("/warehouses/:id", can("warehouses.edit"), h(locations.updateWarehouse));

// Inventory reports
erpRouter.get("/inventory/stock", can("inventory.view"), h(inventory.stockOverview));
erpRouter.get("/inventory/lots", can("inventory.view"), h(inventory.listLots));
erpRouter.get("/inventory/movements", can("inventory.view"), h(inventory.listMovements));
erpRouter.get("/inventory/summary", can("inventory.view"), h(inventory.inventorySummary));
erpRouter.post("/inventory/import-legacy-stock", requireSuperAdmin, h(inventory.importLegacyStock));

// Stock adjustments (opening, increase, decrease, damage, write-off, count)
erpRouter.get("/inventory/adjustments", can("inventory.view"), h(inventory.listAdjustments));
erpRouter.post("/inventory/adjustments", can("inventory.adjust"), h(inventory.postAdjustment));
erpRouter.get("/inventory/adjustments/:id", can("inventory.view"), h(inventory.getAdjustment));
erpRouter.patch("/inventory/adjustments/:id", can("inventory.adjust"), h(inventory.patchAdjustment));
erpRouter.post("/inventory/adjustments/:id/cancel", can("inventory.adjust"), h(inventory.cancelAdjustment));

// Stock transfers
erpRouter.get("/inventory/transfers", can("inventory.view", "inventory.transfer"), h(inventory.listTransfers));
erpRouter.post("/inventory/transfers", can("inventory.transfer"), h(inventory.postTransfer));
erpRouter.get("/inventory/transfers/:id", can("inventory.view", "inventory.transfer"), h(inventory.getTransfer));
erpRouter.post("/inventory/transfers/:id/dispatch", can("inventory.transfer"), h(inventory.postDispatch));
erpRouter.post("/inventory/transfers/:id/receive", can("inventory.transfer"), h(inventory.postReceive));
erpRouter.post("/inventory/transfers/:id/cancel", can("inventory.transfer"), h(inventory.postCancelTransfer));

// Physical stock counts
erpRouter.get("/inventory/counts", can("inventory.view"), h(inventory.listCounts));
erpRouter.post("/inventory/counts", can("inventory.adjust"), h(inventory.postCount));
erpRouter.get("/inventory/counts/:id", can("inventory.view"), h(inventory.getCount));
erpRouter.patch("/inventory/counts/:id", can("inventory.adjust"), h(inventory.patchCount));
erpRouter.post("/inventory/counts/:id/submit", can("inventory.adjust"), h(inventory.postSubmitCount));
erpRouter.post("/inventory/counts/:id/cancel", can("inventory.adjust"), h(inventory.postCancelCount));

// Suppliers
erpRouter.get("/suppliers", can("suppliers.view", "purchases.view", "purchases.create", "accounting.view"), h(suppliers.listSuppliers));
erpRouter.post("/suppliers", can("suppliers.create"), h(suppliers.createSupplier));
erpRouter.get("/suppliers/:id", can("suppliers.view", "accounting.view"), h(suppliers.getSupplier));
erpRouter.patch("/suppliers/:id", can("suppliers.edit"), h(suppliers.updateSupplier));
erpRouter.get("/suppliers/:id/statement", can("suppliers.view", "accounting.view"), h(suppliers.getStatement));
erpRouter.get("/purchases/payables", can("purchases.view", "accounting.view"), h(suppliers.payablesReport));

// Purchase requests (requisitions) and quotations
erpRouter.get("/purchases/requisitions", can("purchases.view", "purchases.request"), h(purchases.listRequisitions));
erpRouter.post("/purchases/requisitions", can("purchases.request", "purchases.create"), h(purchases.postRequisition));
erpRouter.get("/purchases/requisitions/:id", can("purchases.view", "purchases.request"), h(purchases.getRequisition));
erpRouter.patch("/purchases/requisitions/:id", can("purchases.request", "purchases.create"), h(purchases.patchRequisition));
erpRouter.post("/purchases/requisitions/:id/cancel", can("purchases.request", "purchases.create"), h(purchases.postCancelRequisition));
erpRouter.get("/purchases/requisitions/:id/comparison", can("purchases.view"), h(purchases.getComparison));
erpRouter.post("/purchases/quotations", can("purchases.create"), h(purchases.postQuotation));
erpRouter.get("/purchases/quotations/:id", can("purchases.view"), h(purchases.getQuotation));
erpRouter.post("/purchases/quotations/:id/reject", can("purchases.create"), h(purchases.postRejectQuotation));

// Purchase orders, goods receipts
erpRouter.get("/purchases/orders", can("purchases.view", "purchases.receive"), h(purchases.listOrders));
erpRouter.post("/purchases/orders", can("purchases.create"), h(purchases.postOrder));
erpRouter.get("/purchases/orders/:id", can("purchases.view", "purchases.receive"), h(purchases.getOrder));
erpRouter.patch("/purchases/orders/:id", can("purchases.create"), h(purchases.patchOrder));
erpRouter.post("/purchases/orders/:id/cancel", can("purchases.create", "purchases.edit"), h(purchases.postCancelOrder));
erpRouter.post("/purchases/orders/:id/close", can("purchases.edit"), h(purchases.postCloseOrder));
erpRouter.post("/purchases/orders/:id/receive", can("purchases.receive"), h(purchases.postReceipt));
erpRouter.post("/purchases/orders/:id/invoice", can("purchases.create", "accounting.create"), h(purchases.postInvoice));
erpRouter.get("/purchases/receipts", can("purchases.view", "purchases.receive"), h(purchases.listReceipts));
erpRouter.get("/purchases/receipts/:id", can("purchases.view", "purchases.receive"), h(purchases.getReceipt));

// Supplier bills, payments, returns
erpRouter.get("/purchases/invoices", can("purchases.view", "accounting.view"), h(purchases.listInvoices));
erpRouter.get("/purchases/invoices/:id", can("purchases.view", "accounting.view"), h(purchases.getInvoice));
erpRouter.post("/purchases/invoices/:id/cancel", can("purchases.edit", "accounting.edit"), h(purchases.postCancelInvoice));
erpRouter.get("/purchases/payments", can("accounting.view", "purchases.view"), h(purchases.listPayments));
erpRouter.post("/purchases/payments", can("accounting.create"), h(purchases.postPayment));
erpRouter.get("/purchases/payments/:id", can("accounting.view", "purchases.view"), h(purchases.getPayment));
erpRouter.post("/purchases/payments/:id/cancel", can("accounting.create"), h(purchases.postCancelPayment));
erpRouter.get("/purchases/returns", can("purchases.view"), h(purchases.listReturns));
erpRouter.post("/purchases/returns", can("purchases.create"), h(purchases.postReturn));
erpRouter.get("/purchases/returns/:id", can("purchases.view"), h(purchases.getReturn));
erpRouter.post("/purchases/returns/:id/cancel", can("purchases.create"), h(purchases.postCancelReturn));

// Customers (CRM)
erpRouter.get("/customers", can("customers.view"), h(customers.listCustomers));
erpRouter.get("/customers/lookup", can("customers.view", "pos.view", "sales.create", "orders.create"), h(customers.lookupCustomers));
erpRouter.get("/customers/activities", can("customers.view"), h(customers.listActivities));
erpRouter.post("/customers/activities", can("customers.view"), h(customers.createActivity));
erpRouter.post("/customers/activities/:id/close", can("customers.view"), h(customers.closeActivity));
erpRouter.post("/customers", can("customers.create"), h(customers.createCustomer));
erpRouter.get("/customers/:id", can("customers.view"), h(customers.getCustomer));
erpRouter.patch("/customers/:id", can("customers.edit"), h(customers.updateCustomer));
erpRouter.get("/customers/:id/statement", can("customers.view", "accounting.view"), h(customers.getCustomerStatement));

// Selling: POS lookup, quotations, invoices, receipts, returns, reports
erpRouter.get("/sales/lookup", can("pos.view", "sales.create", "sales.view", "orders.create"), h(sales.lookupProducts));
erpRouter.get("/sales/quotations", can("sales.view"), h(sales.listQuotations));
erpRouter.post("/sales/quotations", can("sales.create"), h(sales.postQuotation));
erpRouter.get("/sales/quotations/:id", can("sales.view"), h(sales.getQuotation));
erpRouter.post("/sales/quotations/:id/status", can("sales.create"), h(sales.postQuotationStatus));
erpRouter.get("/sales/invoices", can("sales.view"), h(sales.listInvoices));
erpRouter.post("/sales/invoices", can("sales.create", "pos.create"), h(sales.postInvoice));
erpRouter.get("/sales/invoices/:id", can("sales.view", "pos.view"), h(sales.getInvoice));
erpRouter.post("/sales/invoices/:id/cancel", can("sales.approve"), h(sales.postCancelInvoice));
erpRouter.get("/sales/receipts", can("sales.view", "accounting.view"), h(sales.listReceipts));
erpRouter.post("/sales/receipts", can("sales.collect"), h(sales.postReceipt));
erpRouter.get("/sales/receipts/:id", can("sales.view", "accounting.view"), h(sales.getReceipt));
erpRouter.post("/sales/receipts/:id/cancel", can("sales.approve"), h(sales.postCancelReceipt));
erpRouter.get("/sales/returns", can("sales.view"), h(sales.listReturns));
erpRouter.post("/sales/returns", can("sales.return"), h(sales.postReturn));
erpRouter.get("/sales/returns/:id", can("sales.view"), h(sales.getReturn));
erpRouter.post("/sales/returns/:id/cancel", can("sales.return"), h(sales.postCancelReturn));
erpRouter.get("/sales/receivables", can("sales.view", "accounting.view"), h(customers.receivablesReport));
erpRouter.get("/sales/reports/salespeople", can("sales.view", "reports.view"), h(sales.salespeopleReport));

// Sales orders (stock reserved) and the pending-deliveries report
erpRouter.get("/orders", can("orders.view"), h(orders.listOrders));
erpRouter.post("/orders", can("orders.create"), h(orders.postOrder));
erpRouter.get("/orders/pending-deliveries", can("orders.view", "deliveries.create"), h(orders.pendingDeliveriesReport));
erpRouter.get("/orders/:id", can("orders.view"), h(orders.getOrder));
erpRouter.post("/orders/:id/cancel", can("orders.edit"), h(orders.postCancelOrder));
erpRouter.post("/orders/:id/close", can("orders.edit"), h(orders.postCloseOrder));
erpRouter.post("/orders/:id/deliveries", can("deliveries.create"), h(orders.postSchedule));

// Deliveries: plan → load → dispatch (invoice) → proof of delivery
erpRouter.get("/deliveries", can("deliveries.view"), h(orders.listDeliveries));
erpRouter.get("/deliveries/:id", can("deliveries.view"), h(orders.getDelivery));
erpRouter.patch("/deliveries/:id", can("deliveries.create"), h(orders.patchDelivery));
erpRouter.post("/deliveries/:id/pack", can("deliveries.edit"), h(orders.postPack));
erpRouter.post("/deliveries/:id/dispatch", can("deliveries.edit"), h(orders.postDispatch));
erpRouter.post("/deliveries/:id/deliver", can("deliveries.edit"), h(orders.postDeliver));
erpRouter.post("/deliveries/:id/fail", can("deliveries.edit"), h(orders.postFail));
erpRouter.post("/deliveries/:id/cancel", can("deliveries.create"), h(orders.postCancelDelivery));
erpRouter.post("/uploads/delivery-photo", can("deliveries.edit"), deliveryPhotoUpload.single("image"), h(orders.uploadDeliveryPhoto));

// Fleet: vehicles, drivers, transporters, document expiry alerts
erpRouter.get("/fleet/vehicles", can("deliveries.view"), h(fleet.listVehicles));
erpRouter.post("/fleet/vehicles", can("deliveries.create"), h(fleet.createVehicle));
erpRouter.patch("/fleet/vehicles/:id", can("deliveries.create"), h(fleet.updateVehicle));
erpRouter.get("/fleet/drivers", can("deliveries.view"), h(fleet.listDrivers));
erpRouter.post("/fleet/drivers", can("deliveries.create"), h(fleet.createDriver));
erpRouter.patch("/fleet/drivers/:id", can("deliveries.create"), h(fleet.updateDriver));
erpRouter.get("/fleet/transporters", can("deliveries.view"), h(fleet.listTransporters));
erpRouter.post("/fleet/transporters", can("deliveries.create"), h(fleet.createTransporter));
erpRouter.patch("/fleet/transporters/:id", can("deliveries.create"), h(fleet.updateTransporter));
erpRouter.get("/fleet/alerts", can("deliveries.view"), h(fleet.getFleetAlerts));

// Accounting: chart of accounts, day book, journals, transfers, settings, reports
erpRouter.get("/accounting/summary", can("accounting.view"), h(accounting.accountingSummary));
erpRouter.get("/accounting/accounts", can("accounting.view"), h(accounting.listAccounts));
erpRouter.get("/accounting/accounts/options", can("accounting.view", "expenses.view", "expenses.create"), h(accounting.accountOptions));
erpRouter.post("/accounting/accounts", can("accounting.create"), h(accounting.createAccount));
erpRouter.patch("/accounting/accounts/:id", can("accounting.edit"), h(accounting.updateAccount));
erpRouter.get("/accounting/accounts/:id/ledger", can("accounting.view"), h(accounting.getLedger));
erpRouter.get("/accounting/journals", can("accounting.view"), h(accounting.listJournals));
erpRouter.get("/accounting/journals/:id", can("accounting.view"), h(accounting.getJournal));
erpRouter.get("/accounting/manual-journals", can("accounting.view"), h(accounting.listManualJournals));
erpRouter.post("/accounting/manual-journals", can("accounting.create"), h(accounting.postManualJournal));
erpRouter.get("/accounting/manual-journals/:id", can("accounting.view"), h(accounting.getManualJournal));
erpRouter.post("/accounting/manual-journals/:id/cancel", can("accounting.create"), h(accounting.postCancelManualJournal));
erpRouter.post("/accounting/manual-journals/:id/reverse", can("accounting.approve"), h(accounting.postReverseManualJournal));
erpRouter.post("/accounting/transfers", can("accounting.create"), h(accounting.postTransfer));
erpRouter.get("/accounting/settings", can("accounting.view"), h(accounting.getAccountingSettings));
erpRouter.patch("/accounting/settings", can("accounting.edit", "accounting.approve"), h(accounting.updateAccountingSettings));
erpRouter.post("/accounting/sync", can("accounting.approve"), h(accounting.postSync));
erpRouter.get("/accounting/reports/trial-balance", can("accounting.view", "reports.view"), h(accounting.trialBalanceReport));
erpRouter.get("/accounting/reports/profit-loss", can("accounting.view", "reports.view"), h(accounting.profitLossReport));
erpRouter.get("/accounting/reports/balance-sheet", can("accounting.view", "reports.view"), h(accounting.balanceSheetReport));
erpRouter.get("/accounting/reports/gst", can("accounting.view", "reports.view"), h(accounting.gstReport));

// Expenses and staff claims
erpRouter.get("/expenses", can("expenses.view"), h(expenses.listExpenses));
erpRouter.post("/expenses", can("expenses.create"), h(expenses.postExpense));
erpRouter.get("/expenses/report", can("expenses.edit", "expenses.approve", "accounting.view", "reports.view"), h(expenses.expenseReport));
erpRouter.get("/expenses/:id", can("expenses.view"), h(expenses.getExpense));
erpRouter.post("/expenses/:id/reimburse", can("accounting.create"), h(expenses.postReimburse));
erpRouter.post("/expenses/:id/cancel", can("expenses.view"), h(expenses.postCancelExpense));
erpRouter.post("/uploads/expense-bill", can("expenses.create"), expenseBillUpload.single("image"), h(expenses.uploadExpenseBill));

// HR: self service ("My HR") — any logged-in user linked to an employee record
erpRouter.get("/hr/me", h(hrc.getMe));
erpRouter.post("/hr/me/check-in", h(hrc.postCheckIn));
erpRouter.post("/hr/me/check-out", h(hrc.postCheckOut));
erpRouter.get("/hr/holidays", h(hrc.listHolidays));
erpRouter.post("/hr/leaves", h(hrc.postLeave)); // own leave; HR (hr.create) can apply for others
erpRouter.post("/hr/leaves/:id/cancel", h(hrc.postCancelLeave));
erpRouter.get("/hr/payroll/:id/payslip/:employeeId", h(hrc.getPayslip)); // own payslip or hr.view

// HR: employees
erpRouter.get("/hr/employees", can("employees.view", "hr.view"), h(hrc.listEmployees));
erpRouter.post("/hr/employees", can("employees.create"), h(hrc.postEmployee));
erpRouter.get("/hr/employees/:id", can("employees.view", "hr.view"), h(hrc.getEmployee));
erpRouter.patch("/hr/employees/:id", can("employees.edit"), h(hrc.patchEmployee));
erpRouter.post("/hr/employees/:id/salary", can("hr.edit"), h(hrc.postSalary));

// HR: attendance, holidays, leave
erpRouter.get("/hr/attendance/day", can("hr.view"), h(hrc.getDayRegister));
erpRouter.get("/hr/attendance/month", can("hr.view"), h(hrc.getMonthGrid));
erpRouter.post("/hr/attendance", can("hr.create"), h(hrc.postAttendance));
erpRouter.post("/hr/holidays", can("hr.edit"), h(hrc.postHoliday));
erpRouter.delete("/hr/holidays/:id", can("hr.edit"), h(hrc.deleteHoliday));
erpRouter.get("/hr/leaves", can("hr.view"), h(hrc.listLeaves));
erpRouter.post("/hr/leaves/:id/decide", can("hr.approve"), h(hrc.postDecideLeave));

// HR: advances, payroll, statutory dues, settings
erpRouter.get("/hr/advances", can("hr.edit", "accounting.view"), h(hrc.listAdvances));
erpRouter.post("/hr/advances", can("hr.edit"), h(hrc.postAdvance));
erpRouter.post("/hr/advances/:id/pay", can("accounting.create"), h(hrc.postPayAdvance));
erpRouter.post("/hr/advances/:id/cancel", can("hr.edit"), h(hrc.postCancelAdvance));
erpRouter.get("/hr/payroll", can("hr.edit", "accounting.view"), h(hrc.listPayrolls));
erpRouter.post("/hr/payroll", can("hr.edit"), h(hrc.postPayroll));
erpRouter.get("/hr/payroll/:id", can("hr.edit", "accounting.view"), h(hrc.getPayroll));
erpRouter.post("/hr/payroll/:id/recalculate", can("hr.edit"), h(hrc.postRecalculate));
erpRouter.patch("/hr/payroll/:id/lines/:lineId", can("hr.edit"), h(hrc.patchPayrollLine));
erpRouter.post("/hr/payroll/:id/submit", can("hr.edit"), h(hrc.postSubmitPayroll));
erpRouter.post("/hr/payroll/:id/pay", can("accounting.create"), h(hrc.postPayPayroll));
erpRouter.post("/hr/payroll/:id/cancel", can("hr.edit"), h(hrc.postCancelPayroll));
erpRouter.get("/hr/statutory-dues", can("hr.edit", "accounting.view"), h(hrc.getStatutoryDues));
erpRouter.post("/hr/statutory-payments", can("accounting.create"), h(hrc.postStatutory));
erpRouter.get("/hr/settings", can("hr.view"), h(hrc.getSettings));
erpRouter.patch("/hr/settings", can("hr.edit"), h(hrc.patchSettings));

// Reports & exports (each report also checks its own module permission)
erpRouter.get("/reports", can("reports.view"), h(reports.listReports));
erpRouter.get("/reports/:key", can("reports.view"), h(reports.getReport));
erpRouter.get("/reports/:key/csv", can("reports.view"), h(reports.exportReport));

// Notifications (each user only sees their own)
erpRouter.get("/notifications", h(system.listNotifications));
erpRouter.get("/notifications/count", h(system.notificationCount));
erpRouter.post("/notifications/read-all", h(system.markAllRead));
erpRouter.post("/notifications/:id/read", h(system.markRead));

// Documents (stored privately; deleting goes through data.delete approval)
erpRouter.get("/documents", can("documents.view"), h(system.listDocuments));
erpRouter.post("/documents", can("documents.create"), documentUpload.single("file"), h(system.uploadDocument));
erpRouter.get("/documents/:id/file", can("documents.view"), h(system.downloadDocument));
erpRouter.patch("/documents/:id", can("documents.edit"), h(system.updateDocument));
erpRouter.post("/documents/:id/delete", can("documents.delete"), h(system.deleteDocument));

// System settings
erpRouter.get("/settings/company", h(system.getCompany));
erpRouter.get("/settings", can("settings.view"), h(system.getSettings));
erpRouter.patch("/settings", can("settings.edit"), h(system.updateSettings));
erpRouter.post("/settings/run-reminders", can("settings.edit"), h(system.postRunReminders));
erpRouter.post("/uploads/logo", can("settings.edit"), brandingUpload.single("image"), h(system.uploadLogo));

// Backups (Super Admin only)
erpRouter.get("/backups", requireSuperAdmin, h(system.listBackups));
erpRouter.post("/backups", requireSuperAdmin, h(system.postBackup));
erpRouter.post("/backups/upload", requireSuperAdmin, backupUpload.single("file"), h(system.uploadBackup));
erpRouter.get("/backups/:id/download", requireSuperAdmin, h(system.downloadBackup));
erpRouter.post("/backups/:id/restore", requireSuperAdmin, h(system.postRestore));
erpRouter.delete("/backups/:id", requireSuperAdmin, h(system.deleteBackup));

erpRouter.use(erpErrorHandler);

export default erpRouter;

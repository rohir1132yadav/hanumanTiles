import { Link, Navigate, Route, Routes } from "react-router-dom";
import AdminLayout from "./layout/AdminLayout.jsx";
import { RequireAuth, RequirePermission } from "./auth/Guards.jsx";
import { UPCOMING_ITEMS } from "./config/navigation.js";
import LoginPage from "./pages/auth/LoginPage.jsx";
import SetupPage from "./pages/auth/SetupPage.jsx";
import DashboardPage from "./pages/dashboard/DashboardPage.jsx";
import UsersPage from "./pages/users/UsersPage.jsx";
import RolesPage from "./pages/roles/RolesPage.jsx";
import RoleEditorPage from "./pages/roles/RoleEditorPage.jsx";
import AuditLogsPage from "./pages/audit/AuditLogsPage.jsx";
import ProfilePage from "./pages/profile/ProfilePage.jsx";
import ComingSoonPage from "./pages/ComingSoonPage.jsx";
import ApprovalsPage from "./pages/approvals/ApprovalsPage.jsx";
import ApprovalDetailPage from "./pages/approvals/ApprovalDetailPage.jsx";
import ApprovalRulesPage from "./pages/approvals/ApprovalRulesPage.jsx";
import CategoriesPage from "./pages/catalog/CategoriesPage.jsx";
import BrandsPage from "./pages/catalog/BrandsPage.jsx";
import ProductsPage from "./pages/products/ProductsPage.jsx";
import ProductFormPage from "./pages/products/ProductFormPage.jsx";
import ProductDetailPage from "./pages/products/ProductDetailPage.jsx";
import BranchesPage from "./pages/locations/BranchesPage.jsx";
import WarehousesPage from "./pages/locations/WarehousesPage.jsx";
import StockPage from "./pages/inventory/StockPage.jsx";
import MovementsPage from "./pages/inventory/MovementsPage.jsx";
import AdjustmentsPage from "./pages/inventory/AdjustmentsPage.jsx";
import AdjustmentFormPage from "./pages/inventory/AdjustmentFormPage.jsx";
import AdjustmentDetailPage from "./pages/inventory/AdjustmentDetailPage.jsx";
import TransfersPage from "./pages/inventory/TransfersPage.jsx";
import TransferFormPage from "./pages/inventory/TransferFormPage.jsx";
import TransferDetailPage from "./pages/inventory/TransferDetailPage.jsx";
import CountsPage from "./pages/inventory/CountsPage.jsx";
import CountDetailPage from "./pages/inventory/CountDetailPage.jsx";
import SuppliersPage from "./pages/suppliers/SuppliersPage.jsx";
import SupplierFormPage from "./pages/suppliers/SupplierFormPage.jsx";
import SupplierDetailPage from "./pages/suppliers/SupplierDetailPage.jsx";
import RequisitionsPage from "./pages/purchases/RequisitionsPage.jsx";
import RequisitionFormPage from "./pages/purchases/RequisitionFormPage.jsx";
import RequisitionDetailPage from "./pages/purchases/RequisitionDetailPage.jsx";
import OrdersPage from "./pages/purchases/OrdersPage.jsx";
import OrderFormPage from "./pages/purchases/OrderFormPage.jsx";
import OrderDetailPage from "./pages/purchases/OrderDetailPage.jsx";
import OrderPrintPage from "./pages/purchases/OrderPrintPage.jsx";
import ReceiveGoodsPage from "./pages/purchases/ReceiveGoodsPage.jsx";
import { ReceiptsPage, ReceiptDetailPage } from "./pages/purchases/ReceiptsPages.jsx";
import { InvoicesPage, InvoiceFormPage, InvoiceDetailPage } from "./pages/purchases/InvoicesPages.jsx";
import { PaymentsPage, PaymentFormPage, PaymentDetailPage } from "./pages/purchases/PaymentsPages.jsx";
import { ReturnsPage, ReturnFormPage, ReturnDetailPage } from "./pages/purchases/ReturnsPages.jsx";
import PayablesPage from "./pages/purchases/PayablesPage.jsx";
import PosPage from "./pages/sales/PosPage.jsx";
import { SalesInvoicesPage, SalesInvoiceDetailPage, SalesInvoicePrintPage, ThermalReceiptPage } from "./pages/sales/InvoicesPages.jsx";
import { SalesQuotationsPage, SalesQuotationDetailPage, SalesQuotationPrintPage } from "./pages/sales/QuotationsPages.jsx";
import {
  ReceiptsPage as CustomerReceiptsPage, ReceiptFormPage as CustomerReceiptFormPage, ReceiptDetailPage as CustomerReceiptDetailPage,
  SalesReturnsPage, SalesReturnFormPage, SalesReturnDetailPage,
} from "./pages/sales/ReceiptsReturnsPages.jsx";
import { ReceivablesPage, CommissionPage, FollowUpsPage } from "./pages/sales/SalesReportsPages.jsx";
import { CustomersPage, CustomerFormPage, CustomerDetailPage } from "./pages/customers/CustomersPages.jsx";
import { SalesOrdersPage, SalesOrderFormPage, SalesOrderDetailPage, PendingDeliveriesPage } from "./pages/orders/OrdersPages.jsx";
import { DeliveriesPage, DeliveryDetailPage, DeliveryChallanPage } from "./pages/deliveries/DeliveriesPages.jsx";
import { VehiclesPage, DriversPage, TransportersPage } from "./pages/deliveries/FleetPages.jsx";
import {
  AccountingOverviewPage, ChartOfAccountsPage, AccountLedgerPage, DayBookPage, JournalDetailPage,
  ManualJournalsPage, ManualJournalFormPage, ManualJournalDetailPage, AccountingSettingsPage,
} from "./pages/accounting/AccountingPages.jsx";
import { ProfitLossPage, BalanceSheetPage, TrialBalancePage, GstSummaryPage } from "./pages/accounting/FinancialReportsPages.jsx";
import { ExpensesPage, ExpenseFormPage, ExpenseDetailPage, ExpenseReportPage } from "./pages/expenses/ExpensesPages.jsx";
import { EmployeesPage, EmployeeFormPage, EmployeeDetailPage, AttendancePage, LeavesPage } from "./pages/hr/EmployeesPages.jsx";
import { PayrollListPage, PayrollDetailPage, PayslipPage, AdvancesPage, HrSettingsPage, MyHrPage } from "./pages/hr/PayrollPages.jsx";
import { ReportsPage, ReportViewerPage } from "./pages/reports/ReportsPages.jsx";
import DelegationsPage from "./pages/approvals/DelegationsPage.jsx";
import { NotificationsPage, DocumentsPage } from "./pages/system/SystemPages.jsx";
import SettingsPage from "./pages/system/SettingsPage.jsx";
import { Card } from "./components/ui/Card.jsx";
import { EmptyState } from "./components/ui/Feedback.jsx";

function NotFound() {
  return (
    <Card>
      <EmptyState title="Page not found" action={<Link to="/" className="font-medium text-blue-600 hover:underline">Go to dashboard</Link>} />
    </Card>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />

      {/* Printable pages: logged in, but without the sidebar */}
      <Route path="/purchases/orders/:id/print" element={<RequireAuth><RequirePermission permission={["purchases.view", "purchases.receive"]}><OrderPrintPage /></RequirePermission></RequireAuth>} />
      <Route path="/sales/invoices/:id/print" element={<RequireAuth><RequirePermission permission={["sales.view", "pos.view"]}><SalesInvoicePrintPage /></RequirePermission></RequireAuth>} />
      <Route path="/sales/invoices/:id/receipt" element={<RequireAuth><RequirePermission permission={["sales.view", "pos.view"]}><ThermalReceiptPage /></RequirePermission></RequireAuth>} />
      <Route path="/hr/payroll/:id/payslip/:employeeId" element={<RequireAuth><PayslipPage /></RequireAuth>} />
      <Route path="/deliveries/:id/challan" element={<RequireAuth><RequirePermission permission="deliveries.view"><DeliveryChallanPage /></RequirePermission></RequireAuth>} />
      <Route path="/sales/quotations/:id/print" element={<RequireAuth><RequirePermission permission="sales.view"><SalesQuotationPrintPage /></RequirePermission></RequireAuth>} />

      {/* Everything else needs a logged-in staff user */}
      <Route
        element={
          <RequireAuth>
            <AdminLayout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="users" element={<RequirePermission permission="users.view"><UsersPage /></RequirePermission>} />
        <Route path="roles" element={<RequirePermission permission="roles.view"><RolesPage /></RequirePermission>} />
        <Route path="roles/:id" element={<RequirePermission permission={["roles.view", "roles.create"]}><RoleEditorPage /></RequirePermission>} />
        <Route path="audit-logs" element={<RequirePermission permission="audit.view"><AuditLogsPage /></RequirePermission>} />

        {/* Phase 2: approvals and catalog */}
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="approvals/rules" element={<RequirePermission permission="approvals.view"><ApprovalRulesPage /></RequirePermission>} />
        <Route path="approvals/delegations" element={<DelegationsPage />} />
        <Route path="approvals/:id" element={<ApprovalDetailPage />} />
        <Route path="categories" element={<RequirePermission permission="categories.view"><CategoriesPage /></RequirePermission>} />
        <Route path="brands" element={<RequirePermission permission="brands.view"><BrandsPage /></RequirePermission>} />
        <Route path="products" element={<RequirePermission permission="products.view"><ProductsPage /></RequirePermission>} />
        <Route path="products/new" element={<RequirePermission permission="products.create"><ProductFormPage /></RequirePermission>} />
        <Route path="products/:id" element={<RequirePermission permission="products.view"><ProductDetailPage /></RequirePermission>} />
        <Route path="products/:id/edit" element={<RequirePermission permission="products.edit"><ProductFormPage /></RequirePermission>} />

        {/* Phase 3: branches, warehouses, inventory */}
        <Route path="branches" element={<RequirePermission permission="branches.view"><BranchesPage /></RequirePermission>} />
        <Route path="warehouses" element={<RequirePermission permission="warehouses.view"><WarehousesPage /></RequirePermission>} />
        <Route path="inventory" element={<RequirePermission permission="inventory.view"><StockPage /></RequirePermission>} />
        <Route path="inventory/movements" element={<RequirePermission permission="inventory.view"><MovementsPage /></RequirePermission>} />
        <Route path="inventory/adjustments" element={<RequirePermission permission="inventory.view"><AdjustmentsPage /></RequirePermission>} />
        <Route path="inventory/adjustments/new" element={<RequirePermission permission="inventory.adjust"><AdjustmentFormPage /></RequirePermission>} />
        <Route path="inventory/adjustments/:id" element={<RequirePermission permission="inventory.view"><AdjustmentDetailPage /></RequirePermission>} />
        <Route path="inventory/adjustments/:id/edit" element={<RequirePermission permission="inventory.adjust"><AdjustmentFormPage /></RequirePermission>} />
        <Route path="inventory/transfers" element={<RequirePermission permission={["inventory.view", "inventory.transfer"]}><TransfersPage /></RequirePermission>} />
        <Route path="inventory/transfers/new" element={<RequirePermission permission="inventory.transfer"><TransferFormPage /></RequirePermission>} />
        <Route path="inventory/transfers/:id" element={<RequirePermission permission={["inventory.view", "inventory.transfer"]}><TransferDetailPage /></RequirePermission>} />
        <Route path="inventory/counts" element={<RequirePermission permission="inventory.view"><CountsPage /></RequirePermission>} />
        <Route path="inventory/counts/:id" element={<RequirePermission permission="inventory.view"><CountDetailPage /></RequirePermission>} />

        {/* Phase 4: suppliers and buying */}
        <Route path="suppliers" element={<RequirePermission permission={["suppliers.view", "accounting.view"]}><SuppliersPage /></RequirePermission>} />
        <Route path="suppliers/new" element={<RequirePermission permission="suppliers.create"><SupplierFormPage /></RequirePermission>} />
        <Route path="suppliers/:id" element={<RequirePermission permission={["suppliers.view", "accounting.view"]}><SupplierDetailPage /></RequirePermission>} />
        <Route path="suppliers/:id/edit" element={<RequirePermission permission="suppliers.edit"><SupplierFormPage /></RequirePermission>} />
        <Route path="purchases/requisitions" element={<RequirePermission permission={["purchases.view", "purchases.request"]}><RequisitionsPage /></RequirePermission>} />
        <Route path="purchases/requisitions/new" element={<RequirePermission permission={["purchases.request", "purchases.create"]}><RequisitionFormPage /></RequirePermission>} />
        <Route path="purchases/requisitions/:id" element={<RequirePermission permission={["purchases.view", "purchases.request"]}><RequisitionDetailPage /></RequirePermission>} />
        <Route path="purchases/requisitions/:id/edit" element={<RequirePermission permission={["purchases.request", "purchases.create"]}><RequisitionFormPage /></RequirePermission>} />
        <Route path="purchases/orders" element={<RequirePermission permission={["purchases.view", "purchases.receive"]}><OrdersPage /></RequirePermission>} />
        <Route path="purchases/orders/new" element={<RequirePermission permission="purchases.create"><OrderFormPage /></RequirePermission>} />
        <Route path="purchases/orders/:id" element={<RequirePermission permission={["purchases.view", "purchases.receive"]}><OrderDetailPage /></RequirePermission>} />
        <Route path="purchases/orders/:id/edit" element={<RequirePermission permission="purchases.create"><OrderFormPage /></RequirePermission>} />
        <Route path="purchases/orders/:id/receive" element={<RequirePermission permission="purchases.receive"><ReceiveGoodsPage /></RequirePermission>} />
        <Route path="purchases/orders/:id/invoice" element={<RequirePermission permission={["purchases.create", "accounting.create"]}><InvoiceFormPage /></RequirePermission>} />
        <Route path="purchases/receipts" element={<RequirePermission permission={["purchases.view", "purchases.receive"]}><ReceiptsPage /></RequirePermission>} />
        <Route path="purchases/receipts/:id" element={<RequirePermission permission={["purchases.view", "purchases.receive"]}><ReceiptDetailPage /></RequirePermission>} />
        <Route path="purchases/invoices" element={<RequirePermission permission={["purchases.view", "accounting.view"]}><InvoicesPage /></RequirePermission>} />
        <Route path="purchases/invoices/:id" element={<RequirePermission permission={["purchases.view", "accounting.view"]}><InvoiceDetailPage /></RequirePermission>} />
        <Route path="purchases/payments" element={<RequirePermission permission={["accounting.view", "purchases.view"]}><PaymentsPage /></RequirePermission>} />
        <Route path="purchases/payments/new" element={<RequirePermission permission="accounting.create"><PaymentFormPage /></RequirePermission>} />
        <Route path="purchases/payments/:id" element={<RequirePermission permission={["accounting.view", "purchases.view"]}><PaymentDetailPage /></RequirePermission>} />
        <Route path="purchases/returns" element={<RequirePermission permission="purchases.view"><ReturnsPage /></RequirePermission>} />
        <Route path="purchases/returns/new" element={<RequirePermission permission="purchases.create"><ReturnFormPage /></RequirePermission>} />
        <Route path="purchases/returns/:id" element={<RequirePermission permission="purchases.view"><ReturnDetailPage /></RequirePermission>} />
        <Route path="purchases/payables" element={<RequirePermission permission={["purchases.view", "accounting.view"]}><PayablesPage /></RequirePermission>} />

        {/* Phase 5: customers and selling */}
        <Route path="pos" element={<RequirePermission permission={["pos.view", "pos.create"]}><PosPage /></RequirePermission>} />
        <Route path="sales/invoices" element={<RequirePermission permission="sales.view"><SalesInvoicesPage /></RequirePermission>} />
        <Route path="sales/invoices/:id" element={<RequirePermission permission={["sales.view", "pos.view"]}><SalesInvoiceDetailPage /></RequirePermission>} />
        <Route path="sales/quotations" element={<RequirePermission permission="sales.view"><SalesQuotationsPage /></RequirePermission>} />
        <Route path="sales/quotations/:id" element={<RequirePermission permission="sales.view"><SalesQuotationDetailPage /></RequirePermission>} />
        <Route path="sales/receipts" element={<RequirePermission permission={["sales.view", "accounting.view"]}><CustomerReceiptsPage /></RequirePermission>} />
        <Route path="sales/receipts/new" element={<RequirePermission permission="sales.collect"><CustomerReceiptFormPage /></RequirePermission>} />
        <Route path="sales/receipts/:id" element={<RequirePermission permission={["sales.view", "accounting.view"]}><CustomerReceiptDetailPage /></RequirePermission>} />
        <Route path="sales/returns" element={<RequirePermission permission="sales.view"><SalesReturnsPage /></RequirePermission>} />
        <Route path="sales/returns/new" element={<RequirePermission permission="sales.return"><SalesReturnFormPage /></RequirePermission>} />
        <Route path="sales/returns/:id" element={<RequirePermission permission="sales.view"><SalesReturnDetailPage /></RequirePermission>} />
        <Route path="sales/receivables" element={<RequirePermission permission={["sales.view", "accounting.view"]}><ReceivablesPage /></RequirePermission>} />
        <Route path="sales/commission" element={<RequirePermission permission={["sales.view", "reports.view"]}><CommissionPage /></RequirePermission>} />
        <Route path="customers" element={<RequirePermission permission="customers.view"><CustomersPage /></RequirePermission>} />
        <Route path="customers/new" element={<RequirePermission permission="customers.create"><CustomerFormPage /></RequirePermission>} />
        <Route path="customers/follow-ups" element={<RequirePermission permission="customers.view"><FollowUpsPage /></RequirePermission>} />
        <Route path="customers/:id" element={<RequirePermission permission="customers.view"><CustomerDetailPage /></RequirePermission>} />
        <Route path="customers/:id/edit" element={<RequirePermission permission="customers.edit"><CustomerFormPage /></RequirePermission>} />

        {/* Phase 6: orders, deliveries, fleet */}
        <Route path="orders" element={<RequirePermission permission="orders.view"><SalesOrdersPage /></RequirePermission>} />
        <Route path="orders/new" element={<RequirePermission permission="orders.create"><SalesOrderFormPage /></RequirePermission>} />
        <Route path="orders/pending" element={<RequirePermission permission={["orders.view", "deliveries.create"]}><PendingDeliveriesPage /></RequirePermission>} />
        <Route path="orders/:id" element={<RequirePermission permission="orders.view"><SalesOrderDetailPage /></RequirePermission>} />
        <Route path="deliveries" element={<RequirePermission permission="deliveries.view"><DeliveriesPage /></RequirePermission>} />
        <Route path="deliveries/:id" element={<RequirePermission permission="deliveries.view"><DeliveryDetailPage /></RequirePermission>} />
        <Route path="fleet/vehicles" element={<RequirePermission permission="deliveries.view"><VehiclesPage /></RequirePermission>} />
        <Route path="fleet/drivers" element={<RequirePermission permission="deliveries.view"><DriversPage /></RequirePermission>} />
        <Route path="fleet/transporters" element={<RequirePermission permission="deliveries.view"><TransportersPage /></RequirePermission>} />

        {/* Phase 7: accounting & expenses */}
        <Route path="accounting" element={<RequirePermission permission="accounting.view"><AccountingOverviewPage /></RequirePermission>} />
        <Route path="accounting/accounts" element={<RequirePermission permission="accounting.view"><ChartOfAccountsPage /></RequirePermission>} />
        <Route path="accounting/accounts/:id" element={<RequirePermission permission="accounting.view"><AccountLedgerPage /></RequirePermission>} />
        <Route path="accounting/journals" element={<RequirePermission permission="accounting.view"><DayBookPage /></RequirePermission>} />
        <Route path="accounting/journals/:id" element={<RequirePermission permission="accounting.view"><JournalDetailPage /></RequirePermission>} />
        <Route path="accounting/manual-journals" element={<RequirePermission permission="accounting.view"><ManualJournalsPage /></RequirePermission>} />
        <Route path="accounting/manual-journals/new" element={<RequirePermission permission="accounting.create"><ManualJournalFormPage /></RequirePermission>} />
        <Route path="accounting/manual-journals/:id" element={<RequirePermission permission="accounting.view"><ManualJournalDetailPage /></RequirePermission>} />
        <Route path="accounting/settings" element={<RequirePermission permission={["accounting.edit", "accounting.approve"]}><AccountingSettingsPage /></RequirePermission>} />
        <Route path="accounting/reports" element={<Navigate to="/accounting/reports/profit-loss" replace />} />
        <Route path="accounting/reports/profit-loss" element={<RequirePermission permission={["accounting.view", "reports.view"]}><ProfitLossPage /></RequirePermission>} />
        <Route path="accounting/reports/balance-sheet" element={<RequirePermission permission={["accounting.view", "reports.view"]}><BalanceSheetPage /></RequirePermission>} />
        <Route path="accounting/reports/trial-balance" element={<RequirePermission permission={["accounting.view", "reports.view"]}><TrialBalancePage /></RequirePermission>} />
        <Route path="accounting/reports/gst" element={<RequirePermission permission={["accounting.view", "reports.view"]}><GstSummaryPage /></RequirePermission>} />
        <Route path="expenses" element={<RequirePermission permission="expenses.view"><ExpensesPage /></RequirePermission>} />
        <Route path="expenses/new" element={<RequirePermission permission="expenses.create"><ExpenseFormPage /></RequirePermission>} />
        <Route path="expenses/report" element={<RequirePermission permission={["expenses.edit", "expenses.approve", "accounting.view", "reports.view"]}><ExpenseReportPage /></RequirePermission>} />
        <Route path="expenses/:id" element={<RequirePermission permission="expenses.view"><ExpenseDetailPage /></RequirePermission>} />

        {/* Phase 8: HR & payroll */}
        <Route path="my-hr" element={<MyHrPage />} />
        <Route path="hr/employees" element={<RequirePermission permission={["employees.view", "hr.view"]}><EmployeesPage /></RequirePermission>} />
        <Route path="hr/employees/new" element={<RequirePermission permission="employees.create"><EmployeeFormPage /></RequirePermission>} />
        <Route path="hr/employees/:id" element={<RequirePermission permission={["employees.view", "hr.view"]}><EmployeeDetailPage /></RequirePermission>} />
        <Route path="hr/employees/:id/edit" element={<RequirePermission permission="employees.edit"><EmployeeFormPage /></RequirePermission>} />
        <Route path="hr/attendance" element={<RequirePermission permission="hr.view"><AttendancePage /></RequirePermission>} />
        <Route path="hr/leaves" element={<RequirePermission permission="hr.view"><LeavesPage /></RequirePermission>} />
        <Route path="hr/payroll" element={<RequirePermission permission={["hr.edit", "accounting.view"]}><PayrollListPage /></RequirePermission>} />
        <Route path="hr/payroll/:id" element={<RequirePermission permission={["hr.edit", "accounting.view"]}><PayrollDetailPage /></RequirePermission>} />
        <Route path="hr/advances" element={<RequirePermission permission={["hr.edit", "accounting.view"]}><AdvancesPage /></RequirePermission>} />
        <Route path="hr/settings" element={<RequirePermission permission="hr.view"><HrSettingsPage /></RequirePermission>} />

        {/* Phase 9: reports & exports */}
        <Route path="reports" element={<RequirePermission permission="reports.view"><ReportsPage /></RequirePermission>} />
        <Route path="reports/:key" element={<RequirePermission permission="reports.view"><ReportViewerPage /></RequirePermission>} />

        {/* Phase 10: notifications, documents, settings */}
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="documents" element={<RequirePermission permission="documents.view"><DocumentsPage /></RequirePermission>} />
        <Route path="settings" element={<RequirePermission permission="settings.view"><SettingsPage /></RequirePermission>} />

        {/* Modules from later phases */}
        {UPCOMING_ITEMS.map((item) => (
          <Route
            key={item.path}
            path={item.path.slice(1)}
            element={<RequirePermission permission={item.permission}><ComingSoonPage item={item} /></RequirePermission>}
          />
        ))}

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

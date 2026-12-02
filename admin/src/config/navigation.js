import {
  LayoutDashboard, CheckCircle2, Package, FolderTree, Tag, Boxes, Warehouse, ShoppingCart,
  Truck, Receipt, Calculator, ClipboardList, Users, PackageCheck, Landmark, Wallet,
  BadgeIndianRupee, IdCard, Building2, BarChart3, Bell, FileText, ScrollText, UserCog,
  ShieldCheck, Settings, ArrowLeftRight, ClipboardCheck, SlidersHorizontal, History,
  ClipboardPlus, FileSpreadsheet, HandCoins, Undo2, Scale, FileText as QuoteIcon, PhoneCall, Percent, Banknote,
  CalendarClock, Container, BookOpen, PieChart, NotebookPen, CalendarCheck, CalendarDays, UserRound,
} from "lucide-react";

// Sidebar menu. Each item:
//   path        - URL inside the ERP
//   permission  - shown only if the user has this permission (array = any of them, null = everyone)
//   phase       - which build phase delivers it (built: true = available now)
export const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", path: "/", icon: LayoutDashboard, permission: "dashboard.view", built: true },
      { label: "Approvals", path: "/approvals", icon: CheckCircle2, permission: null, built: true, badge: "approvals" },
      { label: "Notifications", path: "/notifications", icon: Bell, permission: null, built: true },
    ],
  },
  {
    label: "Catalog",
    items: [
      { label: "Products", path: "/products", icon: Package, permission: "products.view", built: true },
      { label: "Categories", path: "/categories", icon: FolderTree, permission: "categories.view", built: true },
      { label: "Brands", path: "/brands", icon: Tag, permission: "brands.view", built: true },
    ],
  },
  {
    label: "Stock",
    items: [
      { label: "Inventory", path: "/inventory", icon: Boxes, permission: "inventory.view", built: true, end: true },
      { label: "Adjustments", path: "/inventory/adjustments", icon: SlidersHorizontal, permission: "inventory.view", built: true },
      { label: "Transfers", path: "/inventory/transfers", icon: ArrowLeftRight, permission: "inventory.view", built: true },
      { label: "Stock counts", path: "/inventory/counts", icon: ClipboardCheck, permission: "inventory.view", built: true },
      { label: "Movements", path: "/inventory/movements", icon: History, permission: "inventory.view", built: true },
      { label: "Warehouses", path: "/warehouses", icon: Warehouse, permission: "warehouses.view", built: true },
    ],
  },
  {
    label: "Buying",
    items: [
      { label: "Purchase requests", path: "/purchases/requisitions", icon: ClipboardPlus, permission: ["purchases.view", "purchases.request"], built: true },
      { label: "Purchase orders", path: "/purchases/orders", icon: ShoppingCart, permission: ["purchases.view", "purchases.receive"], built: true },
      { label: "Goods receipts", path: "/purchases/receipts", icon: PackageCheck, permission: ["purchases.view", "purchases.receive"], built: true },
      { label: "Supplier bills", path: "/purchases/invoices", icon: FileSpreadsheet, permission: ["purchases.view", "accounting.view"], built: true },
      { label: "Payments", path: "/purchases/payments", icon: HandCoins, permission: ["accounting.view", "purchases.view"], built: true },
      { label: "Returns", path: "/purchases/returns", icon: Undo2, permission: "purchases.view", built: true },
      { label: "Payables", path: "/purchases/payables", icon: Scale, permission: ["purchases.view", "accounting.view"], built: true },
      { label: "Suppliers", path: "/suppliers", icon: Truck, permission: ["suppliers.view", "accounting.view"], built: true },
    ],
  },
  {
    label: "Selling",
    items: [
      { label: "POS", path: "/pos", icon: Calculator, permission: ["pos.view", "pos.create"], built: true },
      { label: "Sales invoices", path: "/sales/invoices", icon: Receipt, permission: "sales.view", built: true },
      { label: "Quotations", path: "/sales/quotations", icon: QuoteIcon, permission: "sales.view", built: true },
      { label: "Receipts", path: "/sales/receipts", icon: Banknote, permission: ["sales.view", "accounting.view"], built: true },
      { label: "Sales returns", path: "/sales/returns", icon: Undo2, permission: "sales.view", built: true },
      { label: "Receivables", path: "/sales/receivables", icon: Scale, permission: ["sales.view", "accounting.view"], built: true },
      { label: "Commission", path: "/sales/commission", icon: Percent, permission: ["sales.view", "reports.view"], built: true },
      { label: "Customers", path: "/customers", icon: Users, permission: "customers.view", built: true, end: true },
      { label: "Follow-ups", path: "/customers/follow-ups", icon: PhoneCall, permission: "customers.view", built: true },
    ],
  },
  {
    label: "Orders & Delivery",
    items: [
      { label: "Sales orders", path: "/orders", icon: ClipboardList, permission: "orders.view", built: true, end: true },
      { label: "Pending deliveries", path: "/orders/pending", icon: CalendarClock, permission: ["orders.view", "deliveries.create"], built: true },
      { label: "Deliveries", path: "/deliveries", icon: PackageCheck, permission: "deliveries.view", built: true },
      { label: "Fleet", path: "/fleet/vehicles", icon: Container, permission: "deliveries.view", built: true },
    ],
  },
  {
    label: "Finance",
    items: [
      { label: "Accounting", path: "/accounting", icon: Landmark, permission: "accounting.view", built: true, end: true },
      { label: "Day book", path: "/accounting/journals", icon: BookOpen, permission: "accounting.view", built: true },
      { label: "Journals", path: "/accounting/manual-journals", icon: NotebookPen, permission: "accounting.view", built: true },
      { label: "Financial reports", path: "/accounting/reports", icon: PieChart, permission: ["accounting.view", "reports.view"], built: true },
      { label: "Expenses", path: "/expenses", icon: Wallet, permission: "expenses.view", built: true, end: true },
    ],
  },
  {
    label: "People",
    items: [
      { label: "My HR", path: "/my-hr", icon: UserRound, permission: null, built: true },
      { label: "Employees", path: "/hr/employees", icon: IdCard, permission: ["employees.view", "hr.view"], built: true },
      { label: "Attendance", path: "/hr/attendance", icon: CalendarCheck, permission: "hr.view", built: true },
      { label: "Leave", path: "/hr/leaves", icon: CalendarDays, permission: "hr.view", built: true },
      { label: "Payroll", path: "/hr/payroll", icon: BadgeIndianRupee, permission: ["hr.edit", "accounting.view"], built: true },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Branches", path: "/branches", icon: Building2, permission: "branches.view", built: true },
      { label: "Reports", path: "/reports", icon: BarChart3, permission: "reports.view", built: true },
      { label: "Documents", path: "/documents", icon: FileText, permission: "documents.view", built: true },
      { label: "Audit Logs", path: "/audit-logs", icon: ScrollText, permission: "audit.view", built: true },
      { label: "User Management", path: "/users", icon: UserCog, permission: "users.view", built: true },
      { label: "Roles & Permissions", path: "/roles", icon: ShieldCheck, permission: "roles.view", built: true },
      { label: "System Settings", path: "/settings", icon: Settings, permission: "settings.view", built: true },
    ],
  },
];

// Flat list of modules that are not built yet (used to create "coming soon" routes).
export const UPCOMING_ITEMS = NAV_GROUPS.flatMap((g) => g.items).filter((item) => !item.built);

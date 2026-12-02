// ─────────────────────────────────────────────────────────────
// ERP permission catalog
//
// Each module has a list of actions. A permission is "module.action",
// e.g. "products.create". Roles store a list of these strings.
// The admin UI reads this catalog (GET /api/erp/roles/permissions)
// to draw the permission checkboxes, so this file is the single
// source of truth for what permissions exist.
// ─────────────────────────────────────────────────────────────

const CRUD = ["view", "create", "edit", "delete"];

export const MODULES = [
  { key: "dashboard", label: "Dashboard", group: "General", actions: ["view"] },
  { key: "approvals", label: "Approval Center", group: "General", actions: ["view", "approve"] },
  { key: "notifications", label: "Notifications", group: "General", actions: ["view"] },

  { key: "products", label: "Products", group: "Catalog", actions: [...CRUD, "approve", "export"] },
  { key: "categories", label: "Categories", group: "Catalog", actions: CRUD },
  { key: "brands", label: "Brands", group: "Catalog", actions: CRUD },

  { key: "inventory", label: "Inventory", group: "Stock", actions: ["view", "adjust", "transfer", "approve", "export"] },
  { key: "warehouses", label: "Warehouses", group: "Stock", actions: CRUD },

  // request = raise purchase requests only; receive = record goods arriving (GRN)
  { key: "purchases", label: "Purchases", group: "Buying", actions: [...CRUD, "approve", "export", "request", "receive"] },
  { key: "suppliers", label: "Suppliers", group: "Buying", actions: [...CRUD, "export"] },

  // collect = take customer payments; return = process sales returns; approve = mixed shades, cancel invoices
  { key: "sales", label: "Sales", group: "Selling", actions: [...CRUD, "approve", "export", "collect", "return"] },
  { key: "pos", label: "POS", group: "Selling", actions: ["view", "create"] },
  { key: "orders", label: "Orders", group: "Selling", actions: [...CRUD, "approve"] },
  { key: "customers", label: "Customers", group: "Selling", actions: [...CRUD, "export"] },
  { key: "deliveries", label: "Deliveries", group: "Selling", actions: CRUD },

  { key: "accounting", label: "Accounting", group: "Finance", actions: [...CRUD, "approve", "export"] },
  { key: "expenses", label: "Expenses", group: "Finance", actions: [...CRUD, "approve", "export"] },

  { key: "employees", label: "Employees", group: "People", actions: [...CRUD, "export"] },
  { key: "hr", label: "HR & Payroll", group: "People", actions: [...CRUD, "approve"] },

  // access_all = may see and act on every branch (otherwise only the user's assigned branches)
  { key: "branches", label: "Branches", group: "Administration", actions: [...CRUD, "access_all"] },
  { key: "reports", label: "Reports", group: "Administration", actions: ["view", "export"] },
  { key: "documents", label: "Documents", group: "Administration", actions: CRUD },
  { key: "audit", label: "Audit Logs", group: "Administration", actions: ["view", "export"] },
  { key: "users", label: "User Management", group: "Administration", actions: CRUD },
  { key: "roles", label: "Roles & Permissions", group: "Administration", actions: CRUD },
  { key: "settings", label: "System Settings", group: "Administration", actions: ["view", "edit"] },
];

export const ALL_PERMISSIONS = MODULES.flatMap((m) => m.actions.map((a) => `${m.key}.${a}`));

const ALL_SET = new Set(ALL_PERMISSIONS);

export function isValidPermission(permission) {
  return ALL_SET.has(permission);
}

// Helpers used to describe default roles compactly.
function all(moduleKey) {
  const mod = MODULES.find((m) => m.key === moduleKey);
  return mod ? mod.actions.map((a) => `${moduleKey}.${a}`) : [];
}

function only(moduleKey, ...actions) {
  return actions.map((a) => `${moduleKey}.${a}`).filter(isValidPermission);
}

function viewAll() {
  return MODULES.filter((m) => m.actions.includes("view")).map((m) => `${m.key}.view`);
}

// ─────────────────────────────────────────────────────────────
// Default (system) roles. They are created automatically the first
// time the server connects to MongoDB. The Super Admin can edit
// their permissions later, and can create extra custom roles.
// Super Admin itself is NOT a role: it is the isSuperAdmin flag on
// the user, which bypasses every permission check.
// ─────────────────────────────────────────────────────────────
export const DEFAULT_ROLES = [
  {
    slug: "main-admin",
    name: "Main Admin",
    description: "Runs the business day to day. Everything except system settings and role design.",
    permissions: ALL_PERMISSIONS.filter(
      (p) => (!p.startsWith("settings.") && !p.startsWith("roles.")) || p === "roles.view"
    ),
  },
  {
    slug: "branch-admin",
    name: "Branch Admin",
    description: "Manages one or more assigned branches.",
    permissions: [
      ...only("dashboard", "view"), ...only("approvals", "view"), ...only("notifications", "view"),
      ...only("products", "view", "create", "edit", "export"), ...only("categories", "view"), ...only("brands", "view"),
      ...only("inventory", "view", "adjust", "transfer", "export"), ...only("warehouses", "view"),
      ...only("purchases", "view", "create", "edit"), ...only("suppliers", "view"),
      ...all("sales"), ...all("pos"), ...all("orders"), ...all("customers"), ...all("deliveries"),
      ...only("expenses", "view", "create", "edit"), ...only("employees", "view"),
      ...only("reports", "view", "export"), ...only("documents", "view", "create"), ...only("users", "view"),
    ].filter((p) => p !== "sales.approve" && p !== "orders.approve"),
  },
  {
    slug: "store-manager",
    name: "Store Manager",
    description: "Runs a showroom: sales, customers and showroom stock.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("products", "view"), ...only("inventory", "view", "adjust"),
      ...only("sales", "view", "create", "edit", "export"), ...all("pos"), ...only("orders", "view", "create", "edit"),
      ...only("customers", "view", "create", "edit"), ...only("deliveries", "view", "create", "edit"),
      ...only("expenses", "view", "create"), ...only("reports", "view"),
    ],
  },
  {
    slug: "inventory-manager",
    name: "Inventory Manager",
    description: "Owns stock levels, batches, shades and transfers.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("products", "view", "create", "edit", "export"), ...only("categories", "view"), ...only("brands", "view"),
      ...only("inventory", "view", "adjust", "transfer", "export"), ...only("warehouses", "view", "edit"),
      ...only("purchases", "view"), ...only("reports", "view", "export"),
    ],
  },
  {
    slug: "purchase-manager",
    name: "Purchase Manager",
    description: "Raises and manages purchase requests, orders and GRNs.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("products", "view"), ...only("inventory", "view"),
      ...only("purchases", "view", "create", "edit", "export"), ...only("suppliers", "view", "create", "edit", "export"),
      ...only("reports", "view"), ...only("documents", "view", "create"),
    ],
  },
  {
    slug: "sales-manager",
    name: "Sales Manager",
    description: "Leads the sales team, quotations, orders and customers.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("products", "view"), ...only("inventory", "view"),
      ...only("sales", "view", "create", "edit", "export"), ...all("pos"), ...only("orders", "view", "create", "edit"),
      ...only("customers", "view", "create", "edit", "export"), ...only("deliveries", "view"),
      ...only("reports", "view", "export"), ...only("employees", "view"),
    ],
  },
  {
    slug: "accountant",
    name: "Accountant",
    description: "Books, ledgers, payments, expenses and financial reports.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("sales", "view", "export"), ...only("purchases", "view", "export"),
      ...only("customers", "view"), ...only("suppliers", "view"),
      ...only("accounting", "view", "create", "edit", "export"), ...only("expenses", "view", "create", "edit", "export"),
      ...only("reports", "view", "export"), ...only("documents", "view", "create"),
    ],
  },
  {
    slug: "cashier",
    name: "Cashier",
    description: "Takes payments at the counter.",
    permissions: [
      ...only("notifications", "view"), ...only("products", "view"),
      ...all("pos"), ...only("sales", "view", "create"), ...only("customers", "view", "create"),
    ],
  },
  {
    slug: "warehouse-manager",
    name: "Warehouse Manager",
    description: "Receives goods, dispatches orders and manages racks.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...only("products", "view"), ...only("inventory", "view", "adjust", "transfer"),
      ...only("warehouses", "view", "edit"), ...only("purchases", "view"),
      ...only("orders", "view"), ...only("deliveries", "view", "edit"),
    ],
  },
  {
    slug: "delivery-manager",
    name: "Delivery Manager",
    description: "Schedules vehicles, drivers and deliveries.",
    permissions: [
      ...only("notifications", "view"), ...only("orders", "view"),
      ...all("deliveries"), ...only("customers", "view"), ...only("documents", "view", "create"),
    ],
  },
  {
    slug: "hr-manager",
    name: "HR Manager",
    description: "Employees, attendance, leave and payroll.",
    permissions: [
      ...only("dashboard", "view"), ...only("notifications", "view"),
      ...all("employees"), ...only("hr", "view", "create", "edit"),
      ...only("reports", "view"), ...only("documents", "view", "create"),
    ],
  },
  {
    slug: "sales-executive",
    name: "Sales Executive",
    description: "Creates quotations and orders for their customers.",
    permissions: [
      ...only("notifications", "view"), ...only("products", "view"), ...only("inventory", "view"),
      ...only("sales", "view", "create"), ...only("orders", "view", "create"),
      ...only("customers", "view", "create", "edit"),
    ],
  },
  {
    slug: "customer-support",
    name: "Customer Support",
    description: "Handles customer queries, complaints and order status.",
    permissions: [
      ...only("notifications", "view"), ...only("products", "view"),
      ...only("orders", "view"), ...only("customers", "view", "edit"), ...only("deliveries", "view"),
    ],
  },
  {
    slug: "driver",
    name: "Driver",
    description: "Sees only the deliveries assigned to them: loads, dispatches and records proof of delivery.",
    permissions: [...only("notifications", "view"), ...only("deliveries", "view", "edit")],
  },
  {
    slug: "viewer-auditor",
    name: "Viewer / Auditor",
    description: "Read-only access to everything, including audit logs.",
    permissions: viewAll(),
  },
];

// ─────────────────────────────────────────────────────────────
// Role upgrades. When a new phase adds permissions, list here which
// built-in roles should get them. They are added ONCE to roles that
// already exist in the database (see seed/seedRoles.js), so anything
// the Super Admin removed earlier stays removed.
// ─────────────────────────────────────────────────────────────
export const ROLE_UPGRADES = [
  {
    version: 2, // Phase 3: branches & inventory
    add: {
      "main-admin": ["branches.access_all"],
      "viewer-auditor": ["branches.access_all"],
      accountant: ["branches.access_all", "inventory.view", "warehouses.view"],
      "inventory-manager": ["branches.access_all", "branches.view"],
      "purchase-manager": ["branches.access_all", "warehouses.view"],
      "hr-manager": ["branches.access_all", "branches.view"],
      "branch-admin": ["branches.view"],
      "store-manager": ["branches.view", "warehouses.view"],
      "warehouse-manager": ["branches.view"],
      "sales-manager": ["warehouses.view"],
    },
  },
  {
    version: 3, // Phase 4: buying
    add: {
      "main-admin": ["purchases.request", "purchases.receive"],
      "purchase-manager": ["purchases.request", "purchases.receive", "approvals.view", "approvals.approve", "suppliers.delete"],
      "inventory-manager": ["purchases.request", "purchases.receive", "suppliers.view"],
      "warehouse-manager": ["purchases.receive", "suppliers.view"],
      "store-manager": ["purchases.request"],
      "branch-admin": ["purchases.request", "purchases.receive"],
      accountant: ["purchases.receive"],
    },
  },
  {
    version: 4, // Phase 5: selling
    add: {
      "main-admin": ["sales.collect", "sales.return"],
      "branch-admin": ["sales.collect", "sales.return"],
      "store-manager": ["sales.collect", "sales.return", "sales.approve"],
      "sales-manager": ["sales.collect", "sales.return", "sales.approve", "customers.delete"],
      cashier: ["sales.collect", "customers.edit"],
      accountant: ["sales.collect", "customers.view"],
      "sales-executive": ["pos.view"],
      "customer-support": ["sales.view"],
    },
  },
  {
    version: 5, // Phase 6: orders & deliveries
    add: {
      "store-manager": ["deliveries.view", "deliveries.create", "deliveries.edit", "orders.approve"],
      "sales-manager": ["orders.approve", "deliveries.view"],
      "warehouse-manager": ["orders.view", "deliveries.view", "deliveries.edit", "branches.view"],
      "delivery-manager": ["dashboard.view", "orders.view", "branches.view", "warehouses.view"],
      "sales-executive": ["deliveries.view"],
      cashier: ["orders.view"],
      accountant: ["orders.view", "deliveries.view"],
    },
  },
  {
    version: 6, // Phase 7: accounting & expenses (every staff member can file an expense claim)
    add: {
      accountant: ["expenses.approve", "approvals.view", "branches.view", "accounting.approve"],
      "branch-admin": ["accounting.view"],
      "store-manager": ["expenses.edit"],
      cashier: ["expenses.view", "expenses.create"],
      "warehouse-manager": ["expenses.view", "expenses.create"],
      "delivery-manager": ["expenses.view", "expenses.create"],
      "sales-manager": ["expenses.view", "expenses.create"],
      "sales-executive": ["expenses.view", "expenses.create"],
      "purchase-manager": ["expenses.view", "expenses.create"],
      "inventory-manager": ["expenses.view", "expenses.create"],
      "hr-manager": ["expenses.view", "expenses.create"],
      "customer-support": ["expenses.view", "expenses.create"],
      driver: ["expenses.view", "expenses.create"],
    },
  },
  {
    version: 7, // Phase 8: HR & payroll
    add: {
      "hr-manager": ["hr.approve", "branches.view", "approvals.view"],
      "branch-admin": ["hr.view", "hr.create", "hr.approve"],
      "store-manager": ["employees.view", "hr.view", "hr.create", "hr.approve"],
      "warehouse-manager": ["employees.view", "hr.view", "hr.create"],
      accountant: ["employees.view", "hr.view"],
    },
  },
  {
    version: 8, // Phase 9: reports & exports
    add: {
      "store-manager": ["reports.export"],
      "purchase-manager": ["reports.export"],
      "hr-manager": ["reports.export"],
      "warehouse-manager": ["reports.view"],
      "delivery-manager": ["reports.view"],
    },
  },
  {
    version: 9, // Phase 10: documents & notifications
    add: {
      "main-admin": ["documents.edit", "documents.delete"],
      "branch-admin": ["documents.edit"],
      "store-manager": ["documents.view", "documents.create"],
      "purchase-manager": ["documents.edit"],
      "hr-manager": ["documents.edit"],
      accountant: ["documents.edit"],
      "delivery-manager": ["documents.edit"],
      "warehouse-manager": ["documents.view", "documents.create"],
      "inventory-manager": ["documents.view"],
      "sales-manager": ["documents.view", "documents.create", "notifications.view"],
      "customer-support": ["documents.view"],
    },
  },
];

export const LATEST_ROLE_VERSION = Math.max(1, ...ROLE_UPGRADES.map((u) => u.version));

// Fresh installs get the upgraded permissions straight away.
for (const upgrade of ROLE_UPGRADES) {
  for (const [slug, permissions] of Object.entries(upgrade.add)) {
    const role = DEFAULT_ROLES.find((r) => r.slug === slug);
    if (role) role.permissions = [...new Set([...role.permissions, ...permissions.filter(isValidPermission)])];
  }
}

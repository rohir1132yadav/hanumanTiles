// ─────────────────────────────────────────────────────────────
// Every kind of request that can need approval.
//
//   type      - unique id used in code ("module.action")
//   queue     - approval queue name shown in the Approval Center
//   phase     - build phase that implements it
//   hasAmount - true if the request carries a money amount
//               (used for multi-level rules such as "above ₹1,00,000
//               also needs the Super Admin")
//
// Only types whose phase <= CURRENT_PHASE are active. When a later
// phase is built, its types become active automatically.
// ─────────────────────────────────────────────────────────────

export const CURRENT_PHASE = 10;

export const APPROVAL_TYPES = [
  // Phase 2 - Products
  { type: "product.create", label: "New product", queue: "New products", module: "products", phase: 2 },
  { type: "product.update", label: "Product edit", queue: "Product edits", module: "products", phase: 2 },
  { type: "product.price_change", label: "Price change", queue: "Price changes", module: "products", phase: 2 },
  { type: "product.category_change", label: "Category change", queue: "Product edits", module: "products", phase: 2 },
  { type: "product.delete", label: "Product deletion", queue: "Data deletion", module: "products", phase: 2 },

  // Phase 3 - Stock, branches, warehouses
  { type: "inventory.adjustment", label: "Stock adjustment", queue: "Stock adjustments", module: "inventory", phase: 3, hasAmount: true },
  { type: "inventory.transfer", label: "Stock transfer", queue: "Stock transfers", module: "inventory", phase: 3 },
  { type: "branch.create", label: "Branch creation", queue: "Branch creation", module: "branches", phase: 3 },
  { type: "warehouse.create", label: "Warehouse creation", queue: "Warehouse creation", module: "warehouses", phase: 3 },

  // Phase 4 - Buying
  { type: "purchase.request", label: "Purchase request", queue: "Purchase requests", module: "purchases", phase: 4, hasAmount: true },
  { type: "purchase.order", label: "Purchase order", queue: "Purchase orders", module: "purchases", phase: 4, hasAmount: true },
  { type: "supplier.payment", label: "Supplier payment", queue: "Supplier payments", module: "purchases", phase: 4, hasAmount: true },
  { type: "purchase.return", label: "Purchase return", queue: "Purchase returns", module: "purchases", phase: 4, hasAmount: true },

  // Phase 5 - Selling
  { type: "sales.discount", label: "Sales discount", queue: "Sales discounts", module: "sales", phase: 5, hasAmount: true },
  { type: "sales.return", label: "Sales return", queue: "Sales returns", module: "sales", phase: 5, hasAmount: true },
  { type: "sales.refund", label: "Refund", queue: "Refunds", module: "sales", phase: 5, hasAmount: true },
  { type: "customer.credit_limit", label: "Customer credit limit", queue: "Customer credit limits", module: "customers", phase: 5, hasAmount: true },

  // Phase 7 - Finance
  { type: "expense.claim", label: "Expense claim", queue: "Expense claims", module: "expenses", phase: 7, hasAmount: true },
  { type: "finance.adjustment", label: "Financial adjustment", queue: "Financial adjustments", module: "accounting", phase: 7, hasAmount: true },

  // Phase 8 - HR
  { type: "hr.salary_change", label: "Salary change", queue: "Employee salary changes", module: "hr", phase: 8, hasAmount: true },
  { type: "hr.payroll", label: "Payroll", queue: "Payroll", module: "hr", phase: 8, hasAmount: true },

  // Phase 10 - Administration
  { type: "user.create", label: "Admin creation", queue: "Admin creation", module: "users", phase: 10 },
  { type: "user.permission_change", label: "Admin permission change", queue: "Admin permission changes", module: "users", phase: 10 },
  { type: "data.delete", label: "Data deletion", queue: "Data deletion", module: "settings", phase: 10 },
];

export function getApprovalType(type) {
  return APPROVAL_TYPES.find((t) => t.type === type) || null;
}

export function isActiveType(type) {
  const meta = getApprovalType(type);
  return Boolean(meta && meta.phase <= CURRENT_PHASE);
}

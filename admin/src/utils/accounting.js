// Labels for Phase 7: accounting & expenses.

export const ACCOUNT_TYPES = { asset: "Asset", liability: "Liability", equity: "Capital / equity", income: "Income", expense: "Expense" };

export const TYPE_ORDER = ["asset", "liability", "equity", "income", "expense"];

export const JOURNAL_KINDS = {
  sales: "Sale", sales_return: "Credit note", receipt: "Receipt", refund: "Refund",
  purchase: "Supplier bill", purchase_return: "Debit note", payment: "Supplier payment",
  stock: "Stock value", opening: "Opening balance", reversal: "Reversal", expense: "Expense",
  reimbursement: "Reimbursement", journal: "Manual journal", contra: "Cash / bank transfer",
};

export const PAYMENT_METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other" };

export const EXPENSE_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  approved: ["blue", "To reimburse"],
  paid: ["green", "Paid"],
  rejected: ["red", "Rejected"],
  cancelled: ["slate", "Cancelled"],
};

export const MJ_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  posted: ["green", "Posted"],
  reversed: ["slate", "Reversed"],
  rejected: ["red", "Rejected"],
  cancelled: ["slate", "Cancelled"],
};

export const GST_RATES = [0, 5, 12, 18, 28];

export const firstOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString("en-CA");
};
export const todayIso = () => new Date().toLocaleDateString("en-CA");

/** Where an automatic journal came from → admin page. */
export function refLink(ref) {
  if (!ref?.id) return null;
  const map = {
    SalesInvoice: "/sales/invoices/", CustomerReceipt: "/sales/receipts/", SalesReturn: "/sales/returns/",
    PurchaseInvoice: "/purchases/invoices/", SupplierPayment: "/purchases/payments/", PurchaseReturn: "/purchases/returns/",
    GoodsReceipt: "/purchases/receipts/", StockAdjustment: "/inventory/adjustments/", StockTransfer: "/inventory/transfers/",
    Expense: "/expenses/", ManualJournal: "/accounting/manual-journals/", Customer: "/customers/", Supplier: "/suppliers/",
    Account: "/accounting/accounts/",
  };
  return map[ref.type] ? `${map[ref.type]}${ref.id}` : null;
}

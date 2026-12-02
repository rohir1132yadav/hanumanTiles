// Same maths as the backend (purchaseService.computeLine / computeTotals),
// used to show totals live while typing. The server always recalculates.

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function computeLine({ quantity, unitPrice, discountPercent = 0, taxRate = 0 }) {
  const gross = r2(Number(quantity) * Number(unitPrice));
  const discount = r2((gross * Number(discountPercent || 0)) / 100);
  const taxable = r2(gross - discount);
  const taxAmount = r2((taxable * Number(taxRate || 0)) / 100);
  return { gross, discount, taxable, taxAmount, lineTotal: r2(taxable + taxAmount) };
}

export function computeTotals(lines, charges = {}, taxType = "intra") {
  let gross = 0;
  let discount = 0;
  let taxable = 0;
  let tax = 0;
  for (const line of lines) {
    if (!(Number(line.quantity) > 0)) continue;
    const c = computeLine(line);
    gross += c.gross;
    discount += c.discount;
    taxable += c.taxable;
    tax += c.taxAmount;
  }
  tax = r2(tax);
  const chargesTotal = r2(["freight", "loading", "unloading", "other"].reduce((s, k) => s + (Number(charges?.[k]) || 0), 0));
  const half = r2(tax / 2);
  return {
    gross: r2(gross), discount: r2(discount), taxable: r2(taxable),
    cgst: taxType === "intra" ? half : 0, sgst: taxType === "intra" ? r2(tax - half) : 0, igst: taxType === "inter" ? tax : 0,
    tax, charges: chargesTotal, grandTotal: r2(taxable + tax + chargesTotal),
  };
}

/** Same state = CGST+SGST ("intra"), different state = IGST ("inter") */
export function taxTypeFor(supplierState, branchState) {
  const a = String(supplierState || "").trim().toLowerCase();
  const b = String(branchState || "").trim().toLowerCase();
  return a && b && a !== b ? "inter" : "intra";
}

export const PURCHASE_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  approved: ["blue", "Approved"],
  ordered: ["green", "Ordered"],
  partially_received: ["amber", "Partly received"],
  received: ["green", "Received"],
  closed: ["slate", "Closed"],
  rejected: ["red", "Rejected"],
  cancelled: ["slate", "Cancelled"],
  unpaid: ["amber", "Unpaid"],
  partially_paid: ["blue", "Part paid"],
  paid: ["green", "Paid"],
  completed: ["green", "Completed"],
  selected: ["green", "Selected"],
  active: ["green", "Active"],
  inactive: ["slate", "Inactive"],
};

export const PAYMENT_METHODS = { cash: "Cash", bank_transfer: "Bank transfer", cheque: "Cheque", upi: "UPI", other: "Other" };

export const PRIORITY = { low: ["slate", "Low"], normal: ["blue", "Normal"], urgent: ["red", "Urgent"] };

export const GST_RATES = [0, 5, 12, 18, 28, 40];

export const today = () => new Date().toISOString().slice(0, 10);

// Empty line for PricedLinesEditor
export const newPricedLine = (patch = {}) => ({
  key: Math.random().toString(36).slice(2),
  product: null, quantity: "", unitPrice: "", discountPercent: "0", taxRate: "18", leadTimeDays: "",
  ...patch,
});

/** Lines -> API body */
export const pricedLinesPayload = (lines) =>
  lines.map((l) => ({
    product: l.product?._id, quantity: l.quantity, unitPrice: l.unitPrice,
    discountPercent: l.discountPercent || 0, taxRate: l.taxRate, leadTimeDays: l.leadTimeDays,
  }));

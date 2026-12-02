import { computeLine } from "./purchases.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Same as the server's computeSalesTotals: GST split and rounding to the nearest rupee. */
export function computeSalesTotals(lines, charges = {}, taxType = "intra") {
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
  const chargesTotal = r2(["delivery", "loading", "other"].reduce((s, k) => s + (Number(charges?.[k]) || 0), 0));
  const raw = r2(taxable + tax + chargesTotal);
  const grandTotal = Math.round(raw);
  const half = r2(tax / 2);
  return {
    gross: r2(gross), discount: r2(discount), taxable: r2(taxable),
    cgst: taxType === "intra" ? half : 0, sgst: taxType === "intra" ? r2(tax - half) : 0, igst: taxType === "inter" ? tax : 0,
    tax, charges: chargesTotal, roundOff: r2(grandTotal - raw), grandTotal,
  };
}

export const CUSTOMER_TYPES = {
  retail: "Retail", contractor: "Contractor", builder: "Builder", architect: "Architect", interior_designer: "Interior designer",
  dealer: "Dealer", distributor: "Distributor", construction_company: "Construction company",
};

export const PRICE_LEVELS = { retail: "Retail price", wholesale: "Wholesale price", dealer: "Dealer price" };

export const RECEIPT_METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other" };

export const SALES_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  unpaid: ["amber", "Unpaid"],
  partially_paid: ["blue", "Part paid"],
  paid: ["green", "Paid"],
  rejected: ["red", "Rejected"],
  cancelled: ["slate", "Cancelled"],
  open: ["blue", "Open"],
  converted: ["green", "Converted"],
  lost: ["slate", "Lost"],
  posted: ["green", "Received"],
  completed: ["green", "Completed"],
  partial: ["amber", "Part returned"],
  full: ["red", "Fully returned"],
};

export const ACTIVITY_TYPES = {
  note: "Note", call: "Call", visit: "Visit", follow_up: "Follow-up", complaint: "Complaint", feedback: "Feedback",
};

/**
 * Tile calculator: boxes needed for an area.
 * area in sq ft, wastage % (cutting/breakage), sqftPerBox from the product.
 */
export function tileBoxes({ areaSqft, wastagePercent = 10, sqftPerBox, piecesPerBox }) {
  const area = Number(areaSqft) || 0;
  const per = Number(sqftPerBox) || 0;
  if (!(area > 0 && per > 0)) return null;
  const needed = area * (1 + (Number(wastagePercent) || 0) / 100);
  const boxes = Math.ceil(needed / per - 1e-9);
  return {
    needed: r2(needed), boxes, covers: r2(boxes * per),
    pieces: piecesPerBox ? boxes * piecesPerBox : null,
  };
}

// ── Amount in words (Indian system: lakh, crore) ──
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}

function threeDigits(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? twoDigits(rest) : ""].filter(Boolean).join(" ");
}

export function amountInWords(amount) {
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  let rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  if (rupees === 0 && paise === 0) return "Rupees Zero Only";

  const parts = [];
  const crore = Math.floor(rupees / 1e7);
  rupees %= 1e7;
  const lakh = Math.floor(rupees / 1e5);
  rupees %= 1e5;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rupees) parts.push(threeDigits(rupees));

  return `Rupees ${parts.join(" ") || "Zero"}${paise ? ` and ${twoDigits(paise)} Paise` : ""} Only`;
}

export const waLink = (mobile, message) => `https://wa.me/91${String(mobile || "").replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(message)}`;

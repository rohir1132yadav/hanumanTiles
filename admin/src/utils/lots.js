// Same wording as the backend's lotLabel(), for showing which pile of stock.
export function lotLabel(info = {}) {
  const parts = [];
  if (info.batchNumber) parts.push(`Batch ${info.batchNumber}`);
  if (info.shadeNumber) parts.push(`Shade ${info.shadeNumber}`);
  if (info.calibration) parts.push(`Cal ${info.calibration}`);
  if (info.lotNumber) parts.push(`Lot ${info.lotNumber}`);
  if (info.bundleNumber) parts.push(`Bundle ${info.bundleNumber}`);
  if (info.slabNumber) parts.push(`Slab ${info.slabNumber}`);
  if (info.location) parts.push(`@ ${info.location}`);
  if (info.condition && info.condition !== "good") parts.push(info.condition);
  return parts.length ? parts.join(" · ") : "No batch";
}

const UNIT = { piece: "pc", box: "box", sqft: "sq ft", sqm: "sq m", slab: "slab", kg: "kg", tonne: "t", set: "set", carton: "ctn" };
export const unitShort = (u) => UNIT[u] || u || "";

export function formatQty(value, unit) {
  const n = Math.round((Number(value) || 0) * 1000) / 1000;
  return `${n.toLocaleString("en-IN")} ${unitShort(unit)}`.trim();
}

export const WHOLE_UNITS = ["piece", "box", "slab", "set", "carton"];

export const ADJUSTMENT_TYPES = {
  opening: { label: "Opening stock", hint: "First entry of stock into a warehouse", direction: "in" },
  increase: { label: "Stock increase", hint: "Found stock or a correction upward", direction: "in" },
  decrease: { label: "Stock decrease", hint: "Lost, stolen or a correction downward", direction: "out" },
  damage: { label: "Mark as damaged", hint: "Breakage: moves good stock to damaged (same batch & shade)", direction: "out" },
  write_off: { label: "Write off damaged", hint: "Removes damaged stock that will not be sold", direction: "out" },
  count: { label: "Stock count correction", hint: "Created from a physical count", direction: null },
};

export const ADJUSTMENT_REASONS = {
  opening: ["Opening stock", "Stock brought from old system"],
  increase: ["Found during inspection", "Data entry correction", "Supplier sent extra", "Other"],
  decrease: ["Lost / missing", "Theft", "Sample given", "Data entry correction", "Other"],
  damage: ["Breakage in warehouse", "Breakage while loading", "Manufacturing defect", "Water damage", "Other"],
  write_off: ["Scrapped", "Returned to supplier as defective", "Disposed", "Other"],
};

export const DOC_STATUS = {
  pending_approval: ["amber", "Waiting approval"],
  changes_requested: ["violet", "Changes requested"],
  applied: ["green", "Applied"],
  approved: ["blue", "Ready to dispatch"],
  in_transit: ["amber", "In transit"],
  received: ["green", "Received"],
  rejected: ["red", "Rejected"],
  cancelled: ["slate", "Cancelled"],
  in_progress: ["blue", "Counting"],
  submitted: ["green", "Submitted"],
  active: ["green", "Active"],
  inactive: ["slate", "Inactive"],
};

export const MOVEMENT_LABELS = {
  opening: "Opening stock", adjustment_in: "Adjustment in", adjustment_out: "Adjustment out",
  damage_out: "Moved to damaged", damage_in: "Received as damaged", write_off: "Written off",
  transfer_out: "Transfer out", transfer_in: "Transfer in", count_in: "Count correction in", count_out: "Count correction out",
  purchase_in: "Purchase", purchase_return_out: "Purchase return", sale_out: "Sale", sales_return_in: "Sales return",
};

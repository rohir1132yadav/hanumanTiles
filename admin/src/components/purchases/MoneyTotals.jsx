import { formatCurrency } from "../../utils/format.js";

// Totals box: taxable, GST split, charges, grand total
export default function MoneyTotals({ totals, taxType = "intra", extra = [] }) {
  if (!totals) return null;
  const rows = [
    ["Gross", totals.gross],
    totals.discount ? ["Discount", -totals.discount] : null,
    ["Taxable value", totals.taxable],
    ...(taxType === "inter" ? [["IGST", totals.igst]] : [["CGST", totals.cgst], ["SGST", totals.sgst]]),
    totals.charges ? ["Freight & charges", totals.charges] : null,
  ].filter(Boolean);

  return (
    <dl className="tabular space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-6 text-slate-600">
          <dt>{label}</dt>
          <dd>{formatCurrency(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-6 border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
        <dt>Grand total</dt>
        <dd>{formatCurrency(totals.grandTotal)}</dd>
      </div>
      {extra.map(([label, value, tone]) => (
        <div key={label} className={`flex justify-between gap-6 ${tone || "text-slate-600"}`}>
          <dt>{label}</dt>
          <dd>{formatCurrency(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

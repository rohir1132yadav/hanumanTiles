import { Plus, Trash2 } from "lucide-react";
import Button from "../ui/Button.jsx";
import { Input, Select } from "../ui/Field.jsx";
import ProductPicker from "../inventory/ProductPicker.jsx";
import { computeLine, GST_RATES, newPricedLine } from "../../utils/purchases.js";
import { formatCurrency } from "../../utils/format.js";

/**
 * Lines with product, quantity, price, discount and GST, with a live line total.
 * lines: [{ key, product: {_id,name,sku}, quantity, unitPrice, discountPercent, taxRate, leadTimeDays? }]
 */
export default function PricedLinesEditor({ lines, onChange, showLeadTime = false, lockProducts = false }) {
  const update = (key, patch) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <div className="space-y-3">
      <div className="hidden grid-cols-[3fr_1fr_1fr_0.8fr_0.8fr_1fr_auto] gap-2 px-1 text-xs font-medium uppercase tracking-wide text-slate-500 lg:grid">
        <span>Product</span><span>Qty (stock unit)</span><span>Unit price ₹</span><span>Disc %</span><span>GST %</span><span className="text-right">Line total</span><span />
      </div>
      {lines.map((line) => {
        const total = Number(line.quantity) > 0 && line.unitPrice !== "" ? computeLine(line).lineTotal : 0;
        return (
          <div key={line.key} className="grid gap-2 rounded-lg border border-slate-200 p-2 lg:grid-cols-[3fr_1fr_1fr_0.8fr_0.8fr_1fr_auto] lg:items-center lg:border-0 lg:p-0">
            <ProductPicker value={line.product} disabled={lockProducts} onChange={(p) => update(line.key, { product: p })} />
            <Input type="number" min="0" step="any" placeholder="Qty" aria-label="Quantity" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} />
            <Input type="number" min="0" step="0.01" placeholder="Price" aria-label="Unit price" value={line.unitPrice} onChange={(e) => update(line.key, { unitPrice: e.target.value })} />
            <Input type="number" min="0" max="100" step="0.1" aria-label="Discount %" value={line.discountPercent} onChange={(e) => update(line.key, { discountPercent: e.target.value })} />
            <Select aria-label="GST %" value={String(line.taxRate)} onChange={(e) => update(line.key, { taxRate: e.target.value })}>
              {GST_RATES.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
            </Select>
            <span className="tabular text-right text-sm font-medium text-slate-900">{formatCurrency(total)}</span>
            <Button variant="ghost" icon={Trash2} aria-label="Remove line" disabled={lines.length === 1 || lockProducts} onClick={() => onChange(lines.filter((l) => l.key !== line.key))} />
            {showLeadTime && (
              <div className="flex items-center gap-2 text-xs text-slate-500 lg:col-span-7">
                Lead time
                <Input type="number" min="0" className="h-8 w-20" value={line.leadTimeDays} onChange={(e) => update(line.key, { leadTimeDays: e.target.value })} aria-label="Lead time days" /> days
              </div>
            )}
          </div>
        );
      })}
      {!lockProducts && <Button size="sm" variant="secondary" icon={Plus} onClick={() => onChange([...lines, newPricedLine()])}>Add line</Button>}
    </div>
  );
}

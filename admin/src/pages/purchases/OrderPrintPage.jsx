import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Printer } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import Button from "../../components/ui/Button.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { unitShort } from "../../utils/lots.js";
import { useCompany } from "../../utils/company.js";

const address = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");

// A clean purchase order to print or "Save as PDF" and send to the supplier.
export default function OrderPrintPage() {
  const { id } = useParams();
  const [po, setPo] = useState(null);
  const [error, setError] = useState("");
  const company = useCompany();

  useEffect(() => {
    api.get(`/purchases/orders/${id}`).then((res) => setPo(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!po) return <Spinner />;
  const t = po.totals;

  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto max-w-4xl p-8 text-sm text-slate-900">
        <div className="mb-6 flex justify-end print:hidden">
          <Button icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button>
        </div>

        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <p className="text-xl font-bold">{company.name}</p>
            <p>{po.branch.name}</p>
            {po.branch.address && <p className="text-slate-600">{address(po.branch.address)}</p>}
            {po.branch.gstin && <p>GSTIN: {po.branch.gstin}</p>}
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-wide">PURCHASE ORDER</p>
            <p className="mt-1 font-semibold">{po.number}</p>
            <p>Date: {formatDate(po.orderDate)}</p>
            {po.expectedDate && <p>Deliver by: {formatDate(po.expectedDate)}</p>}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Supplier</p>
            <p className="font-semibold">{po.supplier.companyName || po.supplier.name}</p>
            <p className="text-slate-600">{address(po.supplier.address)}</p>
            {po.supplier.gstin && <p>GSTIN: {po.supplier.gstin}</p>}
            {po.supplier.phone && <p>Phone: {po.supplier.phone}</p>}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Deliver to</p>
            <p className="font-semibold">{po.warehouse.name}</p>
            <p className="text-slate-600">{po.warehouse.address || address(po.branch.address)}</p>
            <p className="mt-2">Payment terms: {po.paymentTermsDays} days</p>
          </div>
        </div>

        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-y border-slate-900 text-left text-xs uppercase">
              <th className="py-2 pr-2">#</th><th className="py-2 pr-2">Item</th><th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th><th className="py-2 pr-2 text-right">Disc</th><th className="py-2 pr-2 text-right">GST</th><th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {po.lines.map((l, i) => (
              <tr key={l._id} className="border-b border-slate-200">
                <td className="py-2 pr-2">{i + 1}</td>
                <td className="py-2 pr-2"><p className="font-medium">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                <td className="tabular py-2 pr-2 text-right">{l.quantity} {unitShort(l.unit)}</td>
                <td className="tabular py-2 pr-2 text-right">{formatCurrency(l.unitPrice)}</td>
                <td className="tabular py-2 pr-2 text-right">{l.discountPercent ? `${l.discountPercent}%` : "-"}</td>
                <td className="tabular py-2 pr-2 text-right">{l.taxRate}%</td>
                <td className="tabular py-2 text-right">{formatCurrency(l.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex justify-end">
          <dl className="tabular w-72 space-y-1">
            <div className="flex justify-between"><dt>Taxable value</dt><dd>{formatCurrency(t.taxable)}</dd></div>
            {po.taxType === "inter" ? (
              <div className="flex justify-between"><dt>IGST</dt><dd>{formatCurrency(t.igst)}</dd></div>
            ) : (
              <>
                <div className="flex justify-between"><dt>CGST</dt><dd>{formatCurrency(t.cgst)}</dd></div>
                <div className="flex justify-between"><dt>SGST</dt><dd>{formatCurrency(t.sgst)}</dd></div>
              </>
            )}
            {t.charges > 0 && <div className="flex justify-between"><dt>Freight & charges</dt><dd>{formatCurrency(t.charges)}</dd></div>}
            <div className="flex justify-between border-t border-slate-900 pt-1 text-base font-bold"><dt>Total</dt><dd>{formatCurrency(t.grandTotal)}</dd></div>
          </dl>
        </div>

        {(po.terms || po.notes) && (
          <div className="mt-6 space-y-2">
            {po.notes && <p><span className="font-semibold">Notes: </span>{po.notes}</p>}
            {po.terms && <p><span className="font-semibold">Terms: </span>{po.terms}</p>}
          </div>
        )}
        <p className="mt-6 text-xs text-slate-600">Please supply the full quantity of each item from a single batch and shade, and mention this PO number on your invoice and delivery challan.</p>

        <div className="mt-16 flex justify-end">
          <div className="w-56 border-t border-slate-900 pt-1 text-center text-xs">Authorised signatory</div>
        </div>
      </div>
    </div>
  );
}

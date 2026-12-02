import { Printer } from "lucide-react";
import Button from "../ui/Button.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { lotLabel, unitShort } from "../../utils/lots.js";
import { amountInWords } from "../../utils/sales.js";
import { useCompany, companyAddress } from "../../utils/company.js";

const address = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");

/**
 * A4 GST document: "TAX INVOICE" or "QUOTATION".
 * doc: invoice or quotation from the API (branch populated).
 */
export default function DocumentPrint({ doc, title, numberLabel = "Invoice no.", dateValue, extraMeta = [], customer, footerNote }) {
  const t = doc.totals;
  const company = useCompany();
  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto max-w-4xl p-8 text-sm text-slate-900">
        <div className="mb-6 flex justify-end print:hidden">
          <Button icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button>
        </div>

        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            {company.logoUrl && <img src={company.logoUrl} alt="" className="mb-1 h-12 object-contain" />}
            <p className="text-xl font-bold">{company.name}</p>
            {company.legalName && <p className="text-xs text-slate-600">{company.legalName}</p>}
            <p>{doc.branch?.name}</p>
            <p className="text-slate-600">{address(doc.branch?.address) || companyAddress(company)}</p>
            {(doc.branch?.gstin || company.gstin) && <p>GSTIN: {doc.branch?.gstin || company.gstin}</p>}
            {doc.branch?.phone && <p>Phone: {doc.branch.phone}</p>}
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-wide">{title}</p>
            <p className="mt-1">{numberLabel}: <span className="font-semibold">{doc.number}</span></p>
            <p>Date: {formatDate(dateValue)}</p>
            {extraMeta.map(([label, value]) => value && <p key={label}>{label}: {value}</p>)}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Bill to</p>
            <p className="font-semibold">{customer.name}</p>
            {customer.address && <p className="text-slate-600">{customer.address}</p>}
            {customer.mobile && <p>Mobile: {customer.mobile}</p>}
            {customer.gstin && <p>GSTIN: {customer.gstin}</p>}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Place of supply</p>
            <p>{doc.placeOfSupply || doc.branch?.address?.state || "-"}</p>
            <p className="mt-1 text-slate-600">{doc.taxType === "inter" ? "Inter-state supply (IGST)" : "Intra-state supply (CGST + SGST)"}</p>
          </div>
        </div>

        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-y border-slate-900 text-left text-xs uppercase">
              <th className="py-2 pr-2">#</th><th className="py-2 pr-2">Item</th><th className="py-2 pr-2">HSN</th>
              <th className="py-2 pr-2 text-right">Qty</th><th className="py-2 pr-2 text-right">Rate</th>
              <th className="py-2 pr-2 text-right">Disc</th><th className="py-2 pr-2 text-right">GST</th><th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l, i) => (
              <tr key={l._id} className="border-b border-slate-200 align-top">
                <td className="py-2 pr-2">{i + 1}</td>
                <td className="py-2 pr-2">
                  <p className="font-medium">{l.productName}</p>
                  <p className="text-xs text-slate-500">{l.sku}{l.lotInfo ? ` · ${lotLabel(l.lotInfo)}` : ""}</p>
                </td>
                <td className="py-2 pr-2">{l.hsnCode || "-"}</td>
                <td className="tabular py-2 pr-2 text-right">
                  {l.quantity} {unitShort(l.unit)}
                  {l.priceUnitQty ? <span className="block text-xs text-slate-500">{l.priceUnitQty} {unitShort(l.priceUnit)}</span> : null}
                </td>
                <td className="tabular py-2 pr-2 text-right">{formatCurrency(l.unitPrice)}</td>
                <td className="tabular py-2 pr-2 text-right">{l.discountPercent ? `${l.discountPercent}%` : "-"}</td>
                <td className="tabular py-2 pr-2 text-right">{l.taxRate}%</td>
                <td className="tabular py-2 text-right">{formatCurrency(l.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex justify-between gap-8">
          <p className="max-w-sm self-end text-xs text-slate-600"><span className="font-semibold text-slate-900">Amount in words: </span>{amountInWords(t.grandTotal)}</p>
          <dl className="tabular w-72 space-y-1">
            <div className="flex justify-between"><dt>Taxable value</dt><dd>{formatCurrency(t.taxable)}</dd></div>
            {doc.taxType === "inter" ? (
              <div className="flex justify-between"><dt>IGST</dt><dd>{formatCurrency(t.igst)}</dd></div>
            ) : (
              <>
                <div className="flex justify-between"><dt>CGST</dt><dd>{formatCurrency(t.cgst)}</dd></div>
                <div className="flex justify-between"><dt>SGST</dt><dd>{formatCurrency(t.sgst)}</dd></div>
              </>
            )}
            {t.charges > 0 && <div className="flex justify-between"><dt>Delivery & charges</dt><dd>{formatCurrency(t.charges)}</dd></div>}
            {t.roundOff ? <div className="flex justify-between"><dt>Round off</dt><dd>{formatCurrency(t.roundOff)}</dd></div> : null}
            <div className="flex justify-between border-t border-slate-900 pt-1 text-base font-bold"><dt>Total</dt><dd>{formatCurrency(t.grandTotal)}</dd></div>
          </dl>
        </div>

        {footerNote && <div className="mt-6 text-xs text-slate-600">{footerNote}</div>}
        {company.bank?.accountNumber && <p className="mt-3 text-xs text-slate-600">Bank: {company.bank.name} · A/c {company.bank.accountNumber} · IFSC {company.bank.ifsc}{company.bank.upi ? ` · UPI ${company.bank.upi}` : ""}</p>}
        {company.invoiceTerms && <p className="mt-2 whitespace-pre-line text-[11px] text-slate-500">{company.invoiceTerms}</p>}
        <p className="mt-4 text-xs text-slate-500">Tiles of different batches/shades may vary slightly in colour. Please check batch and shade before fixing. Goods once fixed cannot be returned.</p>

        <div className="mt-16 flex justify-between text-xs">
          <div className="w-56 border-t border-slate-900 pt-1 text-center">Customer signature</div>
          <div className="w-56 border-t border-slate-900 pt-1 text-center">For {company.name} (Authorised signatory)</div>
        </div>
      </div>
    </div>
  );
}

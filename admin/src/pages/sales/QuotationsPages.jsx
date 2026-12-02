import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, FileText, Printer, Receipt, XCircle } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import DocumentPrint from "../../components/sales/DocumentPrint.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty, unitShort } from "../../utils/lots.js";
import { SALES_STATUS } from "../../utils/sales.js";

const address = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");
const customerOf = (q) => ({
  name: q.customer ? q.customer.businessName || q.customer.name : q.prospect?.name,
  mobile: q.customer?.mobile || q.prospect?.mobile,
  gstin: q.customer?.gstin,
  address: address(q.customer?.billingAddress),
});

export function SalesQuotationsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Sales quotations"
      subtitle="Price offers to customers and prospects. Build them at the POS with “Save as quotation”."
      actions={can("sales.create") && <Button icon={FileText} onClick={() => navigate("/pos")}>New quotation (POS)</Button>}
      endpoint="/sales/quotations"
      searchPlaceholder="Quotation number"
      statuses={[["open", "Open"], ["converted", "Converted to sale"], ["lost", "Lost"], ["cancelled", "Cancelled"]]}
      icon={FileText}
      emptyTitle="No quotations"
      rowLink={(q) => `/sales/quotations/${q._id}`}
      columns={[
        { header: "Quotation", render: (q) => <><p className="font-medium text-slate-900">{q.number}</p><p className="text-xs text-slate-500">{formatDate(q.quotationDate)} · {q.salespersonName}</p></> },
        { header: "For", render: (q) => <span className="text-slate-700">{q.customer?.name || q.prospect?.name}</span> },
        { header: "Valid until", render: (q) => <span className={q.expired ? "text-rose-600" : "text-slate-600"}>{formatDate(q.validUntil)}{q.expired ? " (expired)" : ""}</span> },
        { header: "Total", align: "right", render: (q) => formatCurrency(q.totals?.grandTotal) },
        { header: "Status", render: (q) => <StatusPill status={q.status} map={SALES_STATUS} /> },
      ]}
    />
  );
}

export function SalesQuotationDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState(null);
  const [error, setError] = useState("");
  const [closeOpen, setCloseOpen] = useState(false);
  const [close, setClose] = useState({ status: "lost", reason: "" });

  const load = useCallback(async () => {
    try {
      setQ((await api.get(`/sales/quotations/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const submitClose = async () => {
    try {
      const res = await api.post(`/sales/quotations/${id}/status`, close);
      toast.success(res.data.message);
      setCloseOpen(false);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!q) return <Spinner />;
  const c = customerOf(q);
  const expired = q.status === "open" && q.validUntil && new Date(q.validUntil) < new Date();

  return (
    <div>
      <Link to="/sales/quotations" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Quotations</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{q.number}</h1><StatusPill status={q.status} map={SALES_STATUS} />{expired && <Badge tone="red">Expired</Badge>}</div>
          <p className="mt-1 text-sm text-slate-500">For {c.name}{c.mobile ? ` · ${c.mobile}` : ""} · valid until {formatDate(q.validUntil)} · by {q.salespersonName}</p>
          {q.invoice && <p className="text-sm">Converted to <Link to={`/sales/invoices/${q.invoice._id}`} className="text-blue-600 hover:underline">{q.invoice.number}</Link></p>}
          {q.lostReason && <p className="text-sm text-slate-600">Reason: {q.lostReason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {q.status === "open" && can("sales.create", "pos.create") && <Button icon={Receipt} onClick={() => navigate(`/pos?quotation=${id}`)}>Open in POS to sell</Button>}
          <Button variant="secondary" icon={Printer} onClick={() => window.open(`${import.meta.env.BASE_URL}sales/quotations/${id}/print`, "_blank")}>Print</Button>
          {q.status === "open" && can("sales.create") && <Button variant="ghost" icon={XCircle} onClick={() => setCloseOpen(true)}>Close</Button>}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" subtitle="Shades are chosen when the sale is made" />
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {q.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}{l.priceUnitQty ? <span className="block text-xs text-slate-500">{l.priceUnitQty} {unitShort(l.priceUnit)}</span> : null}</td>
                  <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.unitPrice)}{l.discountPercent ? ` −${l.discountPercent}%` : ""}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5"><MoneyTotals totals={q.totals} taxType={q.taxType} /></Card>
      </div>

      <Modal open={closeOpen} onClose={() => setCloseOpen(false)} title="Close quotation"
        footer={<><Button variant="secondary" onClick={() => setCloseOpen(false)}>Back</Button><Button onClick={submitClose}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Outcome">
            <Select value={close.status} onChange={(e) => setClose({ ...close, status: e.target.value })}>
              <option value="lost">Lost (customer bought elsewhere / did not buy)</option>
              <option value="cancelled">Cancelled (made by mistake)</option>
            </Select>
          </Field>
          <Field label="Reason"><Input value={close.reason} onChange={(e) => setClose({ ...close, reason: e.target.value })} placeholder="e.g. Price too high, chose another brand" /></Field>
        </div>
      </Modal>
    </div>
  );
}

export function SalesQuotationPrintPage() {
  const { id } = useParams();
  const [q, setQ] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/sales/quotations/${id}`).then((res) => setQ(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!q) return <Spinner />;
  return (
    <DocumentPrint
      doc={q}
      title="QUOTATION"
      numberLabel="Quotation no."
      dateValue={q.quotationDate}
      extraMeta={[["Valid until", formatDate(q.validUntil)], ["Salesperson", q.salespersonName]]}
      customer={customerOf(q)}
      footerNote={<p>Prices are valid until {formatDate(q.validUntil)} and subject to stock availability. Exact batch and shade are confirmed at the time of sale.{q.terms ? ` ${q.terms}` : ""}</p>}
    />
  );
}

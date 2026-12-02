import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Send } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import PricedLinesEditor from "../../components/purchases/PricedLinesEditor.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import { computeTotals, taxTypeFor, newPricedLine, pricedLinesPayload } from "../../utils/purchases.js";
import { formatCurrency } from "../../utils/format.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const EMPTY_CHARGES = { freight: "0", loading: "0", unloading: "0", other: "0" };

// New PO (optionally from ?requisition= and/or ?quotation=, or ?supplier=), or fix one sent back (/:id/edit)
export default function OrderFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({ supplier: params.get("supplier") || "", warehouse: "", expectedDate: "", paymentTermsDays: "", notes: "", terms: "", reason: "" });
  const [charges, setCharges] = useState(EMPTY_CHARGES);
  const [lines, setLines] = useState([newPricedLine()]);
  const [links, setLinks] = useState({ requisition: params.get("requisition") || "", quotation: params.get("quotation") || "", requisitionNumber: "", quotationNumber: "" });
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [s, w, b] = await Promise.all([
          api.get("/suppliers", { params: { status: "active", limit: 100 } }),
          api.get("/warehouses", { params: { status: "active" } }),
          api.get("/branches").catch(() => ({ data: { data: [] } })),
        ]);
        setSuppliers(s.data.data.items);
        setWarehouses(w.data.data);
        setBranches(b.data.data);
        const toLine = (l, price) => newPricedLine({
          product: { _id: l.product, name: l.productName, sku: l.sku }, quantity: String(l.quantity),
          unitPrice: price === undefined || price === null ? "" : String(price),
          discountPercent: String(l.discountPercent ?? 0), taxRate: String(l.taxRate ?? 18),
        });

        if (isEdit) {
          const po = (await api.get(`/purchases/orders/${id}`)).data.data;
          setOriginal(po);
          setForm({ supplier: po.supplier._id, warehouse: po.warehouse._id, expectedDate: po.expectedDate ? po.expectedDate.slice(0, 10) : "", paymentTermsDays: String(po.paymentTermsDays), notes: po.notes, terms: po.terms, reason: "" });
          setCharges(Object.fromEntries(Object.entries({ ...EMPTY_CHARGES, ...po.charges }).map(([k, v]) => [k, String(v)])));
          setLines(po.lines.map((l) => toLine(l, l.unitPrice)));
          return;
        }

        let requisition = null;
        if (links.requisition) {
          requisition = (await api.get(`/purchases/requisitions/${links.requisition}`)).data.data;
          setForm((f) => ({ ...f, warehouse: requisition.warehouse._id, supplier: f.supplier || requisition.preferredSupplier?._id || "" }));
          setLinks((l) => ({ ...l, requisitionNumber: requisition.number }));
          setLines(requisition.lines.map((l) => toLine(l, l.estimatedPrice || "")));
        }
        if (links.quotation) {
          const q = (await api.get(`/purchases/quotations/${links.quotation}`)).data.data;
          setForm((f) => ({ ...f, supplier: q.supplier._id }));
          setCharges((c) => ({ ...c, freight: String(q.freight || 0) }));
          setLinks((l) => ({ ...l, quotationNumber: q.number }));
          setLines(q.lines.map((l) => toLine(l, l.unitPrice)));
        }
        if (!requisition && w.data.data.length === 1) setForm((f) => ({ ...f, warehouse: w.data.data[0]._id }));
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);

  const supplier = suppliers.find((s) => s._id === form.supplier) || original?.supplier;
  const warehouse = warehouses.find((w) => w._id === form.warehouse);
  const branch = branches.find((b) => b._id === (warehouse?.branch?._id || original?.branch?._id));
  const taxType = taxTypeFor(supplier?.address?.state, branch?.address?.state);
  const totals = useMemo(() => computeTotals(lines.filter((l) => l.unitPrice !== ""), charges, taxType), [lines, charges, taxType]);
  const overLimit = supplier?.creditLimit > 0 && (supplier.balance || 0) + totals.grandTotal > supplier.creditLimit;

  const onSupplier = (supplierId) => {
    const s = suppliers.find((x) => x._id === supplierId);
    setForm((f) => ({ ...f, supplier: supplierId, paymentTermsDays: s ? String(s.paymentTermsDays) : f.paymentTermsDays }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = { ...form, charges, lines: pricedLinesPayload(lines), paymentTermsDays: form.paymentTermsDays || undefined };
      const res = isEdit
        ? await api.patch(`/purchases/orders/${id}`, { ...body, comment: form.reason })
        : await api.post("/purchases/orders", { ...body, requisition: links.requisition || undefined, quotation: links.quotation || undefined });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/purchases/orders/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the purchase order"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <Link to={isEdit ? `/purchases/orders/${id}` : "/purchases/orders"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Back</Link>
      <PageHeader
        title={isEdit ? `Fix ${original?.number}` : "New purchase order"}
        subtitle={[links.requisitionNumber && `From request ${links.requisitionNumber}`, links.quotationNumber && `quotation ${links.quotationNumber}`].filter(Boolean).join(" · ") || "Quantities and prices are per stock unit"}
      />

      <div className="space-y-6">
        <ErrorBanner message={error} />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <Field label="Supplier" required>
                <Select required disabled={isEdit || Boolean(links.quotation)} value={form.supplier} onChange={(e) => onSupplier(e.target.value)}>
                  <option value="">Choose supplier</option>
                  {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}{s.address?.state ? ` (${s.address.state})` : ""}</option>)}
                </Select>
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Deliver to" required>
                <Select required disabled={isEdit || Boolean(links.requisition)} value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })}>
                  <option value="">Choose warehouse</option>
                  {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Expected delivery"><Input type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} /></Field>
            <Field label="Payment terms (days)"><Input type="number" min="0" disabled={isEdit} value={form.paymentTermsDays} onChange={(e) => setForm({ ...form, paymentTermsDays: e.target.value })} /></Field>
            <div className="flex items-end text-sm text-slate-600 md:col-span-2">
              GST: <strong className="ml-1">{taxType === "inter" ? "IGST (supplier in another state)" : "CGST + SGST (same state)"}</strong>
            </div>
          </div>
          {overLimit && (
            <p className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle size={16} /> We already owe {formatCurrency(supplier.balance)}; this order takes it over the credit limit of {formatCurrency(supplier.creditLimit)}. The approver will see this.
            </p>
          )}
        </Card>

        <Card>
          <CardHeader title="Items" />
          <div className="px-5 py-4"><PricedLinesEditor lines={lines} onChange={setLines} /></div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Charges & terms" subtitle="Expected freight/loading. The actual amounts are entered when goods arrive." />
            <div className="grid gap-4 px-5 py-4 sm:grid-cols-4">
              {["freight", "loading", "unloading", "other"].map((k) => (
                <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} ₹`}><Input type="number" min="0" step="0.01" value={charges[k]} onChange={(e) => setCharges({ ...charges, [k]: e.target.value })} /></Field>
              ))}
              <div className="sm:col-span-2"><Field label="Notes to supplier"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></div>
              <div className="sm:col-span-2"><Field label="Terms & conditions"><Textarea rows={2} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} placeholder="e.g. Same shade/batch for the full quantity. Breakage replaced free." /></Field></div>
              <div className="sm:col-span-4"><Field label="Note for the approver"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field></div>
            </div>
          </Card>
          <Card className="p-5"><MoneyTotals totals={totals} taxType={taxType} /></Card>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} disabled={!form.supplier || !form.warehouse}>{isEdit ? "Resubmit" : "Create purchase order"}</Button>
        </div>
      </div>
    </form>
  );
}

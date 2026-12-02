import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Send, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import ProductPicker from "../../components/inventory/ProductPicker.jsx";
import { formatCurrency } from "../../utils/format.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const newLine = (patch = {}) => ({ key: Math.random().toString(36).slice(2), product: null, quantity: "", estimatedPrice: "", note: "", ...patch });

export default function RequisitionFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const [warehouses, setWarehouses] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ warehouse: "", requiredBy: "", priority: "normal", preferredSupplier: "", reason: "", notes: "" });
  const [lines, setLines] = useState([newLine()]);
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [w, s] = await Promise.all([
          api.get("/warehouses", { params: { status: "active" } }),
          api.get("/suppliers", { params: { status: "active", limit: 100 } }).catch(() => ({ data: { data: { items: [] } } })),
        ]);
        setWarehouses(w.data.data);
        setSuppliers(s.data.data.items);
        if (isEdit) {
          const doc = (await api.get(`/purchases/requisitions/${id}`)).data.data;
          setOriginal(doc);
          setForm({
            warehouse: doc.warehouse._id, requiredBy: doc.requiredBy ? doc.requiredBy.slice(0, 10) : "", priority: doc.priority,
            preferredSupplier: doc.preferredSupplier?._id || "", reason: doc.reason, notes: doc.notes,
          });
          setLines(doc.lines.map((l) => newLine({ product: { _id: l.product, name: l.productName, sku: l.sku }, quantity: String(l.quantity), estimatedPrice: String(l.estimatedPrice), note: l.note })));
        } else if (w.data.data.length === 1) {
          setForm((f) => ({ ...f, warehouse: w.data.data[0]._id }));
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isEdit]);

  const update = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = useMemo(() => lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.estimatedPrice) || 0), 0), [lines]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payloadLines = lines.map((l) => ({ product: l.product?._id, quantity: l.quantity, estimatedPrice: l.estimatedPrice === "" ? undefined : l.estimatedPrice, note: l.note }));
      const res = isEdit
        ? await api.patch(`/purchases/requisitions/${id}`, { ...form, lines: payloadLines, comment: form.notes })
        : await api.post("/purchases/requisitions", { ...form, preferredSupplier: form.preferredSupplier || undefined, lines: payloadLines });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/purchases/requisitions/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the request"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;
  const lastAsk = original?.approval?.history ? [...original.approval.history].reverse().find((h) => h.action === "changes_requested") : null;

  return (
    <form onSubmit={onSubmit}>
      <Link to={isEdit ? `/purchases/requisitions/${id}` : "/purchases/requisitions"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Back
      </Link>
      <PageHeader title={isEdit ? `Fix ${original?.number}` : "New purchase request"} subtitle="Ask for stock to be bought. It is reviewed and approved before any order is placed." />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        {lastAsk && <div className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">{lastAsk.byName} asked: <strong>{lastAsk.comment}</strong></div>}

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Deliver to" required>
              <Select required disabled={isEdit} value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })}>
                <option value="">Choose a warehouse</option>
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
              </Select>
            </Field>
            <Field label="Needed by"><Input type="date" value={form.requiredBy} onChange={(e) => setForm({ ...form, requiredBy: e.target.value })} /></Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Low</option><option value="normal">Normal</option><option value="urgent">Urgent</option>
              </Select>
            </Field>
            <Field label="Preferred supplier">
              <Select disabled={isEdit} value={form.preferredSupplier} onChange={(e) => setForm({ ...form, preferredSupplier: e.target.value })}>
                <option value="">No preference</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </Select>
            </Field>
            <div className="md:col-span-4"><Field label="Why is this needed?"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Below minimum stock, customer order for 2,000 sq ft" /></Field></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Products" subtitle="Quantities in each product's stock unit. Estimated price defaults to the product's purchase price." />
          <div className="space-y-3 px-5 py-4">
            {lines.map((line) => (
              <div key={line.key} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[3fr_1fr_1fr_2fr_auto] md:items-end">
                <Field label="Product"><ProductPicker value={line.product} onChange={(p) => update(line.key, { product: p })} /></Field>
                <Field label="Quantity"><Input type="number" min="0" step="any" required value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} /></Field>
                <Field label="Est. price ₹"><Input type="number" min="0" step="0.01" placeholder="Auto" value={line.estimatedPrice} onChange={(e) => update(line.key, { estimatedPrice: e.target.value })} /></Field>
                <Field label="Note"><Input value={line.note} onChange={(e) => update(line.key, { note: e.target.value })} /></Field>
                <Button variant="ghost" icon={Trash2} aria-label="Remove" disabled={lines.length === 1} onClick={() => setLines(lines.filter((l) => l.key !== line.key))} />
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines([...lines, newLine()])}>Add product</Button>
          </div>
        </Card>

        <Card className="p-5"><Field label={isEdit ? "Note for the approver about your changes" : "Notes"}><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></Card>

        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-slate-600">Estimated value (where prices entered): <strong className="tabular">{formatCurrency(total)}</strong></span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" icon={Send} loading={saving} disabled={!form.warehouse}>{isEdit ? "Resubmit" : "Submit request"}</Button>
          </div>
        </div>
      </div>
    </form>
  );
}

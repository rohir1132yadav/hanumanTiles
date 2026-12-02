import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, Plus, Send, Trash2, Undo2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import ProductPicker from "../../components/inventory/ProductPicker.jsx";
import LotSelect from "../../components/inventory/LotSelect.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { computeTotals } from "../../utils/purchases.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

export function ReturnsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Purchase returns"
      subtitle="Goods sent back to suppliers. Stock goes out and a debit note reduces what you owe."
      actions={can("purchases.create") && <Button icon={Plus} onClick={() => navigate("/purchases/returns/new")}>New return</Button>}
      endpoint="/purchases/returns"
      statuses={[["pending_approval", "Waiting approval"], ["completed", "Completed"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]]}
      icon={Undo2}
      emptyTitle="No purchase returns"
      rowLink={(r) => `/purchases/returns/${r._id}`}
      columns={[
        { header: "Return", render: (r) => <><p className="font-medium text-slate-900">{r.number}</p><p className="text-xs text-slate-500">{formatDate(r.createdAt)} · {r.createdByName}</p></> },
        { header: "Supplier", render: (r) => <span className="text-slate-700">{r.supplierName}</span> },
        { header: "Order", render: (r) => <span className="text-slate-600">{r.poNumber || "-"}</span> },
        { header: "Reason", render: (r) => <span className="text-slate-600">{r.reason}</span> },
        { header: "Debit note", align: "right", render: (r) => formatCurrency(r.totals?.grandTotal) },
        { header: "Status", render: (r) => <StatusPill status={r.status} /> },
      ]}
    />
  );
}

const newLine = () => ({ key: Math.random().toString(36).slice(2), product: null, lot: "", lotData: null, quantity: "", reason: "" });

export function ReturnFormPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const poId = params.get("purchaseOrder");
  const [po, setPo] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [form, setForm] = useState({ supplier: "", warehouse: "", reason: "" });
  const [lines, setLines] = useState([newLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [s, w] = await Promise.all([api.get("/suppliers", { params: { limit: 100 } }), api.get("/warehouses", { params: { status: "active" } })]);
        setSuppliers(s.data.data.items);
        setWarehouses(w.data.data);
        if (poId) {
          const order = (await api.get(`/purchases/orders/${poId}`)).data.data;
          setPo(order);
          setForm((f) => ({ ...f, supplier: order.supplier._id, warehouse: order.warehouse._id }));
        }
      } catch (err) {
        setError(getErrorMessage(err));
      }
    })();
  }, [poId]);

  const update = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const priceOf = (l) => {
    const poLine = po?.lines.find((x) => x.product === l.product?._id);
    return poLine ? { unitPrice: poLine.unitPrice * (1 - (poLine.discountPercent || 0) / 100), taxRate: poLine.taxRate } : { unitPrice: l.lotData?.unitCost || 0, taxRate: 18 };
  };
  const totals = useMemo(() => computeTotals(lines.map((l) => ({ quantity: Number(l.quantity) || 0, ...priceOf(l) })), {}, po?.taxType || "intra"), [lines, po]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/purchases/returns", {
        ...form, purchaseOrder: poId || undefined,
        lines: lines.map((l) => ({ product: l.product?._id, lot: l.lot, quantity: l.quantity, reason: l.reason })),
      });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/purchases/returns/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not create the return"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit}>
      <Link to={poId ? `/purchases/orders/${poId}` : "/purchases/returns"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Back</Link>
      <PageHeader title="Return goods to supplier" subtitle={po ? `Against ${po.number}: priced at the order price, limited to what was received` : "Choose the exact batch & shade going back"} />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Supplier" required>
              <Select required disabled={Boolean(po)} value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })}>
                <option value="">Choose supplier</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="From warehouse" required>
              <Select required value={form.warehouse} onChange={(e) => { setForm({ ...form, warehouse: e.target.value }); setLines([newLine()]); }}>
                <option value="">Choose warehouse</option>
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </Select>
            </Field>
            <Field label="Reason" required><Input required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Shade mismatch, manufacturing defect" /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Items going back" />
          <div className="space-y-3 px-5 py-4">
            {lines.map((l) => (
              <div key={l.key} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_2fr_1fr_2fr_auto] md:items-end">
                <Field label="Product"><ProductPicker value={l.product} onChange={(p) => update(l.key, { product: p, lot: "", lotData: null })} /></Field>
                <Field label="Batch / shade"><LotSelect productId={l.product?._id} warehouseId={form.warehouse} value={l.lot} onChange={(lot, data) => update(l.key, { lot, lotData: data })} /></Field>
                <Field label="Quantity"><Input type="number" min="0" step="any" required value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} /></Field>
                <Field label="Line reason"><Input value={l.reason} onChange={(e) => update(l.key, { reason: e.target.value })} /></Field>
                <Button variant="ghost" icon={Trash2} aria-label="Remove" disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} />
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines([...lines, newLine()])}>Add line</Button>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2" />
          <Card className="p-5"><p className="mb-2 text-sm font-medium text-slate-700">Debit note (estimate)</p><MoneyTotals totals={totals} taxType={po?.taxType || "intra"} /></Card>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} disabled={!form.supplier || !form.warehouse}>Submit return</Button>
        </div>
      </div>
    </form>
  );
}

export function ReturnDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [r, setR] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setR((await api.get(`/purchases/returns/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    try {
      const res = await api.post(`/purchases/returns/${id}/cancel`);
      toast.success(res.data.message);
      notifyApprovalsChanged();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!r) return <Spinner />;
  const mine = String(r.createdBy) === String(user._id) || user.isSuperAdmin;

  return (
    <div>
      <Link to="/purchases/returns" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Returns</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{r.number}</h1><StatusPill status={r.status} /></div>
          <p className="mt-1 text-sm text-slate-500">
            To <Link to={`/suppliers/${r.supplier._id}`} className="text-blue-600 hover:underline">{r.supplier.name}</Link> from {r.warehouse.name} · {r.reason}
            {r.purchaseOrder && <> · <Link to={`/purchases/orders/${r.purchaseOrder}`} className="text-blue-600 hover:underline">{r.poNumber}</Link></>}
          </p>
        </div>
        {["pending_approval", "changes_requested"].includes(r.status) && mine && <Button variant="ghost" icon={Ban} onClick={cancel}>Cancel</Button>}
      </div>
      {r.status === "pending_approval" && r.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${r.approval._id}`} className="underline">{r.approval.requestNumber}</Link>. Stock is not reduced until approved.</div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" />
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {r.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{lotLabel(l.lotInfo)}{l.reason ? ` · ${l.reason}` : ""}</p></td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                  <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.unitPrice)}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5"><MoneyTotals totals={r.totals} taxType={r.taxType} /></Card>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, PackageCheck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency } from "../../utils/format.js";
import { formatQty } from "../../utils/lots.js";
import { today } from "../../utils/purchases.js";

// Goods receipt (GRN): what arrived, quality check, batch/shade, actual landing charges.
export default function ReceiveGoodsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [po, setPo] = useState(null);
  const [rows, setRows] = useState({});
  const [header, setHeader] = useState({ receivedAt: today(), supplierInvoiceNumber: "", challanNumber: "", vehicleNumber: "", inspectedBy: "", notes: "" });
  const [charges, setCharges] = useState({ freight: "0", loading: "0", unloading: "0", other: "0" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/purchases/orders/${id}`)
      .then((res) => {
        const order = res.data.data;
        setPo(order);
        setRows(Object.fromEntries(order.lines.map((l) => [l._id, {
          receivedQty: "", rejectedQty: "0", rejectionReason: "",
          batchNumber: "", shadeNumber: "", calibration: "", lotNumber: "", slabNumber: "", location: "",
        }])));
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  const pending = (l) => Math.round((l.quantity - l.receivedQty) * 1000) / 1000;
  const setRow = (lineId, patch) => setRows((r) => ({ ...r, [lineId]: { ...r[lineId], ...patch } }));

  // Landed cost preview: same formula as the server
  const preview = useMemo(() => {
    if (!po) return {};
    const chargesTotal = Object.values(charges).reduce((s, v) => s + (Number(v) || 0), 0);
    const net = (l) => Math.round(l.unitPrice * (1 - (l.discountPercent || 0) / 100) * 100) / 100;
    const accepted = (l) => Math.max(0, (Number(rows[l._id]?.receivedQty) || 0) - (Number(rows[l._id]?.rejectedQty) || 0));
    const value = po.lines.reduce((s, l) => s + accepted(l) * net(l), 0);
    const factor = value > 0 ? 1 + chargesTotal / value : 1;
    return Object.fromEntries(po.lines.map((l) => [l._id, { accepted: accepted(l), net: net(l), landed: Math.round(net(l) * factor * 100) / 100 }]));
  }, [po, rows, charges]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const lines = Object.entries(rows)
        .filter(([, r]) => Number(r.receivedQty) > 0)
        .map(([poLine, r]) => ({
          poLine, receivedQty: r.receivedQty, rejectedQty: r.rejectedQty || 0, rejectionReason: r.rejectionReason,
          lotInfo: { batchNumber: r.batchNumber, shadeNumber: r.shadeNumber, calibration: r.calibration, lotNumber: r.lotNumber, slabNumber: r.slabNumber, location: r.location },
        }));
      const res = await api.post(`/purchases/orders/${id}/receive`, { ...header, charges, lines });
      toast.success(res.data.message);
      navigate(`/purchases/orders/${id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not record the receipt"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (error && !po) return <ErrorBanner message={error} />;
  if (!po) return <Spinner />;
  const locations = (po.warehouse.locations || []).filter((l) => l.isActive);

  return (
    <form onSubmit={onSubmit}>
      <Link to={`/purchases/orders/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> {po.number}</Link>
      <PageHeader title="Receive goods" subtitle={`${po.supplier.name} → ${po.warehouse.name}. Count, check quality, and note batch & shade exactly as printed on the boxes.`} />

      <div className="space-y-6">
        <ErrorBanner message={error} />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-5">
            <Field label="Received on"><Input type="date" value={header.receivedAt} onChange={(e) => setHeader({ ...header, receivedAt: e.target.value })} /></Field>
            <Field label="Supplier invoice no."><Input value={header.supplierInvoiceNumber} onChange={(e) => setHeader({ ...header, supplierInvoiceNumber: e.target.value })} /></Field>
            <Field label="Delivery challan no."><Input value={header.challanNumber} onChange={(e) => setHeader({ ...header, challanNumber: e.target.value })} /></Field>
            <Field label="Vehicle no."><Input value={header.vehicleNumber} onChange={(e) => setHeader({ ...header, vehicleNumber: e.target.value.toUpperCase() })} /></Field>
            <Field label="Quality checked by"><Input value={header.inspectedBy} onChange={(e) => setHeader({ ...header, inspectedBy: e.target.value })} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Items" subtitle="Rejected = failed quality check; it does not enter stock" />
          <div className="space-y-3 px-5 py-4">
            {po.lines.map((l) => {
              const r = rows[l._id] || {};
              const left = pending(l);
              const p = preview[l._id] || {};
              return (
                <div key={l._id} className={`rounded-lg border p-4 ${left <= 0 ? "border-slate-100 bg-slate-50 opacity-60" : "border-slate-200"}`}>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-slate-900">{l.productName} <span className="text-xs font-normal text-slate-500">{l.sku}</span></p>
                    <p className="text-xs text-slate-500">Ordered {formatQty(l.quantity, l.unit)} · already received {l.receivedQty} · <strong>{left} pending</strong></p>
                  </div>
                  {left > 0 && (
                    <div className="grid gap-3 md:grid-cols-6">
                      <Field label="Received"><Input type="number" min="0" step="any" value={r.receivedQty} onChange={(e) => setRow(l._id, { receivedQty: e.target.value })} placeholder={String(left)} /></Field>
                      <Field label="Rejected"><Input type="number" min="0" step="any" value={r.rejectedQty} onChange={(e) => setRow(l._id, { rejectedQty: e.target.value })} /></Field>
                      <div className="md:col-span-2"><Field label="Rejection reason"><Input value={r.rejectionReason} disabled={!(Number(r.rejectedQty) > 0)} onChange={(e) => setRow(l._id, { rejectionReason: e.target.value })} placeholder="e.g. Broken corners, wrong shade" /></Field></div>
                      <Field label="Batch no."><Input value={r.batchNumber} onChange={(e) => setRow(l._id, { batchNumber: e.target.value })} /></Field>
                      <Field label="Shade no."><Input value={r.shadeNumber} onChange={(e) => setRow(l._id, { shadeNumber: e.target.value })} /></Field>
                      <Field label="Calibration"><Input value={r.calibration} onChange={(e) => setRow(l._id, { calibration: e.target.value })} /></Field>
                      <Field label="Lot no. (stone)"><Input value={r.lotNumber} onChange={(e) => setRow(l._id, { lotNumber: e.target.value })} /></Field>
                      <Field label="Slab no. (stone)"><Input value={r.slabNumber} onChange={(e) => setRow(l._id, { slabNumber: e.target.value })} /></Field>
                      <Field label="Rack / bin">
                        {locations.length ? (
                          <Select value={r.location} onChange={(e) => setRow(l._id, { location: e.target.value })}>
                            <option value="">No specific location</option>
                            {locations.map((loc) => <option key={loc.code} value={loc.code}>{loc.code}</option>)}
                          </Select>
                        ) : <Input value={r.location} onChange={(e) => setRow(l._id, { location: e.target.value })} />}
                      </Field>
                      {p.accepted > 0 && (
                        <div className="flex items-end text-xs text-slate-600 md:col-span-2">
                          Accepting <strong className="mx-1">{p.accepted}</strong> at landed cost <strong className="ml-1">{formatCurrency(p.landed)}</strong>{p.landed !== p.net ? ` (price ${formatCurrency(p.net)})` : ""}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title="Actual landing charges" subtitle="Added to the stock cost (landed cost), spread over accepted items by value" />
          <div className="grid gap-4 px-5 py-4 sm:grid-cols-4">
            {["freight", "loading", "unloading", "other"].map((k) => (
              <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} ₹`}><Input type="number" min="0" step="0.01" value={charges[k]} onChange={(e) => setCharges({ ...charges, [k]: e.target.value })} /></Field>
            ))}
            <div className="sm:col-span-4"><Field label="Notes"><Textarea rows={2} value={header.notes} onChange={(e) => setHeader({ ...header, notes: e.target.value })} /></Field></div>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={PackageCheck} loading={saving}>Save receipt & update stock</Button>
        </div>
      </div>
    </form>
  );
}

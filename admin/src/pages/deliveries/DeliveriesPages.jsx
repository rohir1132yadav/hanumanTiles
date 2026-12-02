import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle, ArrowLeft, Ban, Camera, CheckCircle2, MapPin, MessageCircle, Package, Pencil, Phone, Printer, Send, ShieldCheck, Truck, XCircle,
} from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel, unitShort, WHOLE_UNITS } from "../../utils/lots.js";
import { SALES_STATUS, waLink } from "../../utils/sales.js";
import { DELIVERY_STATUS, SLOTS, addressText, dateInput } from "../../utils/orders.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import { useCompany } from "../../utils/company.js";

const today = () => new Date().toISOString().slice(0, 10);
const mapLink = (a) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText(a))}`;

const TABS = [
  ["today", "Today", { date: today, status: "scheduled,packed,dispatched" }],
  ["planned", "Planned", { status: "scheduled,packed" }],
  ["transit", "On the way", { status: "dispatched" }],
  ["done", "Completed", { status: "delivered,partially_delivered,failed" }],
  ["all", "All", {}],
];

// ═════════════════════════════ LIST / BOARD ═════════════════════════════

export function DeliveriesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("today");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const manager = can("deliveries.create");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [, , preset] = TABS.find((t) => t[0] === tab);
      const params = { page, search: search || undefined, ...Object.fromEntries(Object.entries(preset).map(([k, v]) => [k, typeof v === "function" ? v() : v])) };
      setResult((await api.get("/deliveries", { params })).data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load deliveries"));
    } finally {
      setLoading(false);
    }
  }, [tab, page, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (manager) api.get("/fleet/alerts").then((res) => setAlerts(res.data.data)).catch(() => {});
  }, [manager]);

  return (
    <div>
      <PageHeader
        title={manager ? "Deliveries" : "My deliveries"}
        subtitle={manager ? "Plan trips from an order, load, dispatch, and collect proof of delivery" : "The trips assigned to you"}
        actions={can("orders.view") && <Button variant="secondary" onClick={() => navigate("/orders/pending")}>Pending deliveries</Button>}
      />
      {alerts.some((a) => a.expired) && (
        <Link to="/fleet/vehicles" className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <AlertTriangle size={16} /> {alerts.filter((a) => a.expired).length} expired vehicle/driver document(s): {alerts.filter((a) => a.expired).map((a) => `${a.name} ${a.document}`).join(", ")}. Trucks with expired papers cannot be dispatched.
        </Link>
      )}
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-1">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" onClick={() => { setTab(key); setPage(1); }}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>
            ))}
          </div>
          <Input className="md:w-72" placeholder="Number, customer, vehicle, driver" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}
        {loading && !result.items.length ? <Spinner /> : result.items.length === 0 ? (
          <EmptyState icon={Truck} title="No deliveries here" message={manager ? "Open a sales order and click \"Plan delivery\"." : "Nothing assigned to you."} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((d) => (
              <li key={d._id}>
                <Link to={`/deliveries/${d._id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-slate-50 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{d.number}</span>
                      <StatusPill status={d.status} map={DELIVERY_STATUS} />
                      {["scheduled", "packed"].includes(d.status) && new Date(d.scheduledDate) < new Date(new Date().toDateString()) && <Badge tone="red">Late</Badge>}
                    </div>
                    <p className="text-sm text-slate-700">{d.customerName} · {d.deliveryAddress?.city || addressText(d.deliveryAddress) || d.customerMobile}</p>
                    <p className="text-xs text-slate-500">{d.orderNumber} · {d.lineCount} item(s), {d.totalQty} units{d.invoiceNumber ? ` · ${d.invoiceNumber}` : ""}</p>
                  </div>
                  <div className="text-left text-sm md:text-right">
                    <p className="font-medium text-slate-800">{formatDate(d.scheduledDate)}{d.slot ? ` · ${SLOTS[d.slot]}` : ""}</p>
                    <p className="text-xs text-slate-500">{d.vehicleNumber || "No vehicle"} · {d.driverName || "No driver"}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>
    </div>
  );
}

// ═════════════════════════════ DETAIL ═════════════════════════════

function PhotoUploader({ photos, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const upload = async (files) => {
    setBusy(true);
    let next = [...photos];
    for (const file of files || []) {
      if (next.length >= 6) break;
      try {
        const data = new FormData();
        data.append("image", file);
        next = [...next, (await api.post("/uploads/delivery-photo", data)).data.data.url];
      } catch (err) {
        toast.error(`${file.name}: ${getErrorMessage(err, "upload failed")}`);
      }
    }
    onChange(next);
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {photos.map((url) => (
          <div key={url} className="relative">
            <img src={url} alt="Proof of delivery" className="h-20 w-20 rounded-lg object-cover" />
            <button type="button" onClick={() => onChange(photos.filter((p) => p !== url))} className="absolute -right-1 -top-1 rounded-full bg-white text-rose-600 shadow" aria-label="Remove photo"><XCircle size={18} /></button>
          </div>
        ))}
        {photos.length < 6 && (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex h-20 w-20 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-blue-400">
            <Camera size={20} />{busy ? "Uploading" : "Add photo"}
          </button>
        )}
      </div>
      {/* capture="environment" opens the phone's back camera directly */}
      <input ref={input} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
    </div>
  );
}

export function DeliveryDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // edit | pack | dispatch | pod | fail | cancel | sent
  const [busy, setBusy] = useState(false);
  const [fleet, setFleet] = useState({ vehicles: [], drivers: [] });
  const [form, setForm] = useState({});
  const [sent, setSent] = useState(null);

  const load = useCallback(async () => {
    try {
      setD((await api.get(`/deliveries/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the delivery"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const loadFleet = async () => {
    if (fleet.vehicles.length) return;
    try {
      const [v, dr] = await Promise.all([api.get("/fleet/vehicles"), api.get("/fleet/drivers")]);
      setFleet({ vehicles: v.data.data, drivers: dr.data.data });
    } catch {
      /* drivers without fleet access just use what is set */
    }
  };

  const open = async (name) => {
    if (name === "edit" || name === "dispatch") await loadFleet();
    if (name === "edit") setForm({ scheduledDate: dateInput(d.scheduledDate), slot: d.slot, vehicle: d.vehicle?._id || "", driver: d.driver?._id || "", delivery: String(d.charges?.delivery || 0), loading: String(d.charges?.loading || 0), notes: d.notes });
    if (name === "pack") setForm({ packages: String(d.lines.reduce((s, l) => s + (WHOLE_UNITS.includes(l.unit) ? l.quantity : 0), 0) || ""), packedBy: "", notes: "" });
    if (name === "dispatch") setForm({ vehicle: d.vehicle?._id || "", driver: d.driver?._id || "" });
    if (name === "pod") setForm({ receivedBy: d.siteContact?.name || "", receiverMobile: d.siteContact?.mobile || "", code: "", photos: [], notes: "", refused: Object.fromEntries(d.lines.map((l) => [l._id, { qty: "", reason: "", condition: "good" }])) });
    if (name === "fail" || name === "cancel") setForm({ reason: "", condition: "good" });
    setDialog(name);
  };

  const run = async (fn, after) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      if (after) after(res);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!d) return <Spinner />;

  const manager = can("deliveries.create");
  const editable = ["scheduled", "packed"].includes(d.status);
  const done = ["delivered", "partially_delivered", "failed"].includes(d.status);
  const BASE = import.meta.env.BASE_URL;
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const setRefused = (lineId, patch) => setForm({ ...form, refused: { ...form.refused, [lineId]: { ...form.refused[lineId], ...patch } } });

  return (
    <div>
      <Link to="/deliveries" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Deliveries</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{d.number}</h1>
            <StatusPill status={d.status} map={DELIVERY_STATUS} />
            {d.pod?.codeVerified && <Badge tone="green">Customer code verified</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Order {can("orders.view") ? <Link to={`/orders/${d.order}`} className="text-blue-600 hover:underline">{d.orderNumber}</Link> : d.orderNumber} · {formatDate(d.scheduledDate)}{d.slot ? ` · ${SLOTS[d.slot]}` : ""} · from {d.warehouse?.name}
            {d.invoiceNumber && <> · invoice {can("sales.view") ? <Link to={`/sales/invoices/${d.invoice}`} className="text-blue-600 hover:underline">{d.invoiceNumber}</Link> : d.invoiceNumber} ({formatCurrency(d.invoiceTotal)})</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {d.status === "scheduled" && can("deliveries.edit") && <Button variant="secondary" icon={Package} onClick={() => open("pack")}>Mark loaded</Button>}
          {editable && can("deliveries.edit") && <Button icon={Send} onClick={() => open("dispatch")}>Dispatch</Button>}
          {d.status === "dispatched" && can("deliveries.edit") && <Button icon={CheckCircle2} onClick={() => open("pod")}>Record delivery</Button>}
          {d.status === "dispatched" && can("deliveries.edit") && <Button variant="secondary" icon={XCircle} onClick={() => open("fail")}>Delivery failed</Button>}
          {editable && manager && <Button variant="secondary" icon={Pencil} onClick={() => open("edit")}>Change</Button>}
          {d.status !== "cancelled" && <Button variant="ghost" icon={Printer} onClick={() => window.open(`${BASE}deliveries/${id}/challan`, "_blank")}>Challan</Button>}
          {editable && manager && <Button variant="ghost" icon={Ban} onClick={() => open("cancel")}>Cancel</Button>}
        </div>
      </div>

      {d.status === "dispatched" && d.whatsapp && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 md:flex-row md:items-center md:justify-between">
          <span className="flex items-center gap-2"><ShieldCheck size={18} /> Delivery code <strong className="tabular text-lg tracking-widest">{d.confirmationCode}</strong> — send it to the customer only, never to the driver.</span>
          <a href={waLink(d.whatsapp.mobile, d.whatsapp.text)} target="_blank" rel="noreferrer"><Button variant="secondary" icon={MessageCircle}>Send on WhatsApp</Button></a>
        </div>
      )}
      {d.status === "failed" && <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">Failed: {d.failure?.reason}. The goods come back through return {d.salesReturnNumber}.</div>}
      {d.cancelledReason && <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">Cancelled: {d.cancelledReason}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Goods on this trip" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2 font-medium">Product / batch & shade</th><th className="px-4 py-2 text-right font-medium">Qty</th>{done && <><th className="px-4 py-2 text-right font-medium">Delivered</th><th className="px-4 py-2 text-right font-medium">Refused</th></>}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.lines.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku} · {lotLabel(l.lotInfo)}</p>{l.refusedReason && <p className="text-xs text-amber-700">{l.refusedReason} ({l.refusedCondition})</p>}</td>
                    <td className="tabular px-4 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                    {done && <><td className="tabular px-4 py-2.5 text-right text-emerald-700">{l.deliveredQty}</td><td className="tabular px-4 py-2.5 text-right text-amber-700">{l.refusedQty || "-"}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.packing?.packedAt && <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Loaded {formatDateTime(d.packing.packedAt)} by {d.packing.packedBy} · {d.packing.packages} package(s){d.packing.notes ? ` · ${d.packing.notes}` : ""}</p>}
        </Card>

        <div className="space-y-6">
          <Card className="space-y-2 p-5 text-sm">
            <p className="font-semibold text-slate-900">{d.customerName}</p>
            <p className="text-slate-600">{addressText(d.deliveryAddress) || "No address"}</p>
            <div className="flex flex-wrap gap-2">
              {addressText(d.deliveryAddress) && <a href={mapLink(d.deliveryAddress)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline"><MapPin size={14} /> Map</a>}
              {d.siteContact?.mobile && <a href={`tel:${d.siteContact.mobile}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline"><Phone size={14} /> {d.siteContact.name || "Site"} {d.siteContact.mobile}</a>}
              {d.customerMobile && <a href={`tel:${d.customerMobile}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline"><Phone size={14} /> Customer {d.customerMobile}</a>}
            </div>
            {d.notes && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{d.notes}</p>}
          </Card>
          <Card className="space-y-1 p-5 text-sm">
            <p className="flex items-center gap-2 font-semibold text-slate-900"><Truck size={16} /> {d.vehicleNumber || "Vehicle not chosen"}</p>
            {d.vehicle && <p className="text-slate-600">{d.vehicle.type?.replace("_", " ")}{d.vehicle.capacityKg ? ` · ${d.vehicle.capacityKg} kg` : ""} · {d.vehicle.ownership === "hired" ? `hired${d.transporter ? ` from ${d.transporter.name}` : ""}` : "own"}</p>}
            <p className="text-slate-600">Driver: {d.driverName ? <>{d.driverName} · <a href={`tel:${d.driverMobile}`} className="text-blue-600">{d.driverMobile}</a></> : "not chosen"}</p>
            {d.dispatchedAt && <p className="text-xs text-slate-500">Left {formatDateTime(d.dispatchedAt)} ({d.dispatchedByName})</p>}
            {(d.charges?.delivery > 0 || d.charges?.loading > 0) && <p className="text-xs text-slate-500">Billed: delivery {formatCurrency(d.charges.delivery)} · loading {formatCurrency(d.charges.loading)}</p>}
          </Card>
          {done && d.status !== "failed" && (
            <Card className="space-y-2 p-5 text-sm">
              <p className="font-semibold text-slate-900">Proof of delivery</p>
              <p>Received by <strong>{d.pod.receivedBy}</strong>{d.pod.receiverMobile ? ` (${d.pod.receiverMobile})` : ""}</p>
              <p className="text-xs text-slate-500">{formatDateTime(d.pod.deliveredAt)} · recorded by {d.pod.recordedByName}</p>
              {d.pod.codeVerified ? <Badge tone="green">Code verified</Badge> : <Badge tone="amber">Photo proof only</Badge>}
              {d.pod.notes && <p className="text-slate-600">{d.pod.notes}</p>}
              <div className="flex flex-wrap gap-2">
                {d.pod.photos.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Proof of delivery" className="h-20 w-20 rounded-lg object-cover" /></a>)}
              </div>
            </Card>
          )}
          {d.salesReturn && (
            <Card className="p-5 text-sm">
              <p className="font-semibold text-slate-900">Goods coming back</p>
              <p className="mt-1">{can("sales.view") ? <Link to={`/sales/returns/${d.salesReturn._id}`} className="text-blue-600 hover:underline">{d.salesReturn.number}</Link> : d.salesReturn.number} · {formatCurrency(d.salesReturn.totals?.grandTotal)} <StatusPill status={d.salesReturn.status} map={SALES_STATUS} /></p>
              {d.salesReturn.status === "pending_approval" && <p className="mt-1 text-xs text-slate-500">Stock and credit note are posted when a manager approves the return.</p>}
            </Card>
          )}
        </div>
      </div>

      {/* ── Dialogs ── */}
      <Modal open={dialog === "edit"} onClose={() => setDialog(null)} title={`Change ${d.number}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.patch(`/deliveries/${id}`, { scheduledDate: form.scheduledDate, slot: form.slot, vehicle: form.vehicle || null, driver: form.driver || null, notes: form.notes, charges: { delivery: form.delivery, loading: form.loading } }))}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date"><Input type="date" value={form.scheduledDate || ""} onChange={set("scheduledDate")} /></Field>
          <Field label="Slot"><Select value={form.slot || ""} onChange={set("slot")}>{Object.entries(SLOTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Vehicle">
            <Select value={form.vehicle || ""} onChange={set("vehicle")}>
              <option value="">Not chosen</option>
              {fleet.vehicles.filter((v) => !["inactive", "maintenance"].includes(v.status)).map((v) => <option key={v._id} value={v._id}>{v.number}{v.status === "on_trip" ? " (on a trip)" : ""}</option>)}
            </Select>
          </Field>
          <Field label="Driver">
            <Select value={form.driver || ""} onChange={set("driver")}>
              <option value="">Not chosen</option>
              {fleet.drivers.map((dr) => <option key={dr._id} value={dr._id}>{dr.name}</option>)}
            </Select>
          </Field>
          <Field label="Delivery charge ₹"><Input type="number" min="0" value={form.delivery || ""} onChange={set("delivery")} /></Field>
          <Field label="Loading ₹"><Input type="number" min="0" value={form.loading || ""} onChange={set("loading")} /></Field>
          <div className="sm:col-span-2"><Field label="Notes for the driver"><Input value={form.notes || ""} onChange={set("notes")} /></Field></div>
        </div>
      </Modal>

      <Modal open={dialog === "pack"} onClose={() => setDialog(null)} title="Goods loaded on the truck"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/deliveries/${id}/pack`, form))}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Packages / boxes loaded"><Input type="number" min="0" value={form.packages || ""} onChange={set("packages")} /></Field>
          <Field label="Loaded by" hint="Empty = you"><Input value={form.packedBy || ""} onChange={set("packedBy")} /></Field>
          <div className="sm:col-span-2"><Field label="Notes"><Input value={form.notes || ""} onChange={set("notes")} placeholder="e.g. 2 labourers, wrapped in sheets" /></Field></div>
        </div>
      </Modal>

      <Modal open={dialog === "dispatch"} onClose={() => setDialog(null)} title={`Dispatch ${d.number}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/deliveries/${id}/dispatch`, { vehicle: form.vehicle || undefined, driver: form.driver || undefined }), (res) => { if (res.data.data.code) { setSent(res.data.data); setDialog("sent"); } })}>Dispatch & make invoice</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>When the truck leaves, a <strong>tax invoice</strong> is created for exactly these goods, the reserved stock becomes a sale, and any advance the customer paid is used.</p>
          {fleet.vehicles.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Vehicle" required>
                <Select value={form.vehicle || ""} onChange={set("vehicle")}>
                  <option value="">Choose</option>
                  {fleet.vehicles.filter((v) => !["inactive", "maintenance"].includes(v.status)).map((v) => <option key={v._id} value={v._id}>{v.number}</option>)}
                </Select>
              </Field>
              <Field label="Driver" required>
                <Select value={form.driver || ""} onChange={set("driver")}>
                  <option value="">Choose</option>
                  {fleet.drivers.map((dr) => <option key={dr._id} value={dr._id}>{dr.name}</option>)}
                </Select>
              </Field>
            </div>
          ) : <p>Vehicle: <strong>{d.vehicleNumber || "-"}</strong> · Driver: <strong>{d.driverName || "-"}</strong></p>}
          <p className="flex gap-2 text-xs"><AlertTriangle size={14} className="shrink-0 text-amber-600" /> Expired insurance, fitness, permit, PUC or driving licence blocks dispatch.</p>
        </div>
      </Modal>

      <Modal open={dialog === "sent" && Boolean(sent)} onClose={() => setDialog(null)} title="On the way"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Close</Button>{sent?.whatsapp && <a href={waLink(sent.whatsapp.mobile, sent.whatsapp.text)} target="_blank" rel="noreferrer"><Button icon={MessageCircle}>Send code on WhatsApp</Button></a>}</>}>
        {sent && (
          <div className="space-y-2 text-sm text-slate-700">
            <p>Invoice <strong>{sent.invoice.number}</strong> · {formatCurrency(sent.invoice.total)}{sent.advanceUsed > 0 ? ` · advance used ${formatCurrency(sent.advanceUsed)}` : ""}</p>
            <p>Customer delivery code: <strong className="tabular text-2xl tracking-widest">{sent.code}</strong></p>
            <p className="text-xs text-slate-500">Send it to the customer. They tell the driver only after checking the goods; the driver enters it to confirm.</p>
          </div>
        )}
      </Modal>

      {dialog === "pod" && (
        <Modal wide open onClose={() => setDialog(null)} title="Proof of delivery"
          footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} disabled={!form.receivedBy?.trim() || (!form.code && !form.photos.length)} onClick={() => run(() => api.post(`/deliveries/${id}/deliver`, {
            receivedBy: form.receivedBy, receiverMobile: form.receiverMobile, code: form.code, photos: form.photos, notes: form.notes,
            lines: Object.entries(form.refused).filter(([, r]) => Number(r.qty) > 0).map(([line, r]) => ({ line, refusedQty: r.qty, reason: r.reason, condition: r.condition })),
          }))}>Confirm delivery</Button></>}>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Received by" required><Input value={form.receivedBy} onChange={set("receivedBy")} /></Field>
              <Field label="Their mobile"><Input value={form.receiverMobile} onChange={set("receiverMobile")} /></Field>
              <Field label="Customer's 4-digit code" hint="From the WhatsApp message"><Input inputMode="numeric" maxLength={4} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "") })} /></Field>
            </div>
            <Field label="Photos (goods unloaded, signed challan)" hint="Needed if there is no code"><PhotoUploader photos={form.photos} onChange={(photos) => setForm({ ...form, photos })} /></Field>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Anything refused? (wrong shade, broken…)</p>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {d.lines.map((l) => (
                    <tr key={l._id} className="align-top">
                      <td className="py-2 pr-2"><p className="font-medium">{l.productName}</p><p className="text-xs text-slate-500">{l.quantity} {unitShort(l.unit)} sent</p></td>
                      <td className="w-24 py-2 pr-2"><Input type="number" min="0" max={l.quantity} placeholder="0" value={form.refused[l._id].qty} onChange={(e) => setRefused(l._id, { qty: e.target.value })} /></td>
                      <td className="py-2 pr-2">{Number(form.refused[l._id].qty) > 0 && <Input placeholder="Reason" value={form.refused[l._id].reason} onChange={(e) => setRefused(l._id, { reason: e.target.value })} />}</td>
                      <td className="w-32 py-2">{Number(form.refused[l._id].qty) > 0 && <Select value={form.refused[l._id].condition} onChange={(e) => setRefused(l._id, { condition: e.target.value })}><option value="good">Good</option><option value="damaged">Damaged</option></Select>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-slate-500">Refused goods create a sales return (credit note) automatically, following the approval rules.</p>
            </div>
            <Field label="Notes"><Textarea value={form.notes} onChange={set("notes")} /></Field>
          </div>
        </Modal>
      )}

      <Modal open={dialog === "fail"} onClose={() => setDialog(null)} title="Delivery failed"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!form.reason?.trim()} onClick={() => run(() => api.post(`/deliveries/${id}/fail`, form))}>Mark failed</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>All goods come back to the godown through a sales return; the invoice is credited.</p>
          <Field label="What happened?" required><Input value={form.reason || ""} onChange={set("reason")} placeholder="Site locked, customer not reachable…" /></Field>
          <Field label="Goods condition"><Select value={form.condition || "good"} onChange={set("condition")}><option value="good">Good</option><option value="damaged">Damaged</option></Select></Field>
        </div>
      </Modal>

      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title={`Cancel ${d.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!form.reason?.trim()} onClick={() => run(() => api.post(`/deliveries/${id}/cancel`, { reason: form.reason }))}>Cancel trip</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>The goods stay reserved for the order and can be planned on another trip.</p>
          <Field label="Reason" required><Input value={form.reason || ""} onChange={set("reason")} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ DELIVERY CHALLAN (print) ═════════════════════════════

export function DeliveryChallanPage() {
  const { id } = useParams();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const company = useCompany();
  useEffect(() => {
    api.get(`/deliveries/${id}`).then((res) => setD(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!d) return <Spinner />;
  const b = d.branch || {};
  const total = d.lines.reduce((s, l) => s + l.quantity, 0);

  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto max-w-4xl p-8 text-sm text-slate-900">
        <div className="mb-6 flex justify-end print:hidden"><Button icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button></div>
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <p className="text-xl font-bold">{company.name}</p>
            <p>{b.name}</p>
            {b.address && <p className="text-slate-600">{addressText(b.address)}</p>}
            {b.gstin && <p>GSTIN: {b.gstin}</p>}
            {b.phone && <p>Phone: {b.phone}</p>}
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-wide">DELIVERY CHALLAN</p>
            <p className="mt-1">Challan no.: <span className="font-semibold">{d.number}</span></p>
            <p>Date: {formatDate(d.dispatchedAt || d.scheduledDate)}</p>
            <p>Order: {d.orderNumber}</p>
            {d.invoiceNumber && <p>Invoice: {d.invoiceNumber}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Deliver to</p>
            <p className="font-semibold">{d.customerName}</p>
            <p className="text-slate-600">{addressText(d.deliveryAddress)}</p>
            <p>Mobile: {d.siteContact?.mobile || d.customerMobile}{d.siteContact?.name ? ` (${d.siteContact.name})` : ""}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Transport</p>
            <p>Vehicle: {d.vehicleNumber || "______________"}</p>
            <p>Driver: {d.driverName || "______________"} {d.driverMobile}</p>
            {d.transporter && <p>Transporter: {d.transporter.name}</p>}
            {d.packing?.packages ? <p>Packages: {d.packing.packages}</p> : null}
          </div>
        </div>
        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-y border-slate-900 text-left text-xs uppercase">
              <th className="py-2 pr-2">#</th><th className="py-2 pr-2">Item</th><th className="py-2 pr-2">Batch / shade</th><th className="py-2 pr-2 text-right">Qty</th><th className="py-2 text-right">Received</th>
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={l._id} className="border-b border-slate-200 align-top">
                <td className="py-2 pr-2">{i + 1}</td>
                <td className="py-2 pr-2"><p className="font-medium">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                <td className="py-2 pr-2">{lotLabel(l.lotInfo)}</td>
                <td className="tabular py-2 pr-2 text-right">{l.quantity} {unitShort(l.unit)}</td>
                <td className="py-2 text-right">________</td>
              </tr>
            ))}
            <tr className="border-b border-slate-900 font-semibold"><td /><td className="py-2">Total</td><td /><td className="tabular py-2 pr-2 text-right">{total}</td><td /></tr>
          </tbody>
        </table>
        <p className="mt-4 text-xs text-slate-600">Please check the batch and shade of every box before unloading. Breakage must be noted on this challan at the time of delivery.</p>
        <div className="mt-16 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="border-t border-slate-900 pt-2">Loaded by{d.packing?.packedBy ? `: ${d.packing.packedBy}` : ""}</div>
          <div className="border-t border-slate-900 pt-2">Driver's signature</div>
          <div className="border-t border-slate-900 pt-2">Received in good condition<br />(name, signature, date)</div>
        </div>
      </div>
    </div>
  );
}

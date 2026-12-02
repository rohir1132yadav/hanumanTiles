import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Ban, CalendarClock, ClipboardList, Lock, Plus, Search, Trash2, Truck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import CustomerPicker from "../../components/sales/CustomerPicker.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel, unitShort } from "../../utils/lots.js";
import { computeSalesTotals, SALES_STATUS } from "../../utils/sales.js";
import { ORDER_STATUS, OPEN_ORDER, DELIVERY_STATUS, SLOTS, addressText } from "../../utils/orders.js";
import { useDebounced } from "../../utils/hooks.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const newKey = () => Math.random().toString(36).slice(2);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const listPrice = (product, level) => product.pricing[level] ?? product.pricing.retail ?? 0;
const today = () => new Date().toISOString().slice(0, 10);

// ═════════════════════════════ LIST ═════════════════════════════

export function SalesOrdersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Sales orders"
      subtitle="Booked orders. Their stock is reserved until it is delivered, closed or cancelled."
      actions={(
        <div className="flex gap-2">
          {can("orders.view", "deliveries.create") && <Button variant="secondary" icon={CalendarClock} onClick={() => navigate("/orders/pending")}>Pending deliveries</Button>}
          {can("orders.create") && <Button icon={Plus} onClick={() => navigate("/orders/new")}>New order</Button>}
        </div>
      )}
      endpoint="/orders"
      searchPlaceholder="Order no., customer or mobile"
      statuses={[[OPEN_ORDER.join(","), "Open"], ...Object.entries(ORDER_STATUS).map(([k, v]) => [k, v[1]])]}
      icon={ClipboardList}
      emptyTitle="No orders yet"
      rowLink={(o) => `/orders/${o._id}`}
      columns={[
        { header: "Order", render: (o) => <><p className="font-medium text-slate-900">{o.number}</p><p className="text-xs text-slate-500">{formatDate(o.orderDate)} · {o.salespersonName}</p></> },
        { header: "Customer", render: (o) => <><p className="text-slate-800">{o.customerName}</p><p className="text-xs text-slate-500">{o.deliveryAddress?.city || o.customerMobile}</p></> },
        { header: "Delivery by", render: (o) => <span className={o.overdue ? "font-semibold text-rose-600" : ""}>{o.expectedDate ? formatDate(o.expectedDate) : "-"}</span> },
        {
          header: "Sent",
          render: (o) => (
            <div className="w-28">
              <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${o.progress}%` }} /></div>
              <p className="mt-1 text-xs text-slate-500">{o.progress}% of {o.lineCount} line(s)</p>
            </div>
          ),
        },
        { header: "Total", align: "right", render: (o) => formatCurrency(o.totals?.grandTotal) },
        { header: "Status", render: (o) => <span className="inline-flex flex-wrap gap-1"><StatusPill status={o.status} map={ORDER_STATUS} />{o.overdue && <Badge tone="red">Late</Badge>}</span> },
      ]}
    />
  );
}

// ═════════════════════════════ NEW ORDER ═════════════════════════════

export function SalesOrderFormPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [warehouses, setWarehouses] = useState([]);
  const [warehouse, setWarehouse] = useState("");
  const [customer, setCustomer] = useState(null);
  const [lines, setLines] = useState([]);
  const [form, setForm] = useState({
    expectedDate: "", siteName: "", siteMobile: "", line1: "", city: "", pincode: "",
    delivery: "", loading: "", notes: "", discountReason: "", allowMixedShades: false,
  });
  const [query, setQuery] = useState("");
  const search = useDebounced(query, 300);
  const [results, setResults] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const level = customer?.priceLevel || "retail";

  useEffect(() => {
    api.get("/warehouses", { params: { status: "active" } })
      .then((res) => { setWarehouses(res.data.data); if (res.data.data[0]) setWarehouse(res.data.data[0]._id); })
      .catch((err) => setError(getErrorMessage(err)));
  }, []);

  useEffect(() => {
    if (search.trim().length < 2 || !warehouse) {
      setResults([]);
      return;
    }
    api.get("/sales/lookup", { params: { q: search, warehouse } }).then((res) => setResults(res.data.data)).catch(() => setResults([]));
  }, [search, warehouse]);

  // Reprice when the customer (price level) changes
  useEffect(() => {
    setLines((all) => all.map((l) => ({ ...l, listPrice: listPrice(l.product, level), unitPrice: String(listPrice(l.product, level)) })));
  }, [level]);

  const addProduct = (p) => {
    setLines((all) => [...all, { key: newKey(), product: p, lot: p.lots.length === 1 ? p.lots[0]._id : "", quantity: "1", listPrice: listPrice(p, level), unitPrice: String(listPrice(p, level)), discountPercent: "0" }]);
    setQuery("");
    setResults([]);
  };
  const updateLine = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const charges = { delivery: form.delivery, loading: form.loading };
  const priced = lines.map((l) => ({ ...l, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, taxRate: l.product.pricing.taxRate }));
  const totals = computeSalesTotals(priced, charges, "intra");
  const overLimit = lines.some((l) => {
    const net = (Number(l.unitPrice) || 0) * (1 - (Number(l.discountPercent) || 0) / 100);
    const off = l.listPrice > 0 ? (1 - net / l.listPrice) * 100 : 0;
    return off > l.product.pricing.maxDiscount + 0.01 || (l.product.pricing.minSelling > 0 && net < l.product.pricing.minSelling - 0.005);
  });
  const mixed = useMemo(() => {
    const shades = new Map();
    for (const l of lines) {
      if (!l.lot) continue;
      const lot = l.product.lots.find((x) => x._id === l.lot);
      if (!shades.has(l.product._id)) shades.set(l.product._id, new Set());
      shades.get(l.product._id).add(`${lot?.batchNumber}|${lot?.shadeNumber}`);
    }
    return [...shades.values()].some((s) => s.size > 1);
  }, [lines]);

  // What the customer can still take on credit: limit - ledger balance (an advance already makes the balance negative)
  const room = customer ? r2(customer.creditLimit - (customer.balance || 0)) : 0;

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/orders", {
        warehouse, customer: customer?._id, expectedDate: form.expectedDate || undefined,
        siteContact: { name: form.siteName, mobile: form.siteMobile },
        deliveryAddress: form.line1 ? { line1: form.line1, city: form.city, pincode: form.pincode, state: customer?.billingAddress?.state || "" } : undefined,
        lines: lines.map((l) => ({ product: l.product._id, lot: l.lot, quantity: l.quantity, unitPrice: l.unitPrice, discountPercent: l.discountPercent })),
        charges, notes: form.notes, discountReason: form.discountReason, allowMixedShades: form.allowMixedShades,
      });
      toast.success(res.data.message);
      if (res.data.data.status === "pending_approval") notifyApprovalsChanged();
      navigate(`/orders/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not book the order"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Sales orders</Link>
      <PageHeader title="New sales order" subtitle="Pick the exact batch & shade. The stock is reserved for this customer as soon as you save." />
      <ErrorBanner message={error} />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Customer" required hint="Orders are only for registered customers"><CustomerPicker value={customer} onChange={setCustomer} /></Field>
              <div className="grid gap-4">
                <Field label="Dispatch from">
                  <Select value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setLines([]); }}>
                    {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
                  </Select>
                </Field>
                <Field label="Promised delivery date"><Input type="date" min={today()} value={form.expectedDate} onChange={set("expectedDate")} /></Field>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Products" subtitle="Prices are per stock unit for the customer's price level" />
            <div className="border-b border-slate-100 p-4">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input className="pl-9" placeholder="Search product name or SKU" value={query} onChange={(e) => setQuery(e.target.value)} />
                {results.length > 0 && (
                  <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                    {results.map((p) => (
                      <li key={p._id}>
                        <button type="button" className="flex w-full justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => addProduct(p)}>
                          <span><span className="font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{p.sku} · {p.lots.reduce((s, l) => s + l.available, 0)} {unitShort(p.unit)} free</span></span>
                          <span className="tabular">{formatCurrency(listPrice(p, level))}/{unitShort(p.unit)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {lines.length === 0 ? <EmptyState title="No products yet" message="Search above to add products" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-2 font-medium">Product</th><th className="px-4 py-2 font-medium">Batch / shade</th><th className="px-4 py-2 font-medium">Qty</th><th className="px-4 py-2 font-medium">Rate</th><th className="px-4 py-2 font-medium">Disc %</th><th className="px-4 py-2" /></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.map((l) => {
                      const lot = l.product.lots.find((x) => x._id === l.lot);
                      const short = lot && Number(l.quantity) > lot.available;
                      return (
                        <tr key={l.key} className="align-top">
                          <td className="px-4 py-2"><p className="font-medium text-slate-900">{l.product.name}</p><p className="text-xs text-slate-500">List {formatCurrency(l.listPrice)}/{unitShort(l.product.unit)}</p></td>
                          <td className="px-4 py-2">
                            <Select value={l.lot} onChange={(e) => updateLine(l.key, { lot: e.target.value })}>
                              <option value="">Choose…</option>
                              {l.product.lots.map((x) => <option key={x._id} value={x._id}>{x.label} ({x.available} free)</option>)}
                            </Select>
                            {short && <p className="mt-1 text-xs text-rose-600">Only {lot.available} free</p>}
                          </td>
                          <td className="w-24 px-4 py-2"><Input type="number" min="0" value={l.quantity} onChange={(e) => updateLine(l.key, { quantity: e.target.value })} /></td>
                          <td className="w-28 px-4 py-2"><Input type="number" min="0" value={l.unitPrice} onChange={(e) => updateLine(l.key, { unitPrice: e.target.value })} /></td>
                          <td className="w-20 px-4 py-2"><Input type="number" min="0" max="100" value={l.discountPercent} onChange={(e) => updateLine(l.key, { discountPercent: e.target.value })} /></td>
                          <td className="px-4 py-2"><button type="button" className="mt-2 text-slate-400 hover:text-rose-600" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))} aria-label="Remove line"><Trash2 size={16} /></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-sm font-semibold text-slate-900">Delivery site</p>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Site address" hint="Empty = customer's saved delivery address"><Input value={form.line1} onChange={set("line1")} /></Field>
              <Field label="City"><Input value={form.city} onChange={set("city")} /></Field>
              <Field label="PIN code"><Input value={form.pincode} onChange={set("pincode")} /></Field>
              <Field label="Contact at site"><Input value={form.siteName} onChange={set("siteName")} placeholder="e.g. Site supervisor" /></Field>
              <Field label="Site mobile" hint="Gets the WhatsApp delivery code"><Input value={form.siteMobile} onChange={set("siteMobile")} /></Field>
              <Field label="Notes"><Input value={form.notes} onChange={set("notes")} /></Field>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-4 grid grid-cols-2 gap-3">
              <Field label="Delivery ₹"><Input type="number" min="0" value={form.delivery} onChange={set("delivery")} /></Field>
              <Field label="Loading ₹"><Input type="number" min="0" value={form.loading} onChange={set("loading")} /></Field>
            </div>
            <MoneyTotals totals={totals} extra={totals.roundOff ? [["Round off", totals.roundOff]] : []} />
            <p className="mt-2 text-xs text-slate-500">GST shown as CGST+SGST; it becomes IGST automatically for another state.</p>
          </Card>
          {customer && (
            <Card className={`p-4 text-sm ${totals.grandTotal > room ? "border-rose-200 bg-rose-50" : ""}`}>
              <p className="font-medium text-slate-900">Credit check</p>
              <p className="text-slate-600">Room for about {formatCurrency(Math.max(room, 0))} (limit {formatCurrency(customer.creditLimit)}, {customer.balance >= 0 ? `owes ${formatCurrency(customer.balance)}` : `advance ${formatCurrency(-customer.balance)}`}). Other open orders also count.</p>
              {totals.grandTotal > room && <p className="mt-1 font-medium text-rose-700">Take an advance (Receipts) before booking, or raise the credit limit.</p>}
            </Card>
          )}
          {overLimit && (
            <Card className="border-amber-200 bg-amber-50 p-4">
              <p className="flex gap-2 text-sm text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> Price below the allowed discount. The order goes for approval; the stock is held meanwhile.</p>
              <Field label="Reason for the discount"><Input value={form.discountReason} onChange={set("discountReason")} /></Field>
            </Card>
          )}
          {mixed && (
            <label className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <input type="checkbox" checked={form.allowMixedShades} onChange={set("allowMixedShades")} disabled={!can("sales.approve", "orders.approve")} />
              <span>The customer accepts different shades of the same product{!can("sales.approve", "orders.approve") && " (a manager must save this order)"}.</span>
            </label>
          )}
          <Button className="w-full" loading={saving} disabled={!customer || !lines.length || lines.some((l) => !l.lot)} onClick={submit}>Book order & reserve stock</Button>
        </div>
      </div>
    </div>
  );
}

// ═════════════════════════════ DETAIL ═════════════════════════════

export function SalesOrderDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // plan | cancel | close
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [fleet, setFleet] = useState({ vehicles: [], drivers: [] });
  const [plan, setPlan] = useState(null);

  const load = useCallback(async () => {
    try {
      setOrder((await api.get(`/orders/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the order"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openPlan = async () => {
    try {
      const [v, d] = await Promise.all([api.get("/fleet/vehicles"), api.get("/fleet/drivers")]);
      setFleet({ vehicles: v.data.data, drivers: d.data.data });
    } catch {
      setFleet({ vehicles: [], drivers: [] });
    }
    const firstTrip = !order.deliveries.some((d) => d.status !== "cancelled");
    setPlan({
      scheduledDate: today(), slot: "", vehicle: "", driver: "", notes: "",
      delivery: String(firstTrip ? order.charges?.delivery || 0 : 0), loading: String(firstTrip ? order.charges?.loading || 0 : 0),
      qty: Object.fromEntries(order.lines.map((l) => [l._id, String(l.toSchedule)])),
    });
    setDialog("plan");
  };

  const run = async (fn, after) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      setReason("");
      if (after) after(res);
      else load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!order) return <Spinner />;

  const open = OPEN_ORDER.includes(order.status);
  const anySent = order.lines.some((l) => l.dispatchedQty > 0);
  const toPlan = order.lines.some((l) => l.toSchedule > 0);
  const waiting = ["pending_approval", "changes_requested"].includes(order.status);
  const lastAsk = order.approval?.history ? [...order.approval.history].reverse().find((h) => ["changes_requested", "rejected"].includes(h.action)) : null;

  return (
    <div>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Sales orders</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{order.number}</h1>
            <StatusPill status={order.status} map={ORDER_STATUS} />
            {order.mixedShades && <Badge tone="amber">Mixed shades (allowed by {order.mixedShadesApprovedBy})</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            <Link to={`/customers/${order.customer._id}`} className="text-blue-600 hover:underline">{order.customerName}</Link> · {order.customerMobile} · {formatDateTime(order.orderDate)} · {order.warehouse?.name} · by {order.salespersonName}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Deliver to: {addressText(order.deliveryAddress) || "-"}{order.siteContact?.name ? ` · ${order.siteContact.name} ${order.siteContact.mobile}` : ""}
            {order.expectedDate && <> · promised by <strong>{formatDate(order.expectedDate)}</strong></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && toPlan && can("deliveries.create") && <Button icon={Truck} onClick={openPlan}>Plan delivery</Button>}
          {open && anySent && can("orders.edit") && <Button variant="secondary" icon={Lock} onClick={() => setDialog("close")}>Close order</Button>}
          {((open && !anySent && can("orders.edit")) || (waiting && (String(order.createdBy) === String(user._id) || can("orders.edit")))) && (
            <Button variant="ghost" icon={Ban} onClick={() => setDialog("cancel")}>Cancel</Button>
          )}
        </div>
      </div>

      {order.status === "pending_approval" && order.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Discount waiting for approval · <Link to={`/approvals/${order.approval._id}`} className="underline">{order.approval.requestNumber}</Link>. The stock is reserved meanwhile.
        </div>
      )}
      {["changes_requested", "rejected"].includes(order.status) && lastAsk && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{lastAsk.byName}: <strong>{lastAsk.comment}</strong>. Cancel this order and book again at the agreed price.</div>
      )}
      {(order.cancelledReason || order.closedReason) && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">{order.cancelledReason ? `Cancelled: ${order.cancelledReason}` : `Closed: ${order.closedReason}`}</div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" subtitle="Ordered → planned on a trip → sent (invoiced) → delivered / refused" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Product / shade</th><th className="px-4 py-2 text-right font-medium">Ordered</th>
                  <th className="px-4 py-2 text-right font-medium">Planned</th><th className="px-4 py-2 text-right font-medium">Sent</th>
                  <th className="px-4 py-2 text-right font-medium">Delivered</th><th className="px-4 py-2 text-right font-medium">To plan</th>
                  <th className="px-4 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.lines.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{l.productName}</p>
                      <p className="text-xs text-slate-500">{lotLabel(l.lotInfo)} · {formatCurrency(l.unitPrice)}{l.discountPercent ? ` −${l.discountPercent}%` : ""}</p>
                      {l.refusedQty > 0 && <Badge tone="amber">{formatQty(l.refusedQty, l.unit)} refused</Badge>}
                      {l.releasedQty > 0 && <Badge tone="slate">{formatQty(l.releasedQty, l.unit)} released</Badge>}
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.scheduledQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.dispatchedQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.deliveredQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right font-medium">{open && l.toSchedule > 0 ? l.toSchedule : "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{formatCurrency(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="p-5">
          <MoneyTotals totals={order.totals} taxType={order.taxType} extra={[
            ...(order.totals.roundOff ? [["Round off", order.totals.roundOff]] : []),
            ["Invoiced so far", order.invoicedAmount, "font-semibold text-slate-900"],
          ]} />
          <p className="mt-3 text-xs text-slate-500">A tax invoice is made for each truck when it leaves, for exactly what is on it. Any advance is used automatically.</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Deliveries" />
          {order.deliveries.length === 0 ? <EmptyState icon={Truck} title="No deliveries planned" /> : (
            <ul className="divide-y divide-slate-100">
              {order.deliveries.map((d) => (
                <li key={d._id}>
                  <Link to={`/deliveries/${d._id}`} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span>
                      <span className="font-medium text-slate-900">{d.number}</span>
                      <span className="block text-xs text-slate-500">{formatDate(d.scheduledDate)} {SLOTS[d.slot] && d.slot ? `· ${SLOTS[d.slot]}` : ""} · {d.vehicleNumber || "no vehicle"} · {d.driverName || "no driver"}</span>
                      <span className="block text-xs text-slate-500">{d.lines.map((l) => `${l.productName} × ${l.quantity}`).join(", ")}</span>
                    </span>
                    <StatusPill status={d.status} map={DELIVERY_STATUS} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Invoices (one per dispatch)" />
          {order.invoices.length === 0 ? <EmptyState title="Nothing invoiced yet" /> : (
            <ul className="divide-y divide-slate-100">
              {order.invoices.map((i) => (
                <li key={i._id}>
                  <Link to={`/sales/invoices/${i._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{i.number}</span><span className="block text-xs text-slate-500">{formatDate(i.invoiceDate)} · balance {formatCurrency(i.due)}</span></span>
                    <span className="text-right"><span className="tabular block">{formatCurrency(i.totals.grandTotal)}</span><StatusPill status={i.status} map={SALES_STATUS} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {plan && (
        <Modal wide open={dialog === "plan"} onClose={() => setDialog(null)} title={`Plan delivery · ${order.number}`}
          footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/orders/${id}/deliveries`, {
            scheduledDate: plan.scheduledDate, slot: plan.slot, vehicle: plan.vehicle || undefined, driver: plan.driver || undefined, notes: plan.notes,
            charges: { delivery: plan.delivery, loading: plan.loading },
            lines: order.lines.filter((l) => Number(plan.qty[l._id]) > 0).map((l) => ({ orderLine: l._id, quantity: plan.qty[l._id] })),
          }), (res) => navigate(`/deliveries/${res.data.data._id}`))}>Plan trip</Button></>}>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date" required><Input type="date" value={plan.scheduledDate} onChange={(e) => setPlan({ ...plan, scheduledDate: e.target.value })} /></Field>
              <Field label="Time slot">
                <Select value={plan.slot} onChange={(e) => setPlan({ ...plan, slot: e.target.value })}>{Object.entries(SLOTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
              </Field>
              <Field label="Vehicle" hint="Can be chosen later, before dispatch">
                <Select value={plan.vehicle} onChange={(e) => setPlan({ ...plan, vehicle: e.target.value })}>
                  <option value="">Later</option>
                  {fleet.vehicles.filter((v) => !["inactive", "maintenance"].includes(v.status)).map((v) => <option key={v._id} value={v._id}>{v.number} · {v.type.replace("_", " ")}{v.capacityKg ? ` · ${v.capacityKg} kg` : ""}{v.status === "on_trip" ? " (on a trip)" : ""}</option>)}
                </Select>
              </Field>
              <Field label="Driver">
                <Select value={plan.driver} onChange={(e) => setPlan({ ...plan, driver: e.target.value })}>
                  <option value="">Later</option>
                  {fleet.drivers.map((d) => <option key={d._id} value={d._id}>{d.name} · {d.mobile}</option>)}
                </Select>
              </Field>
            </div>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Product</th><th className="py-1 text-right">Left to plan</th><th className="w-28 py-1 text-right">This trip</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {order.lines.filter((l) => l.toSchedule > 0).map((l) => (
                  <tr key={l._id}>
                    <td className="py-2"><p className="font-medium">{l.productName}</p><p className="text-xs text-slate-500">{lotLabel(l.lotInfo)}</p></td>
                    <td className="tabular py-2 text-right">{formatQty(l.toSchedule, l.unit)}</td>
                    <td className="py-2"><Input type="number" min="0" max={l.toSchedule} value={plan.qty[l._id]} onChange={(e) => setPlan({ ...plan, qty: { ...plan.qty, [l._id]: e.target.value } })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Delivery charge ₹" hint="Billed on this trip's invoice"><Input type="number" min="0" value={plan.delivery} onChange={(e) => setPlan({ ...plan, delivery: e.target.value })} /></Field>
              <Field label="Loading ₹"><Input type="number" min="0" value={plan.loading} onChange={(e) => setPlan({ ...plan, loading: e.target.value })} /></Field>
              <Field label="Notes for the driver"><Input value={plan.notes} onChange={(e) => setPlan({ ...plan, notes: e.target.value })} /></Field>
            </div>
          </div>
        </Modal>
      )}

      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title={`Cancel ${order.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => run(() => api.post(`/orders/${id}/cancel`, { reason }))}>Cancel order</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>The reserved stock becomes free again and planned trips are cancelled.</p>
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
      <Modal open={dialog === "close"} onClose={() => setDialog(null)} title={`Close ${order.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button loading={busy} disabled={!reason.trim()} onClick={() => run(() => api.post(`/orders/${id}/close`, { reason }))}>Close order</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>Use this when the customer does not need the rest. What was sent stays invoiced; the stock not yet sent is released.</p>
          <Field label="Reason" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ PENDING DELIVERIES REPORT ═════════════════════════════

export function PendingDeliveriesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api.get("/orders/pending-deliveries").then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner />;

  return (
    <div>
      <PageHeader title="Pending deliveries" subtitle={`Goods booked but not yet sent · ${formatCurrency(data.totalPendingValue)} in ${data.orders.length} order(s)`} />
      {data.lateTrips.length > 0 && (
        <Card className="mb-6 border-rose-200">
          <CardHeader title={`Late trips (${data.lateTrips.length})`} subtitle="Planned for an earlier day but not dispatched" />
          <ul className="divide-y divide-slate-100">
            {data.lateTrips.map((d) => (
              <li key={d._id}>
                <Link to={`/deliveries/${d._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium">{d.number}</span> · {d.orderNumber} · {d.customerName}<span className="block text-xs text-slate-500">{formatDate(d.scheduledDate)} · {d.vehicleNumber || "no vehicle"} · {d.driverName || "no driver"}</span></span>
                  <StatusPill status={d.status} map={DELIVERY_STATUS} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        {data.orders.length === 0 ? <EmptyState icon={Truck} title="Nothing pending" message="Every booked order has been sent." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3 font-medium">Order</th><th className="px-5 py-3 font-medium">Promised</th><th className="px-5 py-3 font-medium">Still to send</th><th className="px-5 py-3 text-right font-medium">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.orders.map((o) => (
                  <tr key={o._id} className="align-top">
                    <td className="px-5 py-3">
                      <Link to={`/orders/${o._id}`} className="font-medium text-blue-600 hover:underline">{o.number}</Link>
                      <p className="text-xs text-slate-500">{o.customerName} · {o.city || o.customerMobile}</p>
                      <StatusPill status={o.status} map={ORDER_STATUS} />
                    </td>
                    <td className="px-5 py-3">{o.expectedDate ? <span className={o.overdue ? "font-semibold text-rose-600" : ""}>{formatDate(o.expectedDate)}</span> : "-"}{o.overdue && <Badge tone="red">Late</Badge>}</td>
                    <td className="px-5 py-3">
                      {o.lines.map((l, i) => (
                        <p key={i}>{l.productName} <span className="text-slate-500">({l.lot})</span>: <strong>{formatQty(l.pending, l.unit)}</strong>{l.unscheduled > 0 && l.unscheduled < l.pending ? <span className="text-xs text-slate-500"> · {l.unscheduled} not planned</span> : null}</p>
                      ))}
                      {o.unscheduled && <Badge tone="amber">Needs a trip</Badge>}
                    </td>
                    <td className="tabular px-5 py-3 text-right">{formatCurrency(o.pendingValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

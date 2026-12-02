import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, Calculator, FileText, Plus, Printer, Receipt, ScanLine, Search, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import CustomerPicker from "../../components/sales/CustomerPicker.jsx";
import TileCalculator from "../../components/sales/TileCalculator.jsx";
import { formatCurrency } from "../../utils/format.js";
import { unitShort } from "../../utils/lots.js";
import { computeSalesTotals, RECEIPT_METHODS } from "../../utils/sales.js";
import { useDebounced } from "../../utils/hooks.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const newKey = () => Math.random().toString(36).slice(2);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// List price per stock unit for the customer's price level (falls back to retail)
const listPrice = (product, level) => product.pricing[level] ?? product.pricing.retail ?? 0;

function lineWarning(line) {
  const list = line.listPrice;
  const net = (Number(line.unitPrice) || 0) * (1 - (Number(line.discountPercent) || 0) / 100);
  const off = list > 0 ? (1 - net / list) * 100 : 0;
  if (off > line.product.pricing.maxDiscount + 0.01) return `${r2(off)}% off (limit ${line.product.pricing.maxDiscount}%)`;
  if (line.product.pricing.minSelling > 0 && net < line.product.pricing.minSelling - 0.005) return `below minimum ${formatCurrency(line.product.pricing.minSelling)}`;
  return null;
}

export default function PosPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const scanRef = useRef(null);

  const [warehouses, setWarehouses] = useState([]);
  const [warehouse, setWarehouse] = useState("");
  const [customer, setCustomer] = useState(null);
  const [walkIn, setWalkIn] = useState({ name: "", mobile: "" });
  const [lines, setLines] = useState([]);
  const [charges, setCharges] = useState({ delivery: "", loading: "", other: "" });
  const [payments, setPayments] = useState([]);
  const [extra, setExtra] = useState({ allowMixedShades: false, discountReason: "", notes: "", salesperson: "" });
  const [salespeople, setSalespeople] = useState([]);
  const [quotationId, setQuotationId] = useState(params.get("quotation") || "");

  const [scan, setScan] = useState("");
  const [query, setQuery] = useState("");
  const search = useDebounced(query, 300);
  const [results, setResults] = useState([]);
  const [calcFor, setCalcFor] = useState(null);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);
  const [loading, setLoading] = useState(true);

  const level = customer?.priceLevel || "retail";

  const lookup = async (paramsObj) => (await api.get("/sales/lookup", { params: { ...paramsObj, warehouse } })).data.data;

  const addProduct = (product, patch = {}) => {
    const autoLot = product.lots.length === 1 ? product.lots[0]._id : "";
    setLines((all) => [...all, {
      key: newKey(), product, lot: autoLot, quantity: "1",
      listPrice: listPrice(product, level), unitPrice: String(listPrice(product, level)), discountPercent: "0", ...patch,
    }]);
  };

  // Load warehouses, salespeople, and prefill from ?quotation= or ?customer=
  useEffect(() => {
    (async () => {
      try {
        const w = (await api.get("/warehouses", { params: { status: "active" } })).data.data;
        setWarehouses(w);
        if (w.length >= 1) setWarehouse(w[0]._id);
        if (can("users.view")) api.get("/users", { params: { status: "Active", limit: 100 } }).then((res) => setSalespeople(res.data.data.items)).catch(() => {});
        const customerId = params.get("customer");
        if (customerId) {
          const c = (await api.get(`/customers/${customerId}`)).data.data;
          setCustomer({ ...c, balance: c.account.balance, advance: c.account.advance });
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quotation -> cart (needs the warehouse to know the available lots)
  useEffect(() => {
    if (!quotationId || !warehouse) return;
    (async () => {
      try {
        const q = (await api.get(`/sales/quotations/${quotationId}`)).data.data;
        if (q.customer) {
          const c = (await api.get(`/customers/${q.customer._id}`)).data.data;
          setCustomer({ ...c, balance: c.account.balance, advance: c.account.advance });
        } else setWalkIn({ name: q.prospect?.name || "", mobile: q.prospect?.mobile || "" });
        const next = [];
        for (const l of q.lines) {
          const [p] = await lookup({ code: l.sku });
          if (p) next.push({ key: newKey(), product: p, lot: p.lots.length === 1 ? p.lots[0]._id : "", quantity: String(l.quantity), listPrice: l.listPrice, unitPrice: String(l.unitPrice), discountPercent: String(l.discountPercent) });
        }
        setLines(next);
        toast.success(`Loaded quotation ${q.number}. Choose the batch/shade for each line.`);
      } catch (err) {
        toast.error(getErrorMessage(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotationId, warehouse]);

  // Customer change -> reprice lines at their level
  useEffect(() => {
    setLines((all) => all.map((l) => ({ ...l, listPrice: listPrice(l.product, level), unitPrice: String(listPrice(l.product, level)) })));
  }, [level]);

  useEffect(() => {
    if (search.trim().length < 2 || !warehouse) {
      setResults([]);
      return;
    }
    lookup({ q: search }).then(setResults).catch(() => setResults([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, warehouse]);

  const onScan = async (e) => {
    e.preventDefault();
    if (!scan.trim()) return;
    try {
      const [p] = await lookup({ code: scan.trim() });
      if (!p) toast.error(`No active product with barcode/SKU ${scan}`);
      else {
        const existing = lines.find((l) => l.product._id === p._id && (p.lots.length === 1));
        if (existing) updateLine(existing.key, { quantity: String((Number(existing.quantity) || 0) + 1) });
        else addProduct(p);
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setScan("");
    scanRef.current?.focus();
  };

  const updateLine = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const priced = lines.map((l) => ({ ...l, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, taxRate: l.product.pricing.taxRate }));
  const totals = useMemo(() => computeSalesTotals(priced, charges, "intra"), [priced, charges]);
  const warnings = lines.map((l) => ({ key: l.key, text: lineWarning(l) })).filter((w) => w.text);
  const mixed = useMemo(() => {
    const byProduct = new Map();
    for (const l of lines) {
      if (!l.lot) continue;
      const lot = l.product.lots.find((x) => x._id === l.lot);
      const key = `${lot?.batchNumber}|${lot?.shadeNumber}`;
      if (!byProduct.has(l.product._id)) byProduct.set(l.product._id, { name: l.product.name, keys: new Set() });
      byProduct.get(l.product._id).keys.add(key);
    }
    return [...byProduct.values()].filter((p) => p.keys.size > 1).map((p) => p.name);
  }, [lines]);

  const paid = r2(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const change = r2(Math.max(0, paid - totals.grandTotal));
  const balance = r2(Math.max(0, totals.grandTotal - paid));

  const reset = () => {
    setLines([]);
    setPayments([]);
    setCharges({ delivery: "", loading: "", other: "" });
    setCustomer(null);
    setWalkIn({ name: "", mobile: "" });
    setExtra((x) => ({ ...x, allowMixedShades: false, discountReason: "", notes: "" }));
    setQuotationId("");
    setDone(null);
    scanRef.current?.focus();
  };

  const submit = async () => {
    setSaving("invoice");
    setError("");
    try {
      const res = await api.post("/sales/invoices", {
        warehouse, channel: "pos", customer: customer?._id, walkIn: customer ? undefined : walkIn,
        salesperson: extra.salesperson || undefined, quotation: quotationId || undefined,
        lines: lines.map((l) => ({ product: l.product._id, lot: l.lot, quantity: l.quantity, unitPrice: l.unitPrice, discountPercent: l.discountPercent })),
        charges, payments: warnings.length ? [] : payments.map((p) => ({ ...p, amount: Number(p.amount) })),
        allowMixedShades: extra.allowMixedShades, discountReason: extra.discountReason, notes: extra.notes,
      });
      setDone(res.data);
      if (res.data.data.status === "pending_approval") notifyApprovalsChanged();
    } catch (err) {
      setError(getErrorMessage(err, "Could not complete the sale"));
    } finally {
      setSaving("");
    }
  };

  const saveQuotation = async () => {
    setSaving("quote");
    setError("");
    try {
      const res = await api.post("/sales/quotations", {
        warehouse, customer: customer?._id, prospect: customer ? undefined : { name: walkIn.name, mobile: walkIn.mobile },
        lines: lines.map((l) => ({ product: l.product._id, quantity: l.quantity, unitPrice: l.unitPrice, discountPercent: l.discountPercent })), charges,
      });
      toast.success(res.data.message);
      window.open(`${import.meta.env.BASE_URL}sales/quotations/${res.data.data._id}/print`, "_blank");
      reset();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the quotation"));
    } finally {
      setSaving("");
    }
  };

  if (loading) return <Spinner />;
  const BASE = import.meta.env.BASE_URL;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      {/* ── Left: products ── */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Point of sale</h1>
          <Select className="w-auto" value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setLines([]); }} aria-label="Warehouse">
            {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
          </Select>
        </div>
        <ErrorBanner message={error} />

        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <form onSubmit={onScan} className="relative">
              <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input ref={scanRef} autoFocus className="pl-9" placeholder="Scan barcode or type SKU, press Enter" value={scan} onChange={(e) => setScan(e.target.value)} />
            </form>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" placeholder="Search product name" value={query} onChange={(e) => setQuery(e.target.value)} />
              {results.length > 0 && (
                <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  {results.map((p) => (
                    <li key={p._id}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { addProduct(p); setQuery(""); setResults([]); }}>
                        <span><span className="font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{p.sku} · {p.lots.reduce((s, l) => s + l.available, 0)} {unitShort(p.unit)} in stock</span></span>
                        <span className="tabular text-sm">{formatCurrency(listPrice(p, level))}/{unitShort(p.unit)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title={`Cart · ${lines.length} item(s)`} subtitle={`Prices: ${level} level, per stock unit`} />
          {lines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Scan or search a product to start.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lines.map((l) => {
                const lot = l.product.lots.find((x) => x._id === l.lot);
                const warn = lineWarning(l);
                const total = computeSalesTotals([{ ...l, quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0, taxRate: l.product.pricing.taxRate }]).taxable;
                return (
                  <li key={l.key} className="space-y-2 px-5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{l.product.name}</p>
                        <p className="text-xs text-slate-500">{l.product.sku} · list {formatCurrency(l.listPrice)}/{unitShort(l.product.unit)}{l.product.pricing.priceUnit !== l.product.unit ? ` (${formatCurrency(l.listPrice / (l.product.pricing.factor || 1))}/${unitShort(l.product.pricing.priceUnit)})` : ""}</p>
                      </div>
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
                      <Field label="Batch / shade">
                        <Select value={l.lot} onChange={(e) => updateLine(l.key, { lot: e.target.value })}>
                          <option value="">{l.product.lots.length ? "Choose shade" : "No stock here"}</option>
                          {l.product.lots.map((x) => <option key={x._id} value={x._id}>{x.label} — {x.available} {unitShort(l.product.unit)}</option>)}
                        </Select>
                      </Field>
                      <Field label={`Qty (${unitShort(l.product.unit)})`}>
                        <div className="flex gap-1">
                          <Input type="number" min="0" step="any" value={l.quantity} onChange={(e) => updateLine(l.key, { quantity: e.target.value })} />
                          {l.product.tile?.sqftPerBox && <Button variant="secondary" icon={Calculator} aria-label="Tile calculator" onClick={() => setCalcFor(l)} />}
                        </div>
                      </Field>
                      <Field label="Price ₹"><Input type="number" min="0" step="0.01" value={l.unitPrice} onChange={(e) => updateLine(l.key, { unitPrice: e.target.value })} /></Field>
                      <Field label="Disc %"><Input type="number" min="0" max="100" step="0.5" value={l.discountPercent} onChange={(e) => updateLine(l.key, { discountPercent: e.target.value })} /></Field>
                      <span className="tabular pb-2 text-right text-sm font-semibold">{formatCurrency(total)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1 text-xs">
                      {l.product.tile?.sqftPerBox && Number(l.quantity) > 0 && <Badge tone="slate">{r2(Number(l.quantity) * l.product.tile.sqftPerBox)} sq ft</Badge>}
                      {lot && Number(l.quantity) > lot.available && <Badge tone="red">Only {lot.available} in this shade</Badge>}
                      {warn && <Badge tone="amber">Needs approval: {warn}</Badge>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* ── Right: customer, totals, payment ── */}
      <div className="space-y-4">
        <Card className="space-y-3 p-4">
          <p className="text-sm font-semibold text-slate-700">Customer</p>
          <CustomerPicker value={customer} onChange={setCustomer} />
          {!customer && (
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Walk-in name (optional)" value={walkIn.name} onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })} />
              <Input placeholder="Mobile (optional)" value={walkIn.mobile} onChange={(e) => setWalkIn({ ...walkIn, mobile: e.target.value })} />
            </div>
          )}
          {salespeople.length > 0 && (
            <Select value={extra.salesperson} onChange={(e) => setExtra({ ...extra, salesperson: e.target.value })} aria-label="Salesperson">
              <option value="">Salesperson: me ({user.name})</option>
              {salespeople.map((u) => <option key={u._id} value={u._id}>{u.name}{u.commissionPercent ? ` (${u.commissionPercent}%)` : ""}</option>)}
            </Select>
          )}
        </Card>

        <Card className="space-y-2 p-4 text-sm">
          <div className="grid grid-cols-3 gap-2">
            {["delivery", "loading", "other"].map((k) => (
              <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} ₹`}><Input type="number" min="0" value={charges[k]} onChange={(e) => setCharges({ ...charges, [k]: e.target.value })} /></Field>
            ))}
          </div>
          <dl className="tabular space-y-1 pt-2">
            <div className="flex justify-between text-slate-600"><dt>Taxable</dt><dd>{formatCurrency(totals.taxable)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>GST</dt><dd>{formatCurrency(totals.tax)}</dd></div>
            {totals.charges > 0 && <div className="flex justify-between text-slate-600"><dt>Charges</dt><dd>{formatCurrency(totals.charges)}</dd></div>}
            {totals.roundOff !== 0 && <div className="flex justify-between text-slate-600"><dt>Round off</dt><dd>{formatCurrency(totals.roundOff)}</dd></div>}
            <div className="flex justify-between border-t pt-2 text-xl font-bold text-slate-900"><dt>Total</dt><dd>{formatCurrency(totals.grandTotal)}</dd></div>
          </dl>
          <p className="text-xs text-slate-400">GST split (CGST/SGST or IGST) is set from the customer's state when saved.</p>
        </Card>

        {mixed.length > 0 && (
          <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-medium"><AlertTriangle size={16} /> Different shades of {mixed.join(", ")}</p>
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-amber-600" checked={extra.allowMixedShades} onChange={(e) => setExtra({ ...extra, allowMixedShades: e.target.checked })} />
              Customer agrees to mixed shades {!can("sales.approve") && "(a manager must complete this sale)"}
            </label>
          </Card>
        )}

        {warnings.length > 0 ? (
          <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-medium">This sale needs discount approval</p>
            <p className="mt-1">The stock will be held. Collect the payment after it is approved.</p>
            <Input className="mt-2" placeholder="Reason for the discount" value={extra.discountReason} onChange={(e) => setExtra({ ...extra, discountReason: e.target.value })} />
          </Card>
        ) : (
          <Card className="space-y-2 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">Payment</p>
              <div className="flex gap-1">
                <Button size="sm" variant="secondary" onClick={() => setPayments([{ method: "cash", amount: String(totals.grandTotal), reference: "" }])}>Full cash</Button>
                <Button size="sm" variant="secondary" onClick={() => setPayments([{ method: "upi", amount: String(totals.grandTotal), reference: "" }])}>Full UPI</Button>
              </div>
            </div>
            {payments.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1">
                <Select value={p.method} onChange={(e) => setPayments(payments.map((x, j) => (j === i ? { ...x, method: e.target.value } : x)))} aria-label="Method">
                  {Object.entries(RECEIPT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  {customer?.advance > 0 && <option value="advance">Advance ({formatCurrency(customer.advance)})</option>}
                </Select>
                <Input type="number" min="0" value={p.amount} onChange={(e) => setPayments(payments.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} aria-label="Amount" />
                <Input placeholder="Ref." value={p.reference} onChange={(e) => setPayments(payments.map((x, j) => (j === i ? { ...x, reference: e.target.value } : x)))} aria-label="Reference" />
                <Button variant="ghost" icon={Trash2} aria-label="Remove payment" onClick={() => setPayments(payments.filter((_, j) => j !== i))} />
              </div>
            ))}
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => setPayments([...payments, { method: "cash", amount: String(balance), reference: "" }])}>Add payment</Button>
            <dl className="tabular space-y-1 border-t pt-2 text-sm">
              <div className="flex justify-between"><dt>Paid</dt><dd>{formatCurrency(paid)}</dd></div>
              {change > 0 && <div className="flex justify-between font-semibold text-emerald-700"><dt>Change to give</dt><dd>{formatCurrency(change)}</dd></div>}
              {balance > 0 && <div className="flex justify-between font-semibold text-amber-700"><dt>{customer ? "On credit" : "Still to pay"}</dt><dd>{formatCurrency(balance)}</dd></div>}
            </dl>
          </Card>
        )}

        <div className="grid gap-2">
          <Button icon={Receipt} className="h-12 text-base" loading={saving === "invoice"} disabled={!lines.length || lines.some((l) => !l.lot) || Boolean(saving)} onClick={submit}>
            {warnings.length ? "Send for approval" : `Complete sale ${formatCurrency(totals.grandTotal)}`}
          </Button>
          <Button variant="secondary" icon={FileText} loading={saving === "quote"} disabled={!lines.length || Boolean(saving) || (!customer && !walkIn.name)} onClick={saveQuotation}>
            Save as quotation
          </Button>
          {!customer && !walkIn.name && lines.length > 0 && <p className="text-xs text-slate-500">Enter a name to save a quotation.</p>}
        </div>
      </div>

      <TileCalculator
        open={Boolean(calcFor)}
        onClose={() => setCalcFor(null)}
        tile={calcFor?.product.tile}
        productName={calcFor?.product.name}
        onUse={(boxes) => updateLine(calcFor.key, { quantity: String(boxes) })}
      />

      <Modal open={Boolean(done)} onClose={reset} title={done?.data.status === "pending_approval" ? "Sent for approval" : "Sale complete"}
        footer={<Button onClick={reset}>New sale</Button>}>
        {done && (
          <div className="space-y-4 text-sm">
            <p className="text-lg font-semibold text-slate-900">{done.data.number}</p>
            <p className="text-slate-600">{done.message}</p>
            {done.data.change > 0 && <p className="rounded-lg bg-emerald-50 p-3 text-lg font-semibold text-emerald-800">Give change: {formatCurrency(done.data.change)}</p>}
            <div className="flex flex-wrap gap-2">
              {done.data.status !== "pending_approval" && (
                <>
                  <Button variant="secondary" icon={Printer} onClick={() => window.open(`${BASE}sales/invoices/${done.data._id}/receipt`, "_blank")}>Thermal receipt</Button>
                  <Button variant="secondary" icon={Printer} onClick={() => window.open(`${BASE}sales/invoices/${done.data._id}/print`, "_blank")}>A4 tax invoice</Button>
                </>
              )}
              <Link to={`/sales/invoices/${done.data._id}`} className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-blue-600 hover:bg-blue-50">Open invoice</Link>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

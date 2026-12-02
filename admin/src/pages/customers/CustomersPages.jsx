import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, HandCoins, IndianRupee, MessageCircle, Pencil, Plus, Printer, Receipt, Save, Star, Users, Wallet, TrendingUp } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format.js";
import { ACTIVITY_TYPES, CUSTOMER_TYPES, PRICE_LEVELS, SALES_STATUS, waLink } from "../../utils/sales.js";
import { EntityDocuments } from "../system/SystemPages.jsx";

const ADDRESS = { line1: "", line2: "", city: "", state: "", pincode: "" };
const address = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");
const DEFAULT_LEVEL = { dealer: "dealer", distributor: "dealer", contractor: "wholesale", builder: "wholesale", construction_company: "wholesale" };

// ═════════ List ═════════
export function CustomersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Customers"
      subtitle="Retail buyers, contractors, builders, architects, dealers. Price level follows the customer type."
      actions={can("customers.create") && <Button icon={Plus} onClick={() => navigate("/customers/new")}>Add customer</Button>}
      endpoint="/customers"
      searchPlaceholder="Name, mobile, GSTIN, city or tag"
      showDates={false}
      statuses={[["active", "Active"], ["inactive", "Inactive"]]}
      icon={Users}
      emptyTitle="No customers yet"
      rowLink={(c) => `/customers/${c._id}`}
      columns={[
        { header: "Customer", render: (c) => <><p className="font-medium text-slate-900">{c.businessName || c.name}</p><p className="text-xs text-slate-500">{c.code} · {c.mobile}{c.businessName ? ` · ${c.name}` : ""}</p></> },
        { header: "Type", render: (c) => <><p className="text-slate-700">{CUSTOMER_TYPES[c.type]}</p><p className="text-xs text-slate-500">{PRICE_LEVELS[c.priceLevel]}</p></> },
        { header: "Owes", align: "right", render: (c) => (c.balance < 0 ? <span className="text-emerald-700">{formatCurrency(-c.balance)} adv.</span> : formatCurrency(c.balance)) },
        { header: "Overdue", align: "right", render: (c) => (c.overdue > 0 ? <span className="font-semibold text-rose-600">{formatCurrency(c.overdue)}</span> : <span className="text-slate-400">-</span>) },
        { header: "Lifetime value", align: "right", render: (c) => formatCurrency(c.lifetimeValue) },
        { header: "Last purchase", render: (c) => <span className="text-slate-600">{c.lastPurchase ? formatDate(c.lastPurchase) : "-"}</span> },
      ]}
    />
  );
}

// ═════════ Form ═════════
export function CustomerFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { can } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    name: "", businessName: "", mobile: "", whatsapp: "", email: "", type: "retail", priceLevel: "retail", gstin: "",
    billingAddress: ADDRESS, deliveryAddress: ADDRESS, paymentTermsDays: "0", creditLimit: "0", creditReason: "",
    openingBalance: "0", assignedSalesperson: "", tags: "", notes: "", isActive: true,
  });
  const [original, setOriginal] = useState(null);
  const [staff, setStaff] = useState([]);
  const [sameAddress, setSameAddress] = useState(true);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (can("users.view")) api.get("/users", { params: { status: "Active", limit: 100 } }).then((res) => setStaff(res.data.data.items)).catch(() => {});
    if (!isEdit) return;
    api.get(`/customers/${id}`).then((res) => {
      const c = res.data.data;
      setOriginal(c);
      setForm({
        ...c, billingAddress: { ...ADDRESS, ...c.billingAddress }, deliveryAddress: { ...ADDRESS, ...c.deliveryAddress },
        paymentTermsDays: String(c.paymentTermsDays), creditLimit: String(c.pendingCreditLimit ?? c.creditLimit), creditReason: "",
        assignedSalesperson: c.assignedSalesperson?._id || "", tags: (c.tags || []).join(", "),
      });
      setSameAddress(address(c.deliveryAddress) === "" || address(c.deliveryAddress) === address(c.billingAddress));
    }).catch((err) => setError(getErrorMessage(err))).finally(() => setLoading(false));
  }, [id, isEdit, can]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setAddr = (group, k, v) => setForm((f) => ({ ...f, [group]: { ...f[group], [k]: v } }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = {
        name: form.name, businessName: form.businessName, mobile: form.mobile, whatsapp: form.whatsapp, email: form.email, type: form.type,
        gstin: form.gstin, billingAddress: form.billingAddress, deliveryAddress: sameAddress ? form.billingAddress : form.deliveryAddress,
        paymentTermsDays: form.paymentTermsDays, creditLimit: form.creditLimit, creditReason: form.creditReason,
        assignedSalesperson: form.assignedSalesperson || null, tags: form.tags, notes: form.notes,
      };
      if (can("sales.approve")) body.priceLevel = form.priceLevel;
      const res = isEdit
        ? await api.patch(`/customers/${id}`, { ...body, isActive: form.isActive })
        : await api.post("/customers", { ...body, openingBalance: form.openingBalance });
      toast.success(res.data.message);
      navigate(`/customers/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the customer"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;
  // A plain function (not a component) so the inputs keep focus while typing
  const addressFields = (group) => (
    <div className="grid gap-3 md:grid-cols-3">
      <div className="md:col-span-3"><Input placeholder="Address line 1" value={form[group].line1} onChange={(e) => setAddr(group, "line1", e.target.value)} /></div>
      <div className="md:col-span-3"><Input placeholder="Address line 2" value={form[group].line2} onChange={(e) => setAddr(group, "line2", e.target.value)} /></div>
      <Input placeholder="City" value={form[group].city} onChange={(e) => setAddr(group, "city", e.target.value)} />
      <Input placeholder="State (for GST)" value={form[group].state} onChange={(e) => setAddr(group, "state", e.target.value)} />
      <Input placeholder="PIN code" value={form[group].pincode} onChange={(e) => setAddr(group, "pincode", e.target.value)} />
    </div>
  );

  return (
    <form onSubmit={submit}>
      <Link to={isEdit ? `/customers/${id}` : "/customers"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Back</Link>
      <PageHeader title={isEdit ? `Edit ${original?.name}` : "Add customer"} />
      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card>
          <CardHeader title="Details" />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
            <Field label="Contact name" required><Input required value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Business / firm name"><Input value={form.businessName} onChange={(e) => set("businessName", e.target.value)} /></Field>
            <Field label="Mobile" required hint="10 digits, used to find the customer at the counter"><Input required value={form.mobile} onChange={(e) => set("mobile", e.target.value)} /></Field>
            <Field label="WhatsApp"><Input value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
            <Field label="GSTIN"><Input maxLength={15} value={form.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} /></Field>
            <Field label="Customer type">
              <Select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value, priceLevel: DEFAULT_LEVEL[e.target.value] || "retail" }))}>
                {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Price level" hint={can("sales.approve") ? "Set automatically from the type" : "Only a manager can change this"}>
              <Select value={form.priceLevel} disabled={!can("sales.approve")} onChange={(e) => set("priceLevel", e.target.value)}>
                {Object.entries(PRICE_LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Assigned salesperson">
              <Select value={form.assignedSalesperson} onChange={(e) => set("assignedSalesperson", e.target.value)} disabled={!staff.length}>
                <option value="">None</option>
                {staff.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
              </Select>
            </Field>
            <div className="md:col-span-2"><Field label="Tags" hint="Comma separated, e.g. hotel project, VIP"><Input value={form.tags} onChange={(e) => set("tags", e.target.value)} /></Field></div>
            {isEdit && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} className="h-4 w-4 accent-blue-600" /> Active
              </label>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Addresses" subtitle="The billing state decides CGST+SGST or IGST on invoices" />
          <div className="space-y-4 px-5 py-4">
            <p className="text-sm font-medium text-slate-700">Billing address</p>
            {addressFields("billingAddress")}
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="h-4 w-4 accent-blue-600" /> Deliver to the same address</label>
            {!sameAddress && <><p className="text-sm font-medium text-slate-700">Delivery / site address</p>{addressFields("deliveryAddress")}</>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Credit" subtitle="Credit limit 0 = every bill must be paid in full. A new limit needs approval." />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-4">
            <Field label="Credit limit ₹" hint={original?.pendingCreditLimit != null ? `Waiting approval (current ${formatCurrency(original.creditLimit)})` : undefined}>
              <Input type="number" min="0" value={form.creditLimit} onChange={(e) => set("creditLimit", e.target.value)} />
            </Field>
            <Field label="Payment terms (days)"><Input type="number" min="0" value={form.paymentTermsDays} onChange={(e) => set("paymentTermsDays", e.target.value)} /></Field>
            <Field label="Reason for credit"><Input value={form.creditReason} onChange={(e) => set("creditReason", e.target.value)} placeholder="e.g. Regular contractor, 3 years" /></Field>
            {!isEdit && <Field label="Opening balance ₹" hint="Amount already owed today"><Input type="number" step="0.01" value={form.openingBalance} onChange={(e) => set("openingBalance", e.target.value)} /></Field>}
          </div>
        </Card>

        <Card className="p-5"><Field label="Notes"><Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Field></Card>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Save} loading={saving}>Save customer</Button>
        </div>
      </div>
    </form>
  );
}

// ═════════ Detail ═════════
function Activity({ customerId }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ type: "call", subject: "", notes: "", dueDate: "", rating: "5" });
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    api.get("/customers/activities", { params: { customer: customerId, limit: 100 } }).then((res) => setItems(res.data.data.items)).catch(() => setItems([]));
  }, [customerId, refresh]);

  const add = async (e) => {
    e.preventDefault();
    try {
      await api.post("/customers/activities", { ...form, customer: customerId, dueDate: form.dueDate || undefined, rating: form.type === "feedback" ? form.rating : undefined });
      setForm({ type: "call", subject: "", notes: "", dueDate: "", rating: "5" });
      setRefresh((n) => n + 1);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const close = async (a) => {
    try {
      await api.post(`/customers/activities/${a._id}/close`, {});
      setRefresh((n) => n + 1);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5">
        <form onSubmit={add} className="space-y-3">
          <p className="font-semibold text-slate-900">Log activity</p>
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {Object.entries(ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Input required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <Textarea placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          {form.type === "follow_up" && <Field label="Follow up on"><Input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>}
          {form.type === "feedback" && (
            <Field label="Rating">
              <Select value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</Select>
            </Field>
          )}
          <Button type="submit" icon={Plus}>Save</Button>
        </form>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="History" />
        {!items ? <Spinner /> : items.length === 0 ? <EmptyState title="No activity yet" /> : (
          <ul className="divide-y divide-slate-100">
            {items.map((a) => (
              <li key={a._id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    {a.subject} <Badge tone={a.type === "complaint" ? "red" : a.type === "follow_up" ? "blue" : "slate"}>{ACTIVITY_TYPES[a.type]}</Badge>
                    {a.rating ? <span className="ml-1 text-amber-500">{"★".repeat(a.rating)}</span> : null}
                    {a.status === "open" && <Badge tone="amber">Open</Badge>}
                  </p>
                  {a.notes && <p className="text-slate-600">{a.notes}</p>}
                  <p className="text-xs text-slate-500">{a.createdByName} · {formatDateTime(a.createdAt)}{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ""}{a.closingNote ? ` · ${a.closingNote}` : ""}</p>
                </div>
                {a.status === "open" && <Button size="sm" variant="secondary" onClick={() => close(a)}>Done</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Statement({ customerId }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get(`/customers/${customerId}/statement`).then((res) => setData(res.data.data)).catch(() => setData({ entries: [], opening: 0, closing: 0 }));
  }, [customerId]);
  if (!data) return <Spinner />;
  return (
    <Card>
      <CardHeader title="Account statement" subtitle="Debit = customer owes more · Credit = customer paid or returned" action={<Button size="sm" variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-5 py-2 font-medium">Date</th><th className="px-5 py-2 font-medium">Particulars</th><th className="px-5 py-2 text-right font-medium">Debit</th><th className="px-5 py-2 text-right font-medium">Credit</th><th className="px-5 py-2 text-right font-medium">Balance</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.entries.map((e) => (
              <tr key={e._id}>
                <td className="whitespace-nowrap px-5 py-2 text-slate-600">{formatDate(e.date)}</td>
                <td className="px-5 py-2">{e.narration} <span className="text-xs text-slate-400">{e.referenceNumber}</span></td>
                <td className="tabular px-5 py-2 text-right text-rose-700">{e.debit ? formatCurrency(e.debit) : ""}</td>
                <td className="tabular px-5 py-2 text-right text-emerald-700">{e.credit ? formatCurrency(e.credit) : ""}</td>
                <td className="tabular px-5 py-2 text-right font-medium">{formatCurrency(e.balance)}</td>
              </tr>
            ))}
            <tr className="bg-slate-50"><td /><td className="px-5 py-2 font-semibold">Closing balance {data.closing < 0 ? "(advance)" : ""}</td><td /><td /><td className="tabular px-5 py-2 text-right font-semibold">{formatCurrency(data.closing)}</td></tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const TABS = [["activity", "Activity"], ["statement", "Statement"], ["invoices", "Invoices"], ["quotations", "Quotations"], ["details", "Details"]];

export function CustomerDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [c, setC] = useState(null);
  const [tab, setTab] = useState("activity");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setC((await api.get(`/customers/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!c) return <Spinner />;
  const a = c.account;

  return (
    <div>
      <Link to="/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowLeft size={16} /> Customers</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{c.businessName || c.name}</h1>
            <Badge tone="blue">{CUSTOMER_TYPES[c.type]}</Badge><Badge tone="slate">{PRICE_LEVELS[c.priceLevel]}</Badge>
            {!c.isActive && <Badge tone="red">Inactive</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">{c.code} · {c.name} · {c.mobile}{c.gstin ? ` · GSTIN ${c.gstin}` : ""}{c.assignedSalesperson ? ` · ${c.assignedSalesperson.name}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {can("sales.create", "pos.create") && c.isActive && <Button icon={Receipt} onClick={() => navigate(`/pos?customer=${c._id}`)}>New sale</Button>}
          {can("sales.collect") && <Button variant="secondary" icon={HandCoins} onClick={() => navigate(`/sales/receipts/new?customer=${c._id}`)}>Receive payment</Button>}
          <a href={waLink(c.whatsapp || c.mobile, `Namaste ${c.name}, `)} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-emerald-700 hover:bg-emerald-50"><MessageCircle size={16} /> WhatsApp</a>
          {can("customers.edit") && <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/customers/${c._id}/edit`)}>Edit</Button>}
        </div>
      </div>

      {c.pendingCreditLimit != null && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Credit limit change to {formatCurrency(c.pendingCreditLimit)} is waiting for approval.</div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={a.balance < 0 ? "Advance with us" : "Owes us"} value={formatCurrency(Math.abs(a.balance))} icon={IndianRupee} tone={a.balance < 0 ? "green" : "blue"} />
        <StatCard label="Overdue" value={formatCurrency(a.overdue)} icon={AlertTriangle} tone={a.overdue ? "rose" : "green"} />
        <StatCard label="Unused advance" value={formatCurrency(a.advance)} icon={Wallet} tone="violet" />
        <StatCard label="Available credit" value={c.creditLimit ? formatCurrency(a.availableCredit) : "No credit"} sub={c.creditLimit ? `limit ${formatCurrency(c.creditLimit)}` : undefined} icon={Star} tone="slate" />
        <StatCard label="Lifetime value" value={formatCurrency(c.stats.lifetimeValue)} sub={`${c.stats.invoices} invoice(s) · last ${c.stats.lastPurchase ? formatDate(c.stats.lastPurchase) : "-"}`} icon={TrendingUp} tone="green" />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium ${tab === k ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}{k === "activity" && c.stats.openActivities ? ` (${c.stats.openActivities} open)` : ""}
          </button>
        ))}
      </div>

      {tab === "activity" && <Activity customerId={c._id} />}
      {tab === "statement" && <Statement customerId={c._id} />}
      {tab === "invoices" && (
        <DocList endpoint="/sales/invoices" extraParams={{ customer: c._id }} rowLink={(i) => `/sales/invoices/${i._id}`} emptyTitle="No invoices"
          columns={[
            { header: "Invoice", render: (i) => <><p className="font-medium text-slate-900">{i.number}</p><p className="text-xs text-slate-500">{formatDate(i.invoiceDate)}</p></> },
            { header: "Total", align: "right", render: (i) => formatCurrency(i.totals?.grandTotal) },
            { header: "Balance", align: "right", render: (i) => formatCurrency(i.due) },
            { header: "Status", render: (i) => <StatusPill status={i.status} map={SALES_STATUS} /> },
          ]} />
      )}
      {tab === "quotations" && (
        <DocList endpoint="/sales/quotations" extraParams={{ customer: c._id }} rowLink={(q) => `/sales/quotations/${q._id}`} emptyTitle="No quotations"
          columns={[
            { header: "Quotation", render: (q) => <><p className="font-medium text-slate-900">{q.number}</p><p className="text-xs text-slate-500">{formatDate(q.quotationDate)}</p></> },
            { header: "Total", align: "right", render: (q) => formatCurrency(q.totals?.grandTotal) },
            { header: "Status", render: (q) => <StatusPill status={q.status} map={SALES_STATUS} /> },
          ]} />
      )}
      {tab === "details" && (
        <Card className="p-5">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Billing address</dt><dd className="text-slate-900">{address(c.billingAddress) || "-"}</dd></div>
            <div><dt className="text-slate-500">Delivery address</dt><dd className="text-slate-900">{address(c.deliveryAddress) || address(c.billingAddress) || "-"}</dd></div>
            <div><dt className="text-slate-500">Email</dt><dd className="text-slate-900">{c.email || "-"}</dd></div>
            <div><dt className="text-slate-500">Payment terms</dt><dd className="text-slate-900">{c.paymentTermsDays} days</dd></div>
            <div><dt className="text-slate-500">Tags</dt><dd className="text-slate-900">{c.tags?.join(", ") || "-"}</dd></div>
            <div><dt className="text-slate-500">Average invoice</dt><dd className="text-slate-900">{formatCurrency(c.stats.averageInvoice)}</dd></div>
            {c.notes && <div className="sm:col-span-2"><dt className="text-slate-500">Notes</dt><dd className="text-slate-900">{c.notes}</dd></div>}
          </dl>
        </Card>
      )}
      <EntityDocuments entityType="Customer" entityId={id} entityLabel={c.businessName || c.name} category="customer" />
    </div>
  );
}

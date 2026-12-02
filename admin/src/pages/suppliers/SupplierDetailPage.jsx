import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Clock, IndianRupee, Pencil, Printer, Wallet } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { Card, CardHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Input } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { EntityDocuments } from "../system/SystemPages.jsx";

function Facts({ items }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.filter(([, v]) => v).map(([label, value]) => (
        <div key={label}><dt className="text-slate-500">{label}</dt><dd className="font-medium text-slate-900">{value}</dd></div>
      ))}
    </dl>
  );
}

function Statement({ supplierId }) {
  const [range, setRange] = useState({ from: "", to: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/suppliers/${supplierId}/statement`, { params: { from: range.from || undefined, to: range.to || undefined } })
      .then((res) => setData(res.data.data))
      .catch((err) => setError(getErrorMessage(err)));
  }, [supplierId, range.from, range.to]);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;

  return (
    <Card>
      <CardHeader
        title="Account statement"
        subtitle="Credit = we owe more (bills). Debit = we owe less (payments, returns)."
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Input type="date" className="w-40" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />
            <Input type="date" className="w-40" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
            <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()}>Print</Button>
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2 font-medium">Date</th>
              <th className="px-5 py-2 font-medium">Particulars</th>
              <th className="px-5 py-2 text-right font-medium">Debit</th>
              <th className="px-5 py-2 text-right font-medium">Credit</th>
              <th className="px-5 py-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr className="bg-slate-50/60"><td className="px-5 py-2" /><td className="px-5 py-2 font-medium">Opening balance</td><td /><td /><td className="tabular px-5 py-2 text-right font-medium">{formatCurrency(data.opening)}</td></tr>
            {data.entries.map((e) => (
              <tr key={e._id}>
                <td className="whitespace-nowrap px-5 py-2 text-slate-600">{formatDate(e.date)}</td>
                <td className="px-5 py-2"><span className="text-slate-900">{e.narration}</span> <span className="text-xs text-slate-400">{e.referenceNumber}</span></td>
                <td className="tabular px-5 py-2 text-right text-emerald-700">{e.debit ? formatCurrency(e.debit) : ""}</td>
                <td className="tabular px-5 py-2 text-right text-rose-700">{e.credit ? formatCurrency(e.credit) : ""}</td>
                <td className="tabular px-5 py-2 text-right font-medium">{formatCurrency(e.balance)}</td>
              </tr>
            ))}
            <tr className="bg-slate-50/60"><td /><td className="px-5 py-2 font-semibold">Closing balance (we owe)</td><td /><td /><td className="tabular px-5 py-2 text-right font-semibold">{formatCurrency(data.closing)}</td></tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const TABS = [["overview", "Overview"], ["statement", "Statement"], ["catalog", "Products"], ["orders", "Orders"], ["bills", "Bills"]];

export default function SupplierDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [s, setS] = useState(null);
  const [tab, setTab] = useState("overview");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/suppliers/${id}`);
      setS(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load supplier"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!s) return <Spinner />;

  const a = s.account;
  const p = s.performance;
  const creditUsed = s.creditLimit > 0 ? Math.round((a.balance / s.creditLimit) * 100) : null;
  const acct = s.bank?.accountNumber ? `${s.bank.bankName || "Bank"} ••••${s.bank.accountNumber.slice(-4)} (${s.bank.ifsc})` : null;

  return (
    <div>
      <Link to="/suppliers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden">
        <ArrowLeft size={16} /> Suppliers
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{s.name}</h1>
            <StatusPill status={s.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">{s.code}{s.gstin ? ` · GSTIN ${s.gstin}` : ""} · {s.paymentTermsDays} days credit</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {can("purchases.create") && s.status === "active" && <Button onClick={() => navigate(`/purchases/orders/new?supplier=${s._id}`)}>New purchase order</Button>}
          {can("accounting.create") && <Button variant="secondary" icon={Wallet} onClick={() => navigate(`/purchases/payments/new?supplier=${s._id}`)}>Pay</Button>}
          {can("suppliers.edit") && <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/suppliers/${s._id}/edit`)}>Edit</Button>}
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="We owe" value={formatCurrency(a.balance)} sub={`${a.openBills} open bill(s)`} icon={IndianRupee} tone="blue" />
        <StatCard label="Overdue" value={formatCurrency(a.overdue)} icon={AlertTriangle} tone={a.overdue > 0 ? "rose" : "green"} />
        <StatCard label="Due in 7 days" value={formatCurrency(a.dueSoon)} icon={Clock} tone="amber" />
        <StatCard label="Credit limit used" value={creditUsed === null ? "No limit" : `${creditUsed}%`} sub={s.creditLimit ? `of ${formatCurrency(s.creditLimit)}` : undefined} icon={Wallet} tone={creditUsed > 100 ? "rose" : "slate"} />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium ${tab === key ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Contact & bank" />
            <div className="px-5 py-4">
              <Facts items={[
                ["Company", s.companyName], ["Contact person", s.contactPerson], ["Phone", s.phone], ["WhatsApp", s.whatsapp], ["Email", s.email],
                ["Address", [s.address?.line1, s.address?.line2, s.address?.city, s.address?.state, s.address?.pincode].filter(Boolean).join(", ")],
                ["PAN", s.pan], ["Registration no.", s.registrationNumber], ["Bank account", acct], ["UPI", s.bank?.upiId],
                ["Agreement", s.agreement?.startDate ? `${formatDate(s.agreement.startDate)} – ${formatDate(s.agreement.endDate)}` : null],
                ["Rating", s.rating ? `${s.rating} / 5` : null],
              ]} />
              {s.notes && <p className="mt-4 text-sm text-slate-700">{s.notes}</p>}
              {s.documents?.length > 0 && (
                <div className="mt-4 space-y-1 text-sm">
                  {s.documents.map((d) => <a key={d.url} href={d.url} target="_blank" rel="noreferrer" className="block text-blue-600 hover:underline">{d.name}</a>)}
                </div>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Performance" subtitle="From purchase orders and goods receipts" />
            <div className="px-5 py-4">
              <Facts items={[
                ["Orders", String(p.orders)], ["Open orders", String(p.openOrders)], ["Total ordered", formatCurrency(p.totalOrdered)],
                ["Deliveries received", String(p.deliveries)],
                ["Delivered on time", p.onTimePercent === null ? "No dated deliveries yet" : `${p.onTimePercent}%`],
                ["Rejected at quality check", p.rejectionPercent === null ? "-" : `${p.rejectionPercent}%`],
                ["Average lead time", p.avgLeadTimeDays === null ? "-" : `${p.avgLeadTimeDays} days`],
                ["Total billed / paid", `${formatCurrency(a.billed)} / ${formatCurrency(a.paid)}`],
              ]} />
            </div>
          </Card>
        </div>
      )}

      {tab === "statement" && <Statement supplierId={s._id} />}

      {tab === "catalog" && (
        <Card>
          <CardHeader title="Products bought from this supplier" subtitle="Updated automatically from goods receipts" />
          {s.catalog.length === 0 ? (
            <EmptyState title="Nothing purchased yet" />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-2 font-medium">Product</th><th className="px-5 py-2 text-right font-medium">Last price</th><th className="px-5 py-2 font-medium">Last bought</th><th className="px-5 py-2 text-right font-medium">Lead time</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.catalog.map((c) => (
                  <tr key={c.product?._id}>
                    <td className="px-5 py-2.5"><Link to={`/products/${c.product?._id}`} className="font-medium text-slate-900 hover:text-blue-600">{c.product?.name}</Link><p className="text-xs text-slate-500">{c.product?.sku}</p></td>
                    <td className="tabular px-5 py-2.5 text-right">{c.lastPrice !== null ? `${formatCurrency(c.lastPrice)} / ${c.product?.units?.base}` : "-"}</td>
                    <td className="px-5 py-2.5 text-slate-600">{formatDate(c.lastPurchasedAt)}</td>
                    <td className="tabular px-5 py-2.5 text-right">{c.leadTimeDays !== null ? `${c.leadTimeDays} days` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === "orders" && (
        <DocList
          endpoint="/purchases/orders" extraParams={{ supplier: s._id }} rowLink={(o) => `/purchases/orders/${o._id}`} emptyTitle="No purchase orders"
          columns={[
            { header: "Order", render: (o) => <><p className="font-medium text-slate-900">{o.number}</p><p className="text-xs text-slate-500">{formatDate(o.orderDate)}</p></> },
            { header: "Received", render: (o) => `${o.receivedPercent}%` },
            { header: "Total", align: "right", render: (o) => formatCurrency(o.totals?.grandTotal) },
            { header: "Status", render: (o) => <StatusPill status={o.status} /> },
          ]}
        />
      )}

      {tab === "bills" && (
        <DocList
          endpoint="/purchases/invoices" extraParams={{ supplier: s._id }} rowLink={(i) => `/purchases/invoices/${i._id}`} emptyTitle="No bills"
          columns={[
            { header: "Bill", render: (i) => <><p className="font-medium text-slate-900">{i.supplierInvoiceNumber}</p><p className="text-xs text-slate-500">{i.number} · {formatDate(i.invoiceDate)}</p></> },
            { header: "Due date", render: (i) => <span className={i.overdue ? "font-semibold text-rose-600" : ""}>{formatDate(i.dueDate)}</span> },
            { header: "Total", align: "right", render: (i) => formatCurrency(i.totals?.grandTotal) },
            { header: "Due", align: "right", render: (i) => formatCurrency(i.due) },
            { header: "Status", render: (i) => <StatusPill status={i.status} /> },
          ]}
        />
      )}
      <EntityDocuments entityType="Supplier" entityId={id} entityLabel={s.name} category="supplier" />
    </div>
  );
}

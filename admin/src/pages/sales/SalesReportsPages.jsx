import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Download, IndianRupee, MessageCircle, Users, Wallet } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Input } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { exportCsv } from "../../utils/exportCsv.js";
import { ACTIVITY_TYPES, waLink } from "../../utils/sales.js";

// ── Receivables: who owes us ──
export function ReceivablesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/sales/receivables").then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;

  const reminder = (r) =>
    `Namaste ${r.businessName || r.name}, this is a reminder from Hanuman Tiles that ${formatCurrency(r.balance)} is pending on your account${r.overdue > 0 ? ` (${formatCurrency(r.overdue)} overdue)` : ""}. Kindly arrange the payment. Thank you.`;

  return (
    <div>
      <PageHeader
        title="Customer receivables"
        subtitle="What customers owe us, overdue first. Send a WhatsApp reminder in one click."
        actions={<Button variant="secondary" icon={Download} disabled={!data.rows.length} onClick={() => exportCsv("receivables.csv", [
          { header: "Customer", value: (r) => r.businessName || r.name }, { header: "Mobile", value: (r) => r.mobile },
          { header: "Owes", value: (r) => r.balance }, { header: "Overdue", value: (r) => r.overdue }, { header: "Days overdue", value: (r) => r.daysOverdue },
        ], data.rows)}>Export CSV</Button>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Customers owe us" value={formatCurrency(data.totals.receivable)} icon={IndianRupee} tone="blue" />
        <StatCard label="Overdue" value={formatCurrency(data.totals.overdue)} icon={AlertTriangle} tone={data.totals.overdue ? "rose" : "green"} />
        <StatCard label="Advances held" value={formatCurrency(data.totals.advances)} sub="Paid by customers, not yet used" icon={Wallet} tone="violet" />
        <StatCard label="Customers owing" value={data.totals.customers} icon={Users} tone="slate" />
      </div>
      <Card>
        {data.rows.length === 0 ? <EmptyState title="Nobody owes anything" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3 font-medium">Customer</th><th className="px-5 py-3 text-right font-medium">Balance</th><th className="px-5 py-3 text-right font-medium">Overdue</th><th className="px-5 py-3 font-medium">Oldest due</th><th className="px-5 py-3" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r._id}>
                    <td className="px-5 py-3">
                      <Link to={`/customers/${r._id}`} className="font-medium text-slate-900 hover:text-blue-600">{r.businessName || r.name}</Link>
                      <p className="text-xs text-slate-500">{r.code} · {r.mobile} {r.overLimit && <Badge tone="red">Over limit</Badge>}</p>
                    </td>
                    <td className={`tabular px-5 py-3 text-right font-medium ${r.balance < 0 ? "text-emerald-700" : ""}`}>{r.balance < 0 ? `${formatCurrency(-r.balance)} advance` : formatCurrency(r.balance)}</td>
                    <td className={`tabular px-5 py-3 text-right ${r.overdue ? "font-semibold text-rose-600" : "text-slate-400"}`}>{r.overdue ? formatCurrency(r.overdue) : "-"}</td>
                    <td className="px-5 py-3 text-slate-600">{r.oldestDue ? `${formatDate(r.oldestDue)}${r.daysOverdue ? ` (${r.daysOverdue} days late)` : ""}` : "-"}</td>
                    <td className="px-5 py-3 text-right">
                      {r.balance > 0 && (
                        <a href={waLink(r.whatsapp || r.mobile, reminder(r))} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
                          <MessageCircle size={16} /> Remind
                        </a>
                      )}
                    </td>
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

// ── Sales & commission by salesperson ──
export function CommissionPage() {
  const first = new Date();
  first.setDate(1);
  const [range, setRange] = useState({ from: first.toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/sales/reports/salespeople", { params: range }).then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [range]);

  return (
    <div>
      <PageHeader
        title="Sales by salesperson"
        subtitle="Commission = salesperson's % of the taxable value, reduced for returns"
        actions={
          <div className="flex items-center gap-2">
            <Input type="date" className="w-40" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />
            <Input type="date" className="w-40" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
          </div>
        }
      />
      <ErrorBanner message={error} />
      <Card>
        {!data ? <Spinner /> : data.rows.length === 0 ? <EmptyState title="No sales in this period" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Salesperson</th><th className="px-5 py-3 text-right font-medium">Invoices</th>
                  <th className="px-5 py-3 text-right font-medium">Sales (taxable)</th><th className="px-5 py-3 text-right font-medium">Returns</th>
                  <th className="px-5 py-3 text-right font-medium">Discount given</th><th className="px-5 py-3 text-right font-medium">Gross profit</th><th className="px-5 py-3 text-right font-medium">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r._id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{r.name}</td>
                    <td className="tabular px-5 py-3 text-right">{r.invoices}</td>
                    <td className="tabular px-5 py-3 text-right">{formatCurrency(r.sales)}</td>
                    <td className="tabular px-5 py-3 text-right text-rose-600">{r.returned ? formatCurrency(r.returned) : "-"}</td>
                    <td className="tabular px-5 py-3 text-right">{formatCurrency(r.discount)}</td>
                    <td className="tabular px-5 py-3 text-right">{formatCurrency(r.grossProfit)}</td>
                    <td className="tabular px-5 py-3 text-right font-semibold">{formatCurrency(r.commission)}</td>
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

// ── Follow-ups and complaints ──
export function FollowUpsPage() {
  const toast = useToast();
  const { can } = useAuth();
  const [view, setView] = useState("due");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const params = view === "due" ? { due: "1", mine: "1" } : view === "complaints" ? { type: "complaint", status: "open" } : { type: "follow_up", status: "open" };
    api.get("/customers/activities", { params: { ...params, limit: 100 } }).then((res) => setItems(res.data.data.items)).catch((err) => setError(getErrorMessage(err)));
  }, [view, refresh]);

  const done = async (a) => {
    const note = window.prompt("What happened? (optional)") ?? null;
    if (note === null) return;
    try {
      await api.post(`/customers/activities/${a._id}/close`, { note });
      toast.success("Marked done");
      setRefresh((n) => n + 1);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader title="Follow-ups & complaints" subtitle="Calls to make and customer issues to resolve. Add them from a customer's page." />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {[["due", "My follow-ups due"], ["all", "All open follow-ups"], ["complaints", "Open complaints"]].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${view === k ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>{label}</button>
        ))}
      </div>
      <ErrorBanner message={error} />
      <Card>
        {!items ? <Spinner /> : items.length === 0 ? <EmptyState title="Nothing open" /> : (
          <ul className="divide-y divide-slate-100">
            {items.map((a) => (
              <li key={a._id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <p className="font-medium text-slate-900">{a.subject} <Badge tone={a.type === "complaint" ? "red" : "blue"}>{ACTIVITY_TYPES[a.type]}</Badge></p>
                  <p className="text-slate-600"><Link to={`/customers/${a.customer?._id}`} className="text-blue-600 hover:underline">{a.customer?.name}</Link> · {a.customer?.mobile}{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ""}{a.assignedTo ? ` · ${a.assignedTo.name}` : ""}</p>
                  {a.notes && <p className="text-slate-500">{a.notes}</p>}
                </div>
                {can("customers.view") && <Button size="sm" variant="secondary" onClick={() => done(a)}>Mark done</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

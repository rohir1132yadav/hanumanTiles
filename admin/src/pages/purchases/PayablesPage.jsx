import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Clock, Download, IndianRupee, Users } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { Card, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { exportCsv } from "../../utils/exportCsv.js";

// Accounts payable: what we owe each supplier, what is overdue and what is due soon.
export default function PayablesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/purchases/payables").then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <Spinner />;

  const onExport = () =>
    exportCsv("supplier-payables.csv", [
      { header: "Supplier", value: (r) => r.name },
      { header: "Code", value: (r) => r.code },
      { header: "We owe", value: (r) => r.balance },
      { header: "Overdue", value: (r) => r.overdue },
      { header: "Due in 7 days", value: (r) => r.dueSoon },
      { header: "Open bills", value: (r) => r.openBills },
      { header: "Oldest due date", value: (r) => (r.oldestDue ? formatDate(r.oldestDue) : "") },
    ], data.rows);

  return (
    <div>
      <PageHeader
        title="Supplier payables"
        subtitle="What we owe each supplier, from the supplier ledger. Overdue first."
        actions={<Button variant="secondary" icon={Download} onClick={onExport} disabled={!data.rows.length}>Export CSV</Button>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total we owe" value={formatCurrency(data.totals.balance)} icon={IndianRupee} tone="blue" />
        <StatCard label="Overdue" value={formatCurrency(data.totals.overdue)} icon={AlertTriangle} tone={data.totals.overdue ? "rose" : "green"} />
        <StatCard label="Due in the next 7 days" value={formatCurrency(data.totals.dueSoon)} icon={Clock} tone="amber" />
        <StatCard label="Suppliers with a balance" value={data.totals.suppliers} icon={Users} tone="slate" />
      </div>
      <Card>
        {data.rows.length === 0 ? <EmptyState title="Nothing owed" message="All supplier accounts are settled." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Supplier</th><th className="px-5 py-3 text-right font-medium">We owe</th>
                  <th className="px-5 py-3 text-right font-medium">Overdue</th><th className="px-5 py-3 text-right font-medium">Due in 7 days</th>
                  <th className="px-5 py-3 text-right font-medium">Open bills</th><th className="px-5 py-3 font-medium">Oldest due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r._id}>
                    <td className="px-5 py-3">
                      <Link to={`/suppliers/${r._id}`} className="font-medium text-slate-900 hover:text-blue-600">{r.name}</Link>
                      <p className="text-xs text-slate-500">{r.code}{r.phone ? ` · ${r.phone}` : ""} {r.overLimit && <Badge tone="red">Over credit limit</Badge>}</p>
                    </td>
                    <td className="tabular px-5 py-3 text-right font-medium">{formatCurrency(r.balance)}</td>
                    <td className={`tabular px-5 py-3 text-right ${r.overdue ? "font-semibold text-rose-600" : "text-slate-400"}`}>{r.overdue ? formatCurrency(r.overdue) : "-"}</td>
                    <td className="tabular px-5 py-3 text-right">{r.dueSoon ? formatCurrency(r.dueSoon) : "-"}</td>
                    <td className="tabular px-5 py-3 text-right">{r.openBills}</td>
                    <td className="px-5 py-3 text-slate-600">{r.oldestDue ? formatDate(r.oldestDue) : "-"}</td>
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

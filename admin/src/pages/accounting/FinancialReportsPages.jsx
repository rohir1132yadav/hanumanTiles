import { useCallback, useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { CheckCircle2, Download, Printer, XCircle } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency, formatDate, monthLabel } from "../../utils/format.js";
import { exportCsv } from "../../utils/exportCsv.js";
import { firstOfMonth, todayIso, ACCOUNT_TYPES } from "../../utils/accounting.js";
import { AccountingTabs } from "./AccountingPages.jsx";

const money = (n) => (n < 0 ? `(${formatCurrency(-n)})` : formatCurrency(n));

function ReportTabs() {
  const tab = ({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="mb-4 flex flex-wrap gap-1 print:hidden">
      <NavLink to="/accounting/reports/profit-loss" className={tab}>Profit & loss</NavLink>
      <NavLink to="/accounting/reports/balance-sheet" className={tab}>Balance sheet</NavLink>
      <NavLink to="/accounting/reports/trial-balance" className={tab}>Trial balance</NavLink>
      <NavLink to="/accounting/reports/gst" className={tab}>GST summary</NavLink>
    </div>
  );
}

/** Loads a report whenever the params change. */
function useReport(path, params) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const key = JSON.stringify(params);
  const load = useCallback(() => {
    setError("");
    api.get(path, { params: JSON.parse(key) }).then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [path, key]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, load };
}

function Shell({ title, subtitle, controls, onExport, children }) {
  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} actions={(
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {controls}
          {onExport && <Button variant="secondary" icon={Download} onClick={onExport}>Export</Button>}
          <Button variant="ghost" icon={Printer} onClick={() => window.print()}>Print</Button>
        </div>
      )} />
      <div className="print:hidden"><AccountingTabs /></div>
      <ReportTabs />
      {children}
    </div>
  );
}

function GroupTable({ groups, sign = 1 }) {
  return groups.map((g) => (
    <div key={g.group}>
      <p className="flex justify-between bg-slate-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><span>{g.group}</span><span className="tabular">{money(sign * g.total)}</span></p>
      {g.accounts.map((a) => (
        <Link key={a._id} to={`/accounting/accounts/${a._id}`} className="flex justify-between px-5 py-1.5 text-sm hover:bg-slate-50">
          <span><span className="tabular mr-2 text-slate-400">{a.code}</span>{a.name}</span><span className="tabular">{money(sign * a.amount)}</span>
        </Link>
      ))}
    </div>
  ));
}

const Row = ({ label, value, strong, tone }) => (
  <div className={`flex justify-between px-5 py-2.5 text-sm ${strong ? "border-t border-slate-200 font-semibold" : ""}`}>
    <span>{label}</span><span className={`tabular ${tone || ""}`}>{money(value)}</span>
  </div>
);

// ═════════════════════════════ PROFIT & LOSS ═════════════════════════════

export function ProfitLossPage() {
  const [p, setP] = useState({ from: firstOfMonth(), to: todayIso(), branch: "" });
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    api.get("/branches").then((res) => setBranches(res.data.data)).catch(() => {});
  }, []);
  const { data, error, load } = useReport("/accounting/reports/profit-loss", { from: p.from, to: p.to, branch: p.branch || undefined });

  return (
    <Shell title="Profit & loss" subtitle={data ? `${formatDate(data.from)} – ${formatDate(data.to)}` : ""}
      controls={(
        <>
          <Input type="date" className="w-40" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} aria-label="From" />
          <Input type="date" className="w-40" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} aria-label="To" />
          <Select className="w-44" value={p.branch} onChange={(e) => setP({ ...p, branch: e.target.value })}><option value="">All branches</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select>
        </>
      )}
      onExport={data ? () => exportCsv(`profit-loss-${p.from}-${p.to}.csv`, [{ header: "Group", value: (r) => r.group }, { header: "Account", value: (r) => r.name }, { header: "Amount", value: (r) => r.amount }],
        [...data.income, ...data.expenses].flatMap((g) => g.accounts.map((a) => ({ group: g.group, name: `${a.code} ${a.name}`, amount: a.amount })))) : null}>
      <ErrorBanner message={error} onRetry={load} />
      {!data ? <Spinner /> : (
        <Card className="max-w-3xl">
          <CardHeader title="Trading" />
          <GroupTable groups={data.income.filter((g) => g.group === "Sales")} />
          <Row label="Net sales" value={data.netSales} strong />
          <GroupTable groups={data.expenses.filter((g) => g.group === "Direct costs")} sign={-1} />
          <Row label={`Gross profit${data.grossMarginPercent !== null ? ` (${data.grossMarginPercent}%)` : ""}`} value={data.grossProfit} strong />
          <CardHeader title="Other income & expenses" />
          <GroupTable groups={data.income.filter((g) => g.group !== "Sales")} />
          <GroupTable groups={data.expenses.filter((g) => g.group !== "Direct costs")} sign={-1} />
          <div className={`flex justify-between px-5 py-4 text-base font-bold ${data.netProfit < 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}>
            <span>{data.netProfit < 0 ? "Net loss" : "Net profit"}</span><span className="tabular">{money(data.netProfit)}</span>
          </div>
        </Card>
      )}
    </Shell>
  );
}

// ═════════════════════════════ BALANCE SHEET ═════════════════════════════

export function BalanceSheetPage() {
  const [asOf, setAsOf] = useState(todayIso());
  const { data, error, load } = useReport("/accounting/reports/balance-sheet", { asOf });
  return (
    <Shell title="Balance sheet" subtitle={`As on ${formatDate(asOf)}`} controls={<Input type="date" className="w-40" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As on" />}>
      <ErrorBanner message={error} onRetry={load} />
      {!data ? <Spinner /> : (
        <>
          {Math.abs(data.difference) < 0.01
            ? <p className="mb-4 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} /> Balanced: what the business owns = what it owes + owner's capital.</p>
            : <p className="mb-4 flex items-center gap-2 text-sm text-rose-700"><XCircle size={16} /> Out by {formatCurrency(data.difference)}. Run Settings → Sync and check the Suspense account.</p>}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="What we own (assets)" />
              <GroupTable groups={data.assets} />
              <Row label="Total assets" value={data.totalAssets} strong />
            </Card>
            <Card>
              <CardHeader title="What we owe (liabilities)" />
              <GroupTable groups={data.liabilities} />
              <Row label="Total liabilities" value={data.totalLiabilities} strong />
              <CardHeader title="Owner's capital" />
              <GroupTable groups={data.equity} />
              <Row label="Profit / loss to date" value={data.profitToDate} />
              <Row label="Total capital" value={data.totalEquity} strong />
              <Row label="Liabilities + capital" value={data.totalLiabilities + data.totalEquity} strong />
            </Card>
          </div>
        </>
      )}
    </Shell>
  );
}

// ═════════════════════════════ TRIAL BALANCE ═════════════════════════════

export function TrialBalancePage() {
  const [asOf, setAsOf] = useState(todayIso());
  const { data, error, load } = useReport("/accounting/reports/trial-balance", { asOf });
  return (
    <Shell title="Trial balance" subtitle={`As on ${formatDate(asOf)}`} controls={<Input type="date" className="w-40" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As on" />}
      onExport={data ? () => exportCsv(`trial-balance-${asOf}.csv`, [{ header: "Code", value: (r) => r.code }, { header: "Account", value: (r) => r.name }, { header: "Type", value: (r) => r.type }, { header: "Debit", value: (r) => r.debit }, { header: "Credit", value: (r) => r.credit }], data.rows) : null}>
      <ErrorBanner message={error} onRetry={load} />
      {!data ? <Spinner /> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-2 font-medium">Account</th><th className="px-5 py-2 font-medium">Type</th><th className="px-5 py-2 text-right font-medium">Debit</th><th className="px-5 py-2 text-right font-medium">Credit</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r._id}>
                    <td className="px-5 py-2"><Link to={`/accounting/accounts/${r._id}`} className="hover:underline"><span className="tabular mr-2 text-slate-400">{r.code}</span>{r.name}</Link></td>
                    <td className="px-5 py-2 text-slate-500">{ACCOUNT_TYPES[r.type]}</td>
                    <td className="tabular px-5 py-2 text-right">{r.debit ? formatCurrency(r.debit) : ""}</td>
                    <td className="tabular px-5 py-2 text-right">{r.credit ? formatCurrency(r.credit) : ""}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold"><td className="px-5 py-2" colSpan={2}>Total {data.balanced ? <Badge tone="green">Balanced</Badge> : <Badge tone="red">Not balanced</Badge>}</td><td className="tabular px-5 py-2 text-right">{formatCurrency(data.debit)}</td><td className="tabular px-5 py-2 text-right">{formatCurrency(data.credit)}</td></tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </Shell>
  );
}

// ═════════════════════════════ GST SUMMARY ═════════════════════════════

export function GstSummaryPage() {
  const [p, setP] = useState({ from: firstOfMonth(), to: todayIso() });
  const { data, error, load } = useReport("/accounting/reports/gst", p);
  return (
    <Shell title="GST summary" subtitle="Output tax on sales minus input credit on purchases & expenses (GSTR-3B style)"
      controls={(
        <>
          <Input type="date" className="w-40" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} aria-label="From" />
          <Input type="date" className="w-40" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} aria-label="To" />
        </>
      )}
      onExport={data ? () => exportCsv(`gst-${p.from}-${p.to}.csv`, [
        { header: "Month", value: (m) => m.month },
        { header: "Output CGST", value: (m) => m.output.cgst }, { header: "Output SGST", value: (m) => m.output.sgst }, { header: "Output IGST", value: (m) => m.output.igst },
        { header: "Input CGST", value: (m) => m.input.cgst }, { header: "Input SGST", value: (m) => m.input.sgst }, { header: "Input IGST", value: (m) => m.input.igst },
        { header: "Net payable", value: (m) => m.netPayable },
      ], data.months) : null}>
      <ErrorBanner message={error} onRetry={load} />
      {!data ? <Spinner /> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <Card className="p-5"><p className="text-sm text-slate-500">GST collected on sales</p><p className="tabular mt-1 text-2xl font-semibold">{formatCurrency(data.outputTotal)}</p></Card>
            <Card className="p-5"><p className="text-sm text-slate-500">Input credit (bills & expenses)</p><p className="tabular mt-1 text-2xl font-semibold">{formatCurrency(data.inputTotal)}</p></Card>
            <Card className="p-5"><p className="text-sm text-slate-500">{data.netPayable >= 0 ? "Net GST to pay" : "Credit carried forward"}</p><p className={`tabular mt-1 text-2xl font-semibold ${data.netPayable >= 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatCurrency(Math.abs(data.netPayable))}</p></Card>
          </div>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-2 text-left font-medium">Month</th><th className="px-4 py-2 font-medium">Out CGST</th><th className="px-4 py-2 font-medium">Out SGST</th><th className="px-4 py-2 font-medium">Out IGST</th><th className="px-4 py-2 font-medium">In CGST</th><th className="px-4 py-2 font-medium">In SGST</th><th className="px-4 py-2 font-medium">In IGST</th><th className="px-4 py-2 font-medium">Net</th></tr>
                </thead>
                <tbody className="tabular divide-y divide-slate-100 text-right">
                  {data.months.map((m) => (
                    <tr key={m.month}>
                      <td className="px-4 py-2 text-left">{monthLabel(m.month)} {m.month.slice(0, 4)}</td>
                      <td className="px-4 py-2">{formatCurrency(m.output.cgst)}</td><td className="px-4 py-2">{formatCurrency(m.output.sgst)}</td><td className="px-4 py-2">{formatCurrency(m.output.igst)}</td>
                      <td className="px-4 py-2">{formatCurrency(m.input.cgst)}</td><td className="px-4 py-2">{formatCurrency(m.input.sgst)}</td><td className="px-4 py-2">{formatCurrency(m.input.igst)}</td>
                      <td className="px-4 py-2 font-semibold">{money(m.netPayable)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Figures come from the books. Expense GST is claimed only when the vendor's GSTIN was entered. Check against GSTR-2B before filing.</p>
          </Card>
        </>
      )}
    </Shell>
  );
}

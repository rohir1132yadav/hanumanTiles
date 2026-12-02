import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, Download, ExternalLink, Play, Printer, Search, Star } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCompactINR, formatCurrency, formatDate, formatDateTime, formatNumber } from "../../utils/format.js";
import { useBranches } from "../../utils/hooks.js";
import { useCompany } from "../../utils/company.js";

const PIN_KEY = "erp.reports.pinned";
const readPins = () => {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) || "[]");
  } catch {
    return [];
  }
};
const writePins = (pins) => {
  try {
    localStorage.setItem(PIN_KEY, JSON.stringify(pins));
  } catch {
    /* private window: pins just are not remembered */
  }
};

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const GROUP_ORDER = ["Sales", "GST", "Purchases", "Stock", "Money", "Deliveries", "People", "Approvals", "Master lists"];

// ═════════════════════════════ HUB ═════════════════════════════

export function ReportsPage() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [pins, setPins] = useState(readPins);
  useEffect(() => {
    api.get("/reports").then((res) => setList(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  const togglePin = (key) => {
    const next = pins.includes(key) ? pins.filter((k) => k !== key) : [...pins, key];
    setPins(next);
    writePins(next);
  };
  const open = (r) => navigate(r.link || `/reports/${r.key}`);

  if (error) return <ErrorBanner message={error} />;
  if (!list) return <Spinner />;
  const filtered = list.filter((r) => `${r.title} ${r.description} ${r.group}`.toLowerCase().includes(q.toLowerCase()));
  const pinned = filtered.filter((r) => pins.includes(r.key));
  const groups = GROUP_ORDER.map((g) => ({ g, items: filtered.filter((r) => r.group === g) })).filter((x) => x.items.length);

  const Tile = ({ r }) => (
    <div className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-300 hover:shadow-sm">
      <button type="button" className="min-w-0 text-left" onClick={() => open(r)}>
        <p className="flex items-center gap-1 font-medium text-slate-900">{r.title}{r.link && <ExternalLink size={13} className="text-slate-400" />}</p>
        <p className="mt-0.5 text-xs text-slate-500">{r.description}</p>
      </button>
      <button type="button" onClick={() => togglePin(r.key)} aria-label={pins.includes(r.key) ? "Unpin" : "Pin"} className={pins.includes(r.key) ? "text-amber-500" : "text-slate-300 hover:text-amber-500"}>
        <Star size={16} fill={pins.includes(r.key) ? "currentColor" : "none"} />
      </button>
    </div>
  );

  return (
    <div>
      <PageHeader title="Reports" subtitle={`${list.length} reports you can open · every report has filters, totals, a chart and export`} />
      <div className="relative mb-6 max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input className="pl-9" placeholder="Find a report (e.g. GST, ageing, dead stock)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {pinned.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-amber-600">Pinned</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{pinned.map((r) => <Tile key={r.key} r={r} />)}</div>
        </section>
      )}
      {groups.length === 0 ? <EmptyState icon={BarChart3} title="No reports match" /> : groups.map(({ g, items }) => (
        <section key={g} className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{g}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((r) => <Tile key={r.key} r={r} />)}</div>
        </section>
      ))}
    </div>
  );
}

// ═════════════════════════════ VIEWER ═════════════════════════════

function formatCell(value, type) {
  if (value === null || value === undefined || value === "") return "";
  switch (type) {
    case "money": return formatCurrency(value);
    case "number": return formatNumber(value);
    case "qty": return Number(value).toLocaleString("en-IN", { maximumFractionDigits: 3 });
    case "percent": return `${Number(value).toFixed(1)}%`;
    case "date": return formatDate(value);
    case "datetime": return formatDateTime(value);
    default: return String(value);
  }
}
const numeric = (t) => ["money", "number", "qty", "percent"].includes(t);

function defaultsFor(filters) {
  const out = {};
  for (const f of filters || []) {
    if (f.default !== undefined) out[f.name] = f.default;
    else if (f.type === "date") out[f.name] = f.name === "to" ? istToday() : f.name === "from" ? `${istToday().slice(0, 8)}01` : "";
    else if (f.type === "month") out[f.name] = istToday().slice(0, 7);
    else out[f.name] = "";
  }
  return out;
}

function ReportChart({ chart, columns }) {
  if (!chart?.data?.length) return null;
  const label = (key) => columns.find((c) => c.key === key)?.label || key;
  const money = chart.series.some((s) => columns.find((c) => c.key === s)?.type === "money") || chart.series.includes("value") || chart.series.includes("amount");
  const colors = ["#2563eb", "#16a34a", "#d97706"];
  const Chart = chart.type === "line" ? LineChart : BarChart;
  return (
    <Card className="mb-6 p-4 print:hidden">
      <ResponsiveContainer width="100%" height={260}>
        <Chart data={chart.data} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey={chart.x} tick={{ fontSize: 11 }} interval={0} angle={chart.data.length > 6 ? -25 : 0} textAnchor={chart.data.length > 6 ? "end" : "middle"} height={chart.data.length > 6 ? 60 : 30} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={money ? formatCompactINR : formatNumber} width={70} />
          <Tooltip formatter={(v) => (money ? formatCurrency(v) : formatNumber(v))} />
          {chart.series.length > 1 && <Legend />}
          {chart.series.map((s, i) => (chart.type === "line"
            ? <Line key={s} type="monotone" dataKey={s} name={label(s)} stroke={colors[i]} strokeWidth={2} dot={false} />
            : <Bar key={s} dataKey={s} name={label(s)} fill={colors[i]} radius={[4, 4, 0, 0]} />))}
        </Chart>
      </ResponsiveContainer>
    </Card>
  );
}

export function ReportViewerPage() {
  const { key } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [values, setValues] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState(null);
  const [lookups, setLookups] = useState({ warehouses: [], categories: [] });
  const branches = useBranches();
  const company = useCompany();

  // Report definition (+ filters from the URL so a report link can be shared)
  useEffect(() => {
    setData(null);
    setError("");
    api.get("/reports").then((res) => {
      const r = res.data.data.find((x) => x.key === key);
      if (!r) return setError("This report does not exist or you do not have access to it");
      if (r.link) return navigate(r.link, { replace: true });
      setMeta(r);
      const fromUrl = Object.fromEntries([...params.entries()]);
      setValues({ ...defaultsFor(r.filters), ...fromUrl });
      if (r.filters.some((f) => f.type === "warehouse")) api.get("/warehouses").then((w) => setLookups((l) => ({ ...l, warehouses: w.data.data }))).catch(() => {});
      if (r.filters.some((f) => f.type === "category")) api.get("/categories").then((c) => setLookups((l) => ({ ...l, categories: c.data.data }))).catch(() => {});
      return null;
    }).catch((err) => setError(getErrorMessage(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const run = useCallback(async (v) => {
    if (meta?.filters.some((f) => f.required && !v[f.name])) return;
    setLoading(true);
    setError("");
    try {
      const clean = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "" && x !== undefined));
      setParams(clean, { replace: true });
      setData((await api.get(`/reports/${key}`, { params: clean })).data.data);
      setSort(null);
    } catch (err) {
      setError(getErrorMessage(err, "Could not run the report"));
    } finally {
      setLoading(false);
    }
  }, [key, meta, setParams]);

  // Run once when the definition is loaded
  useEffect(() => {
    if (meta && values && !data) run(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  // Pick the first branch for reports where it is required
  useEffect(() => {
    if (!meta || !values || !branches.length) return;
    const req = meta.filters.find((f) => f.type === "branch" && f.required);
    if (req && !values[req.name]) {
      const next = { ...values, [req.name]: branches[0]._id };
      setValues(next);
      run(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta, branches]);

  const rows = useMemo(() => {
    if (!data) return [];
    if (!sort) return data.rows;
    const t = data.columns.find((c) => c.key === sort.key)?.type;
    return [...data.rows].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      const cmp = numeric(t) ? (Number(x) || 0) - (Number(y) || 0) : t === "date" ? new Date(x || 0) - new Date(y || 0) : String(x ?? "").localeCompare(String(y ?? ""));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [data, sort]);

  const download = async () => {
    try {
      const clean = Object.fromEntries(Object.entries(values).filter(([, x]) => x !== ""));
      const res = await api.get(`/reports/${key}/csv`, { params: clean, responseType: "blob" });
      const name = /filename="([^"]+)"/.exec(res.headers["content-disposition"] || "")?.[1] || `${key}.csv`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err?.response?.status === 403 ? "You do not have permission to export reports" : getErrorMessage(err, "Export failed"));
    }
  };

  if (error && !meta) return <ErrorBanner message={error} />;
  if (!meta || !values) return <Spinner />;
  const set = (name, v) => setValues({ ...values, [name]: v });

  return (
    <div>
      <Link to="/reports" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden"><ArrowLeft size={16} /> Reports</Link>
      <PageHeader title={meta.title} subtitle={meta.description}
        actions={(
          <div className="flex gap-2 print:hidden">
            {can("reports.export") && <Button variant="secondary" icon={Download} disabled={!data} onClick={download}>Export CSV</Button>}
            <Button variant="ghost" icon={Printer} disabled={!data} onClick={() => window.print()}>Print</Button>
          </div>
        )} />

      <Card className="mb-6 p-4 print:hidden">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(values); }}>
          {meta.filters.map((f) => (
            <div key={f.name} className="min-w-[150px]">
              <Field label={f.label}>
                {f.type === "date" && <Input type="date" value={values[f.name] || ""} onChange={(e) => set(f.name, e.target.value)} />}
                {f.type === "month" && <Input type="month" value={values[f.name] || ""} onChange={(e) => set(f.name, e.target.value)} />}
                {f.type === "select" && <Select value={values[f.name] ?? ""} onChange={(e) => set(f.name, e.target.value)}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}
                {f.type === "branch" && (
                  <Select value={values[f.name] || ""} onChange={(e) => set(f.name, e.target.value)}>
                    {!f.required && <option value="">All my branches</option>}
                    {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                  </Select>
                )}
                {f.type === "warehouse" && <Select value={values[f.name] || ""} onChange={(e) => set(f.name, e.target.value)}><option value="">All godowns</option>{lookups.warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</Select>}
                {f.type === "category" && <Select value={values[f.name] || ""} onChange={(e) => set(f.name, e.target.value)}><option value="">All categories</option>{lookups.categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select>}
              </Field>
            </div>
          ))}
          <Button type="submit" icon={Play} loading={loading}>Run</Button>
        </form>
      </Card>

      <ErrorBanner message={error} onRetry={() => run(values)} />
      {loading && !data && <Spinner />}
      {data && (
        <>
          <div className="mb-4 hidden text-sm print:block">
            <p className="text-lg font-bold">{company.name} · {meta.title}</p>
            <p>{meta.filters.map((f) => values[f.name] && `${f.label}: ${f.type === "branch" ? branches.find((b) => b._id === values[f.name])?.name : values[f.name]}`).filter(Boolean).join(" · ")} · printed {formatDateTime(new Date())}</p>
          </div>
          <ReportChart chart={data.chart} columns={data.columns} />
          {data.note && <p className="mb-3 text-sm text-slate-500">{data.note}</p>}
          <Card>
            <CardHeader title={`${formatNumber(data.count)} row(s)`} subtitle={data.truncated ? "Showing the first 5,000 rows; narrow the filters or export." : `Generated ${formatDateTime(data.generatedAt)}`} />
            {data.rows.length === 0 ? <EmptyState icon={BarChart3} title="Nothing for these filters" /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      {data.columns.map((c) => (
                        <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-medium ${numeric(c.type) ? "text-right" : "text-left"}`}>
                          <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-slate-800" onClick={() => setSort(sort?.key === c.key ? { key: c.key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: numeric(c.type) ? "desc" : "asc" })}>
                            {c.label}{sort?.key === c.key && (sort.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row, i) => (
                      <tr key={i} onClick={row._link ? () => navigate(row._link) : undefined} className={row._link ? "cursor-pointer hover:bg-slate-50" : ""}>
                        {data.columns.map((c, j) => (
                          <td key={c.key} className={`whitespace-nowrap px-3 py-2 ${numeric(c.type) ? "tabular text-right" : ""} ${j === 0 ? "font-medium text-slate-900" : "text-slate-700"}`}>
                            {c.type === "percent" && row[c.key] !== null && row[c.key] !== undefined
                              ? <Badge tone={row[c.key] >= 20 ? "green" : row[c.key] >= 0 ? "amber" : "red"}>{formatCell(row[c.key], c.type)}</Badge>
                              : formatCell(row[c.key], c.type)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {Object.keys(data.totals || {}).length > 0 && (
                    <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
                      <tr>{data.columns.map((c, j) => <td key={c.key} className={`whitespace-nowrap px-3 py-2 ${numeric(c.type) ? "tabular text-right" : ""}`}>{j === 0 ? "Total" : formatCell(data.totals[c.key], c.type)}</td>)}</tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

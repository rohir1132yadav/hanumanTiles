import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, ScrollText, Search } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatDateTime } from "../../utils/format.js";
import { useDebounced } from "../../utils/hooks.js";
import DiffTable from "../../components/DiffTable.jsx";
import { exportCsv } from "../../utils/exportCsv.js";

export default function AuditLogsPage() {
  const [filters, setFilters] = useState({ search: "", module: "", status: "", from: "", to: "", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null, modules: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/audit-logs", {
        params: { search, module: filters.module, status: filters.status, from: filters.from, to: filters.to, page: filters.page },
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load audit logs"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.module, filters.status, filters.from, filters.to, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const onExport = () =>
    exportCsv(
      "audit-logs.csv",
      [
        { header: "Date", value: (l) => formatDateTime(l.createdAt) },
        { header: "User", value: (l) => l.actorName || l.actorEmail },
        { header: "Action", value: (l) => l.action },
        { header: "Module", value: (l) => l.module },
        { header: "Description", value: (l) => l.description },
        { header: "Status", value: (l) => l.status },
        { header: "Record", value: (l) => l.entityId },
        { header: "IP", value: (l) => l.ip },
      ],
      result.items
    );

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        subtitle="A permanent record of every important action. Entries can never be edited or deleted."
        actions={<Button variant="secondary" icon={Download} onClick={onExport} disabled={!result.items.length}>Export CSV</Button>}
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search user, action, record..." value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.module} onChange={(e) => setFilter("module", e.target.value)} aria-label="Module">
            <option value="">All modules</option>
            {result.modules?.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">Any result</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
            <option value="pending">Pending</option>
          </Select>
          <Input type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} aria-label="From date" />
          <Input type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} aria-label="To date" />
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={ScrollText} title="No log entries found" message="Try changing the filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3 font-medium">When</th>
                  <th className="px-3 py-3 font-medium">User</th>
                  <th className="px-3 py-3 font-medium">Action</th>
                  <th className="px-3 py-3 font-medium">Details</th>
                  <th className="px-3 py-3 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((log) => {
                  const open = expanded === log._id;
                  return (
                    <Fragment key={log._id}>
                      <tr className="cursor-pointer hover:bg-slate-50/60" onClick={() => setExpanded(open ? null : log._id)}>
                        <td className="px-3 py-3 text-slate-400">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDateTime(log.createdAt)}</td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-slate-900">{log.actorName || "Unknown"}</p>
                          <p className="text-xs text-slate-500">{log.actorEmail}</p>
                        </td>
                        <td className="px-3 py-3"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{log.action}</code></td>
                        <td className="px-3 py-3 text-slate-700">{log.description}</td>
                        <td className="px-3 py-3">
                          {log.status === "success" ? <Badge tone="green">Success</Badge> : log.status === "failed" ? <Badge tone="red">Failed</Badge> : <Badge tone="amber">Pending</Badge>}
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-slate-50/60">
                          <td />
                          <td colSpan={5} className="space-y-3 px-3 py-4">
                            <DiffTable before={log.before} after={log.after} />
                            <p className="text-xs text-slate-500">
                              Record: {log.entityType || "-"} {log.entityId || ""} · IP: {log.ip || "-"} · Device: {log.userAgent || "-"}
                            </p>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>
    </div>
  );
}

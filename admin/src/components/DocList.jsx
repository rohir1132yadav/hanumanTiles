import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import api, { getErrorMessage } from "../api/client.js";
import { Card, PageHeader } from "./ui/Card.jsx";
import Pagination from "./ui/Pagination.jsx";
import { Input, Select } from "./ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "./ui/Feedback.jsx";
import { useDebounced } from "../utils/hooks.js";

/**
 * A standard document list: search by number, status filter, date range,
 * pagination and clickable rows.
 *
 * columns: [{ header, render: (row) => node, align: "right" }]
 * statuses: [[value, label], ...]
 */
export default function DocList({
  title, subtitle, actions, endpoint, columns, statuses = [], rowLink, emptyTitle = "Nothing here yet",
  emptyMessage, icon, searchPlaceholder = "Document number", extraParams = {}, showDates = true,
}) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: "", status: "", from: "", to: "", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const extra = JSON.stringify(extraParams);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(endpoint, {
        params: { search, status: filters.status || undefined, from: filters.from || undefined, to: filters.to || undefined, page: filters.page, ...JSON.parse(extra) },
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the list"));
    } finally {
      setLoading(false);
    }
  }, [endpoint, search, filters.status, filters.from, filters.to, filters.page, extra]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  return (
    <div>
      {title && <PageHeader title={title} subtitle={subtitle} actions={actions} />}
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder={searchPlaceholder} value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          {statuses.length > 0 ? (
            <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
              <option value="">Any status</option>
              {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          ) : <span />}
          {showDates && (
            <>
              <Input type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} aria-label="From date" />
              <Input type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} aria-label="To date" />
            </>
          )}
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={icon} title={emptyTitle} message={emptyMessage} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {columns.map((c) => (
                    <th key={c.header} className={`px-5 py-3 font-medium ${c.align === "right" ? "text-right" : ""}`}>{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((row) => (
                  <tr key={row._id} onClick={rowLink ? () => navigate(rowLink(row)) : undefined} className={rowLink ? "cursor-pointer hover:bg-slate-50/60" : ""}>
                    {columns.map((c) => (
                      <td key={c.header} className={`px-5 py-3 ${c.align === "right" ? "tabular text-right" : ""}`}>{c.render(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>
    </div>
  );
}

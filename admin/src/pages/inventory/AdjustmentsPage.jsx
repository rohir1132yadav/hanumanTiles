import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SlidersHorizontal, Plus, Search } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { formatCurrency, timeAgo } from "../../utils/format.js";
import { ADJUSTMENT_TYPES } from "../../utils/lots.js";
import { useDebounced } from "../../utils/hooks.js";

export default function AdjustmentsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: "", type: "", status: "", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/inventory/adjustments", { params: { search, type: filters.type || undefined, status: filters.status || undefined, page: filters.page } });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load adjustments"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.type, filters.status, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  return (
    <div>
      <PageHeader
        title="Stock adjustments"
        subtitle="Opening stock, corrections, breakage and write-offs. Every adjustment follows the approval rules."
        actions={can("inventory.adjust") && <Button icon={Plus} onClick={() => navigate("/inventory/adjustments/new")}>New adjustment</Button>}
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Adjustment number" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.type} onChange={(e) => setFilter("type", e.target.value)} aria-label="Type">
            <option value="">All types</option>
            {Object.entries(ADJUSTMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            <option value="pending_approval">Waiting approval</option>
            <option value="changes_requested">Changes requested</option>
            <option value="applied">Applied</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}
        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={SlidersHorizontal} title="No adjustments" message="Start with opening stock for each warehouse." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Adjustment</th>
                  <th className="px-5 py-3 font-medium">Warehouse</th>
                  <th className="px-5 py-3 text-right font-medium">Lines</th>
                  <th className="px-5 py-3 text-right font-medium">Value</th>
                  <th className="px-5 py-3 font-medium">By</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((a) => (
                  <tr key={a._id} className="cursor-pointer hover:bg-slate-50/60" onClick={() => navigate(`/inventory/adjustments/${a._id}`)}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{a.number}</p>
                      <p className="text-xs text-slate-500">{ADJUSTMENT_TYPES[a.type]?.label} · {a.reason}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{a.warehouse?.name}</td>
                    <td className="tabular px-5 py-3 text-right">{a.lineCount}</td>
                    <td className="tabular px-5 py-3 text-right font-medium">{formatCurrency(a.totalValue)}</td>
                    <td className="px-5 py-3 text-slate-600">{a.createdByName}<p className="text-xs text-slate-400">{timeAgo(a.createdAt)}</p></td>
                    <td className="px-5 py-3"><DocStatusBadge status={a.status} /></td>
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

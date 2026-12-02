import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Search, Truck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { formatCurrency, timeAgo } from "../../utils/format.js";
import { useDebounced } from "../../utils/hooks.js";

export default function TransfersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: "", status: "", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/inventory/transfers", { params: { search, status: filters.status || undefined, page: filters.page } });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load transfers"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.status, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  return (
    <div>
      <PageHeader
        title="Stock transfers"
        subtitle="Move stock between warehouses and branches: reserve → approve → dispatch → receive"
        actions={can("inventory.transfer") && <Button icon={Plus} onClick={() => navigate("/inventory/transfers/new")}>New transfer</Button>}
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Transfer number" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            <option value="pending_approval">Waiting approval</option>
            <option value="approved">Ready to dispatch</option>
            <option value="in_transit">In transit</option>
            <option value="received">Received</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}
        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={Truck} title="No transfers" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Transfer</th>
                  <th className="px-5 py-3 font-medium">Route</th>
                  <th className="px-5 py-3 text-right font-medium">Lines</th>
                  <th className="px-5 py-3 text-right font-medium">Value</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((t) => (
                  <tr key={t._id} className="cursor-pointer hover:bg-slate-50/60" onClick={() => navigate(`/inventory/transfers/${t._id}`)}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{t.number}</p>
                      <p className="text-xs text-slate-500">{t.createdByName} · {timeAgo(t.createdAt)}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-700">
                      <span className="inline-flex items-center gap-1.5">{t.fromWarehouse?.code} <ArrowRight size={14} className="text-slate-400" /> {t.toWarehouse?.code}</span>
                    </td>
                    <td className="tabular px-5 py-3 text-right">{t.lineCount}</td>
                    <td className="tabular px-5 py-3 text-right">{formatCurrency(t.totalValue)}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex gap-1"><DocStatusBadge status={t.status} />{t.hasDiscrepancy && <Badge tone="red">Short / damaged</Badge>}</span>
                    </td>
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

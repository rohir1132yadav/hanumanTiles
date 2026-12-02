import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, History, Search } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency, formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel, MOVEMENT_LABELS } from "../../utils/lots.js";
import { useDebounced } from "../../utils/hooks.js";
import { exportCsv } from "../../utils/exportCsv.js";

function referenceLink(m) {
  if (m.referenceType === "StockAdjustment") return `/inventory/adjustments/${m.referenceId}`;
  if (m.referenceType === "StockTransfer") return `/inventory/transfers/${m.referenceId}`;
  return null;
}

export default function MovementsPage() {
  const [filters, setFilters] = useState({ search: "", warehouse: "", type: "", from: "", to: "", page: 1 });
  const search = useDebounced(filters.search);
  const [warehouses, setWarehouses] = useState([]);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/warehouses").then((res) => setWarehouses(res.data.data)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/inventory/movements", {
        params: { search, warehouse: filters.warehouse || undefined, type: filters.type || undefined, from: filters.from || undefined, to: filters.to || undefined, page: filters.page },
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load movements"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.warehouse, filters.type, filters.from, filters.to, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const onExport = () =>
    exportCsv("stock-movements.csv", [
      { header: "Date", value: (m) => formatDateTime(m.createdAt) },
      { header: "Product", value: (m) => m.product?.name },
      { header: "SKU", value: (m) => m.product?.sku },
      { header: "Warehouse", value: (m) => m.warehouse?.code },
      { header: "Lot", value: (m) => lotLabel(m.lotInfo) },
      { header: "Type", value: (m) => MOVEMENT_LABELS[m.type] || m.type },
      { header: "Quantity", value: (m) => m.quantity },
      { header: "Balance after", value: (m) => m.balanceAfter },
      { header: "Unit", value: (m) => m.unit },
      { header: "Value", value: (m) => m.value },
      { header: "Reference", value: (m) => m.referenceNumber },
      { header: "By", value: (m) => m.byName },
      { header: "Approved by", value: (m) => m.approvedByName },
      { header: "Reason", value: (m) => m.reason },
    ], result.items);

  return (
    <div>
      <PageHeader
        title="Stock movements"
        subtitle="The permanent stock ledger: every change, with who did it and why. Entries can never be edited."
        actions={<Button variant="secondary" icon={Download} onClick={onExport} disabled={!result.items.length}>Export CSV</Button>}
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Document no. e.g. ADJ-2026-00001" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.warehouse} onChange={(e) => setFilter("warehouse", e.target.value)} aria-label="Warehouse">
            <option value="">All warehouses</option>
            {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
          </Select>
          <Select value={filters.type} onChange={(e) => setFilter("type", e.target.value)} aria-label="Type">
            <option value="">All types</option>
            {Object.entries(MOVEMENT_LABELS).slice(0, 10).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Input type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} aria-label="From" />
          <Input type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} aria-label="To" />
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={History} title="No stock movements" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Product / lot</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 text-right font-medium">Change</th>
                  <th className="px-4 py-3 text-right font-medium">Balance</th>
                  <th className="px-4 py-3 text-right font-medium">Value</th>
                  <th className="px-4 py-3 font-medium">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((m) => {
                  const link = referenceLink(m);
                  return (
                    <tr key={m._id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{formatDateTime(m.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{m.product?.name}</p>
                        <p className="text-xs text-slate-500">{m.warehouse?.code} · {lotLabel(m.lotInfo)}</p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{MOVEMENT_LABELS[m.type] || m.type}</td>
                      <td className={`tabular px-4 py-2.5 text-right font-semibold ${m.quantity < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                        {m.quantity > 0 ? "+" : ""}{formatQty(m.quantity, m.unit)}
                      </td>
                      <td className="tabular px-4 py-2.5 text-right">{formatQty(m.balanceAfter, m.unit)}</td>
                      <td className="tabular px-4 py-2.5 text-right text-slate-600">{formatCurrency(m.value)}</td>
                      <td className="px-4 py-2.5">
                        {link ? <Link to={link} className="text-blue-600 hover:underline">{m.referenceNumber}</Link> : <span className="text-slate-600">{m.referenceNumber || "-"}</span>}
                        <p className="text-xs text-slate-500">{m.byName}{m.approvedByName && m.approvedByName !== m.byName ? ` · approved by ${m.approvedByName}` : ""}</p>
                      </td>
                    </tr>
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

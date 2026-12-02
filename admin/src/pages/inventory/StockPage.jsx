import { Fragment, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Boxes, ChevronDown, ChevronRight, Download, PackageX, Search, Truck, Clock, Upload, IndianRupee } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { useDebounced } from "../../utils/hooks.js";
import { exportCsv } from "../../utils/exportCsv.js";

const STATUS = { out: ["red", "Out of stock"], low: ["amber", "Low"], over: ["violet", "Over max"], ok: ["green", "OK"] };

function LotsRow({ productId, warehouse, colSpan }) {
  const [lots, setLots] = useState(null);
  useEffect(() => {
    api
      .get("/inventory/lots", { params: { product: productId, warehouse: warehouse || undefined, limit: 100 } })
      .then((res) => setLots(res.data.data.items))
      .catch(() => setLots([]));
  }, [productId, warehouse]);

  return (
    <tr className="bg-slate-50/70">
      <td colSpan={colSpan} className="px-5 py-3">
        {!lots ? (
          <p className="text-sm text-slate-500">Loading lots...</p>
        ) : lots.length === 0 ? (
          <p className="text-sm text-slate-500">No stock lots.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-medium">Warehouse</th>
                <th className="py-1 pr-3 font-medium">Batch / shade / location</th>
                <th className="py-1 pr-3 text-right font-medium">On hand</th>
                <th className="py-1 pr-3 text-right font-medium">Reserved</th>
                <th className="py-1 pr-3 text-right font-medium">Available</th>
                <th className="py-1 pr-3 text-right font-medium">Avg cost</th>
                <th className="py-1 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {lots.map((lot) => (
                <tr key={lot._id}>
                  <td className="py-1.5 pr-3">{lot.warehouse?.code}</td>
                  <td className="py-1.5 pr-3">
                    {lotLabel(lot)} {lot.condition === "damaged" && <Badge tone="red">Damaged</Badge>}
                  </td>
                  <td className="tabular py-1.5 pr-3 text-right">
                    {formatQty(lot.quantity, lot.unit)}
                    {lot.unit === "box" && lot.product?.tileSpecs?.sqftPerBox ? <span className="text-slate-400"> ({Math.round(lot.quantity * lot.product.tileSpecs.sqftPerBox)} sq ft)</span> : null}
                  </td>
                  <td className="tabular py-1.5 pr-3 text-right">{lot.reserved ? formatQty(lot.reserved, lot.unit) : "-"}</td>
                  <td className="tabular py-1.5 pr-3 text-right font-medium">{formatQty(lot.available, lot.unit)}</td>
                  <td className="tabular py-1.5 pr-3 text-right">{formatCurrency(lot.unitCost)}</td>
                  <td className="tabular py-1.5 text-right">{formatCurrency(lot.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </td>
    </tr>
  );
}

export default function StockPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [filters, setFilters] = useState({ search: "", warehouse: "", stockStatus: "", inStock: false, page: 1 });
  const search = useDebounced(filters.search);
  const [warehouses, setWarehouses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [result, setResult] = useState({ items: [], pagination: null, totals: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(null);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [legacyWarehouse, setLegacyWarehouse] = useState("");
  const [legacyBusy, setLegacyBusy] = useState(false);
  const [legacyResult, setLegacyResult] = useState(null);

  useEffect(() => {
    api.get("/warehouses", { params: { status: "active" } }).then((res) => setWarehouses(res.data.data)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { search, warehouse: filters.warehouse || undefined, stockStatus: filters.stockStatus || undefined, inStock: filters.inStock ? "1" : undefined, page: filters.page };
      const [stock, sum] = await Promise.all([
        api.get("/inventory/stock", { params }),
        api.get("/inventory/summary", { params: { warehouse: filters.warehouse || undefined } }),
      ]);
      setResult(stock.data.data);
      setSummary(sum.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load stock"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.warehouse, filters.stockStatus, filters.inStock, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const moveLegacy = async () => {
    setLegacyBusy(true);
    try {
      const res = await api.post("/inventory/import-legacy-stock", { warehouse: legacyWarehouse });
      setLegacyResult(res.data.data);
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLegacyBusy(false);
    }
  };

  const onExport = () =>
    exportCsv("stock.csv", [
      { header: "SKU", value: (p) => p.sku },
      { header: "Product", value: (p) => p.name },
      { header: "Category", value: (p) => p.category?.name },
      { header: "Unit", value: (p) => p.unit },
      { header: "On hand", value: (p) => p.onHand },
      { header: "Reserved", value: (p) => p.reserved },
      { header: "Available", value: (p) => p.available },
      { header: "Damaged", value: (p) => p.damaged },
      { header: "Value", value: (p) => p.value },
      { header: "Min level", value: (p) => p.minLevel },
      { header: "Status", value: (p) => STATUS[p.stockStatus]?.[1] },
    ], result.items);

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Stock by product. Click a product to see each batch, shade and location."
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={onExport} disabled={!result.items.length}>Export CSV</Button>
            {user.isSuperAdmin && <Button variant="secondary" icon={Upload} onClick={() => { setLegacyResult(null); setLegacyOpen(true); }}>Move website stock</Button>}
            {can("inventory.adjust") && <Link to="/inventory/adjustments/new" className="inline-flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">New adjustment</Link>}
          </>
        }
      />

      {summary && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <StatCard label="Stock value" value={formatCurrency(summary.totalValue)} icon={IndianRupee} tone="blue" />
          <StatCard label="Damaged value" value={formatCurrency(summary.damagedValue)} icon={AlertTriangle} tone="rose" />
          <StatCard label="Out of stock" value={result.totals?.out ?? "-"} icon={PackageX} tone="rose" />
          <StatCard label="Low stock" value={result.totals?.low ?? "-"} icon={AlertTriangle} tone="amber" />
          <Link to="/inventory/transfers"><StatCard label="In transit" value={summary.open.inTransit} sub={`${summary.open.toDispatch} ready to dispatch`} icon={Truck} tone="violet" /></Link>
          <Link to="/inventory/adjustments"><StatCard label="Adjustments waiting" value={summary.open.pendingAdjustments} icon={Clock} tone="slate" /></Link>
        </div>
      )}

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Product name, SKU or barcode" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.warehouse} onChange={(e) => setFilter("warehouse", e.target.value)} aria-label="Warehouse">
            <option value="">All my warehouses</option>
            {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
          </Select>
          <Select value={filters.stockStatus} onChange={(e) => setFilter("stockStatus", e.target.value)} aria-label="Stock status">
            <option value="">Any stock status</option>
            <option value="out">Out of stock</option>
            <option value="low">Low stock</option>
            <option value="over">Over maximum</option>
            <option value="ok">OK</option>
          </Select>
        </div>
        <div className="border-b border-slate-100 px-4 py-2 text-sm">
          <label className="flex items-center gap-2 text-slate-600">
            <input type="checkbox" checked={filters.inStock} onChange={(e) => setFilter("inStock", e.target.checked)} className="h-4 w-4 accent-blue-600" />
            Only products with stock
          </label>
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={Boxes} title="No products match" message="Products appear here once they are approved. Add opening stock with a new adjustment." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3 font-medium">Product</th>
                  <th className="px-3 py-3 text-right font-medium">On hand</th>
                  <th className="px-3 py-3 text-right font-medium">Reserved</th>
                  <th className="px-3 py-3 text-right font-medium">Available</th>
                  <th className="px-3 py-3 text-right font-medium">Damaged</th>
                  <th className="px-3 py-3 text-right font-medium">Value</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((p) => {
                  const open = expanded === p._id;
                  const [tone, label] = STATUS[p.stockStatus];
                  return (
                    <Fragment key={p._id}>
                      <tr className="cursor-pointer hover:bg-slate-50/60" onClick={() => setExpanded(open ? null : p._id)}>
                        <td className="px-3 py-3 text-slate-400">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.sku}{p.tileSpecs?.size ? ` · ${p.tileSpecs.size}` : ""} · {p.lotCount} lot(s){p.minLevel ? ` · min ${p.minLevel}` : ""}</p>
                        </td>
                        <td className="tabular px-3 py-3 text-right">{formatQty(p.onHand, p.unit)}</td>
                        <td className="tabular px-3 py-3 text-right text-slate-500">{p.reserved ? formatQty(p.reserved, p.unit) : "-"}</td>
                        <td className="tabular px-3 py-3 text-right font-semibold">{formatQty(p.available, p.unit)}</td>
                        <td className="tabular px-3 py-3 text-right text-rose-600">{p.damaged ? formatQty(p.damaged, p.unit) : "-"}</td>
                        <td className="tabular px-3 py-3 text-right">{formatCurrency(p.value)}</td>
                        <td className="px-3 py-3"><Badge tone={tone}>{label}</Badge></td>
                      </tr>
                      {open && <LotsRow productId={p._id} warehouse={filters.warehouse} colSpan={8} />}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>

      <Modal
        open={legacyOpen}
        onClose={() => setLegacyOpen(false)}
        title="Move website stock into the ERP"
        footer={legacyResult ? <Button onClick={() => setLegacyOpen(false)}>Close</Button> : (
          <>
            <Button variant="secondary" onClick={() => setLegacyOpen(false)}>Cancel</Button>
            <Button loading={legacyBusy} disabled={!legacyWarehouse} onClick={moveLegacy}>Move stock</Button>
          </>
        )}
      >
        {legacyResult ? (
          <div className="space-y-2 text-sm">
            <p>Moved stock for <strong>{legacyResult.moved}</strong> product(s). {legacyResult.zero} had no stock.</p>
            {legacyResult.notImported > 0 && <p className="text-amber-700">{legacyResult.notImported} website tile(s) are not in the catalog yet. Run Products → Import website tiles first, then move stock again.</p>}
            {legacyResult.errors.length > 0 && <ul className="list-disc pl-5 text-rose-700">{legacyResult.errors.map((e, i) => <li key={i}>{e.name}: {e.message}</li>)}</ul>}
          </div>
        ) : (
          <div className="space-y-3 text-sm text-slate-600">
            <p>For every tile already imported into the catalog, its website stock (pieces) becomes opening stock in the warehouse you choose. The old tile record is then switched off, so the website shows the ERP product with ERP stock from now on.</p>
            <p>Safe to run more than once: tiles already moved are skipped.</p>
            <Field label="Put the stock in">
              <Select value={legacyWarehouse} onChange={(e) => setLegacyWarehouse(e.target.value)}>
                <option value="">Choose a warehouse</option>
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

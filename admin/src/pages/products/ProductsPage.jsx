import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, ImageOff, Package, Plus, Search, Upload } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { ProductStatusBadge, PRODUCT_STATUS_LABELS } from "../../components/StatusBadge.jsx";
import { formatCurrency, timeAgo } from "../../utils/format.js";
import { useDebounced } from "../../utils/hooks.js";
import { exportCsv } from "../../utils/exportCsv.js";

const UNIT_SHORT = { piece: "pc", box: "box", sqft: "sq ft", sqm: "sq m", slab: "slab", kg: "kg", tonne: "t", set: "set", carton: "ctn" };

export default function ProductsPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: "", category: "", brand: "", status: "", productType: "", deleted: false, sort: "updatedAt:desc", page: 1 });
  const search = useDebounced(filters.search);
  const [options, setOptions] = useState(null);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importKind, setImportKind] = useState("website");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  useEffect(() => {
    api.get("/products/options").then((res) => setOptions(res.data.data)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [sort, order] = filters.sort.split(":");
    try {
      const res = await api.get("/products", {
        params: {
          search, category: filters.category, brand: filters.brand, status: filters.status,
          productType: filters.productType, deleted: filters.deleted ? "1" : undefined, sort, order, page: filters.page,
        },
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load products"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.category, filters.brand, filters.status, filters.productType, filters.deleted, filters.sort, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const runImport = async () => {
    setImporting(true);
    try {
      const res = await api.post(importKind === "website" ? "/products/import-website" : "/products/import-legacy");
      setImportResult(res.data.data);
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const onExport = () =>
    exportCsv(
      "products.csv",
      [
        { header: "SKU", value: (p) => p.sku },
        { header: "Name", value: (p) => p.name },
        { header: "Category", value: (p) => p.category?.name },
        { header: "Brand", value: (p) => p.brand?.name },
        { header: "Size", value: (p) => p.size },
        { header: "Retail price", value: (p) => p.retailPrice },
        { header: "Price unit", value: (p) => p.priceUnit },
        { header: "MRP", value: (p) => p.mrp },
        { header: "Margin %", value: (p) => p.margin },
        { header: "Status", value: (p) => PRODUCT_STATUS_LABELS[p.status] || p.status },
        { header: "Barcode", value: (p) => p.barcode },
      ],
      result.items
    );

  const mains = options?.categories.filter((c) => !c.parent) || [];

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Your full catalog. New products and changes go through approval before they go live."
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={onExport} disabled={!result.items.length}>Export CSV</Button>
            {user.isSuperAdmin && <Button variant="secondary" icon={Upload} onClick={() => { setImportKind("website"); setImportResult(null); setImportOpen(true); }}>Import website products</Button>}
            {user.isSuperAdmin && <Button variant="ghost" icon={Upload} onClick={() => { setImportKind("legacy"); setImportResult(null); setImportOpen(true); }}>Import old admin tiles</Button>}
            {can("products.create") && <Button icon={Plus} onClick={() => navigate("/products/new")}>Add product</Button>}
          </>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Name, SKU, barcode, collection" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.category} onChange={(e) => setFilter("category", e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {mains.map((main) => (
              <optgroup key={main._id} label={main.name}>
                <option value={main._id}>All {main.name}</option>
                {options.categories.filter((c) => String(c.parent) === String(main._id)).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </optgroup>
            ))}
          </Select>
          <Select value={filters.brand} onChange={(e) => setFilter("brand", e.target.value)} aria-label="Brand">
            <option value="">All brands</option>
            {options?.brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">Any status</option>
            <option value="awaiting_approval">Awaiting approval</option>
            {Object.entries(PRODUCT_STATUS_LABELS).filter(([k]) => k !== "archived").map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
          <Select value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)} aria-label="Sort">
            <option value="updatedAt:desc">Recently updated</option>
            <option value="name:asc">Name A-Z</option>
            <option value="sku:asc">SKU</option>
            <option value="pricing.retailPrice:asc">Price low-high</option>
            <option value="pricing.retailPrice:desc">Price high-low</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-4 py-2 text-sm">
          <Select className="h-8 w-auto" value={filters.productType} onChange={(e) => setFilter("productType", e.target.value)} aria-label="Product type">
            <option value="">All product types</option>
            {options?.productTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
          {can("products.delete") && (
            <label className="flex items-center gap-2 text-slate-600">
              <input type="checkbox" checked={filters.deleted} onChange={(e) => setFilter("deleted", e.target.checked)} className="h-4 w-4 accent-blue-600" />
              Show deleted products
            </label>
          )}
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState
            icon={Package}
            title={filters.search || filters.category || filters.status ? "No matching products" : "No products yet"}
            message={filters.search ? "Try a different search." : "Add your first product, or import the tiles already on your website."}
            action={can("products.create") && <Button icon={Plus} onClick={() => navigate("/products/new")}>Add product</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Product</th>
                  <th className="px-5 py-3 font-medium">Category / brand</th>
                  <th className="px-5 py-3 text-right font-medium">Retail price</th>
                  <th className="px-5 py-3 text-right font-medium">Margin</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((p) => (
                  <tr key={p._id} onClick={() => navigate(`/products/${p._id}`)} className="cursor-pointer hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        {p.image ? (
                          <img src={p.image} alt="" className="h-11 w-11 shrink-0 rounded-md border border-slate-200 object-cover" />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400"><ImageOff size={16} /></span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.sku}{p.size ? ` · ${p.size}` : ""}{p.variantOf ? " · variant" : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{p.category?.name}</p>
                      <p className="text-xs text-slate-500">{p.brand?.name}</p>
                    </td>
                    <td className="tabular px-5 py-3 text-right">
                      <span className="font-medium text-slate-900">{p.retailPrice !== null ? formatCurrency(p.retailPrice) : "-"}</span>
                      <span className="text-xs text-slate-500"> /{UNIT_SHORT[p.priceUnit] || p.priceUnit}</span>
                    </td>
                    <td className={`tabular px-5 py-3 text-right ${p.margin !== null && p.margin < 0 ? "text-rose-600" : "text-slate-700"}`}>
                      {p.margin === null ? "-" : `${p.margin}%`}
                    </td>
                    <td className="px-5 py-3"><ProductStatusBadge status={p.status} pendingAction={p.pendingAction} /></td>
                    <td className="px-5 py-3 text-slate-500">{timeAgo(p.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={importKind === "website" ? "Import the website's built-in products" : "Import tiles from the website's old admin page"}
        footer={
          importResult ? (
            <Button onClick={() => setImportOpen(false)}>Close</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
              <Button icon={Upload} loading={importing} onClick={runImport}>Import</Button>
            </>
          )
        }
      >
        {importResult ? (
          <div className="space-y-2 text-sm">
            <p><strong>{importResult.created}</strong> product(s) imported, <strong>{importResult.skipped}</strong> already imported.</p>
            {importResult.hidden?.length > 0 && (
              <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{importResult.hidden.length} product(s) have no photo, so they are hidden from the website until you add one: {importResult.hidden.join(", ")}</p>
            )}
            {importResult.errors.length > 0 && (
              <div className="rounded-lg bg-rose-50 p-3 text-rose-800">
                <p className="font-medium">{importResult.errors.length} could not be imported:</p>
                <ul className="mt-1 list-disc pl-5">{importResult.errors.map((e, i) => <li key={i}>{e.name}: {e.message}</li>)}</ul>
              </div>
            )}
          </div>
        ) : (
          importKind === "website" ? (
            <div className="space-y-2 text-sm text-slate-600">
              <p>The tiles, marble, granite and sanitary products that were written into the website pages are copied into the ERP as active products (brand &quot;Hanuman Tiles&quot;), with their photos, prices, sizes, colours, finishes and rooms.</p>
              <p>After this the website shows <strong>only</strong> products managed here: edit names and prices, add photos, untick &quot;Show on website&quot; to hide, or delete. Safe to run again: products already imported are skipped.</p>
            </div>
          ) : (
            <div className="space-y-2 text-sm text-slate-600">
              <p>This copies every tile added through the website&apos;s old admin page into the ERP catalog, as active products. Brands are created automatically.</p>
              <p>It is safe to run more than once: tiles already imported are skipped. The website keeps showing them as before.</p>
            </div>
          )
        )}
      </Modal>
    </div>
  );
}

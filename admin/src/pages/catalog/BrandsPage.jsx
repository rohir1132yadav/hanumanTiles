import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Search, Tag } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { useDebounced } from "../../utils/hooks.js";

const EMPTY = { name: "", code: "", manufacturer: "", countryOfOrigin: "India", website: "", description: "" };

export default function BrandsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [filters, setFilters] = useState({ search: "", status: "active", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/brands", { params: { search, status: filters.status, page: filters.page } });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load brands"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.status, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const openForm = (brand) => {
    setFormError("");
    setEditing(brand || {});
    setForm(brand ? { ...EMPTY, ...brand } : EMPTY);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const body = {
        name: form.name, manufacturer: form.manufacturer, countryOfOrigin: form.countryOfOrigin,
        website: form.website, description: form.description,
      };
      if (editing._id) await api.patch(`/brands/${editing._id}`, body);
      else await api.post("/brands", { ...body, code: form.code || undefined });
      toast.success(editing._id ? "Brand updated" : "Brand created");
      setEditing(null);
      load();
    } catch (err) {
      setFormError(getErrorMessage(err, "Could not save brand"));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (brand, isActive) => {
    try {
      if (isActive) await api.patch(`/brands/${brand._id}`, { isActive: true });
      else await api.delete(`/brands/${brand._id}`);
      toast.success(isActive ? "Brand activated" : "Brand deactivated");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Brands"
        subtitle="Manufacturers and brands you sell"
        actions={can("brands.create") && <Button icon={Plus} onClick={() => openForm(null)}>Add brand</Button>}
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search name, code or manufacturer" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="">All</option>
          </Select>
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={Tag} title="No brands yet" message="Add the brands you sell, e.g. Kajaria, Somany, Jaquar." action={can("brands.create") && <Button icon={Plus} onClick={() => openForm(null)}>Add brand</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Brand</th>
                  <th className="px-5 py-3 font-medium">Code</th>
                  <th className="px-5 py-3 font-medium">Country</th>
                  <th className="px-5 py-3 text-right font-medium">Products</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((b) => (
                  <tr key={b._id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{b.name}</p>
                      {b.manufacturer && <p className="text-xs text-slate-500">{b.manufacturer}</p>}
                    </td>
                    <td className="px-5 py-3"><code className="text-xs text-slate-600">{b.code}</code></td>
                    <td className="px-5 py-3 text-slate-600">{b.countryOfOrigin || "-"}</td>
                    <td className="tabular px-5 py-3 text-right text-slate-700">{b.productCount}</td>
                    <td className="px-5 py-3">{b.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="slate">Inactive</Badge>}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        {can("brands.edit") && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(b)}>Edit</Button>}
                        {b.isActive && can("brands.delete") && <Button size="sm" variant="ghost" onClick={() => setActive(b, false)}>Deactivate</Button>}
                        {!b.isActive && can("brands.edit") && <Button size="sm" variant="ghost" onClick={() => setActive(b, true)}>Activate</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?._id ? `Edit ${editing.name}` : "Add brand"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form="brand-form" loading={saving}>Save</Button>
          </>
        }
      >
        <form id="brand-form" onSubmit={save} className="space-y-4">
          <ErrorBanner message={formError} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand name" required>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Code" hint={editing?._id ? "Cannot be changed (used in SKUs)" : "Leave empty to generate"}>
              <Input value={form.code} maxLength={6} disabled={Boolean(editing?._id)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Manufacturer">
              <Input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
            </Field>
            <Field label="Country of origin">
              <Input value={form.countryOfOrigin} onChange={(e) => setForm({ ...form, countryOfOrigin: e.target.value })} />
            </Field>
          </div>
          <Field label="Website">
            <Input type="url" placeholder="https://" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          </Field>
          <Field label="Description">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

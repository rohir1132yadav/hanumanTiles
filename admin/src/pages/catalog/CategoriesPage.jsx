import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderTree, Pencil, Plus } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

const TYPES = [
  { value: "tile", label: "Tiles" },
  { value: "stone", label: "Stone" },
  { value: "sanitary", label: "Sanitary" },
  { value: "general", label: "General" },
];
const typeLabel = (v) => TYPES.find((t) => t.value === v)?.label || v;
const EMPTY = { name: "", parent: "", productType: "general", code: "", description: "", sortOrder: 0 };

export default function CategoriesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // null = closed, {} = new, category = edit
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/categories", { params: { includeInactive: showInactive ? "1" : undefined } });
      setCategories(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load categories"));
    } finally {
      setLoading(false);
    }
  }, [showInactive]);

  useEffect(() => {
    load();
  }, [load]);

  // Main categories, each followed by its sub-categories
  const rows = useMemo(() => {
    const mains = categories.filter((c) => !c.parent);
    const out = [];
    mains.forEach((main) => {
      out.push({ ...main, depth: 0 });
      categories.filter((c) => String(c.parent) === String(main._id)).forEach((child) => out.push({ ...child, depth: 1 }));
    });
    // Sub-categories whose parent is hidden (inactive)
    categories.filter((c) => c.parent && !mains.some((m) => String(m._id) === String(c.parent))).forEach((c) => out.push({ ...c, depth: 1 }));
    return out;
  }, [categories]);

  const mainCategories = categories.filter((c) => !c.parent && c.isActive);

  const openForm = (category) => {
    setFormError("");
    setEditing(category || {});
    setForm(
      category
        ? { name: category.name, parent: category.parent || "", productType: category.productType, code: category.code, description: category.description || "", sortOrder: category.sortOrder || 0 }
        : EMPTY
    );
  };

  const onParentChange = (parentId) => {
    const parent = categories.find((c) => c._id === parentId);
    setForm((f) => ({ ...f, parent: parentId, productType: parent ? parent.productType : f.productType }));
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const body = { name: form.name, parent: form.parent || null, productType: form.productType, description: form.description, sortOrder: Number(form.sortOrder) || 0 };
      if (editing._id) {
        await api.patch(`/categories/${editing._id}`, body);
        toast.success("Category updated");
      } else {
        await api.post("/categories", { ...body, code: form.code || undefined });
        toast.success("Category created");
      }
      setEditing(null);
      load();
    } catch (err) {
      setFormError(getErrorMessage(err, "Could not save category"));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (category, isActive) => {
    try {
      if (isActive) await api.patch(`/categories/${category._id}`, { isActive: true });
      else await api.delete(`/categories/${category._id}`);
      toast.success(isActive ? "Category activated" : "Category deactivated");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories"
        subtitle="Main categories and sub-categories. The type decides which specification fields products get."
        actions={can("categories.create") && <Button icon={Plus} onClick={() => openForm(null)}>Add category</Button>}
      />

      <Card>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <span className="text-sm text-slate-500">{categories.length} categories</span>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-blue-600" />
            Show inactive
          </label>
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={FolderTree} title="No categories" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Category</th>
                  <th className="px-5 py-3 font-medium">Code</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 text-right font-medium">Products</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((c) => (
                  <tr key={c._id} className={c.depth === 0 ? "bg-slate-50/50" : ""}>
                    <td className="px-5 py-2.5">
                      <span className={c.depth === 0 ? "font-semibold text-slate-900" : "pl-6 text-slate-700"}>
                        {c.depth === 1 && <span className="mr-2 text-slate-300">└</span>}
                        {c.name}
                      </span>
                    </td>
                    <td className="px-5 py-2.5"><code className="text-xs text-slate-600">{c.code}</code></td>
                    <td className="px-5 py-2.5 text-slate-600">{typeLabel(c.productType)}</td>
                    <td className="tabular px-5 py-2.5 text-right text-slate-700">{c.productCount}</td>
                    <td className="px-5 py-2.5">{c.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="slate">Inactive</Badge>}</td>
                    <td className="px-5 py-2.5">
                      <div className="flex justify-end gap-1">
                        {can("categories.edit") && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(c)}>Edit</Button>}
                        {c.isActive && can("categories.delete") && <Button size="sm" variant="ghost" onClick={() => setActive(c, false)}>Deactivate</Button>}
                        {!c.isActive && can("categories.edit") && <Button size="sm" variant="ghost" onClick={() => setActive(c, true)}>Activate</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?._id ? `Edit ${editing.name}` : "Add category"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form="category-form" loading={saving}>Save</Button>
          </>
        }
      >
        <form id="category-form" onSubmit={save} className="space-y-4">
          <ErrorBanner message={formError} />
          <Field label="Name" required>
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Parent category" hint="Leave empty for a main category">
              <Select value={form.parent} onChange={(e) => onParentChange(e.target.value)}>
                <option value="">None (main category)</option>
                {mainCategories.filter((m) => m._id !== editing?._id).map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Product type" hint="Decides the product specification fields">
              <Select value={form.productType} onChange={(e) => setForm({ ...form, productType: e.target.value })}>
                {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>
            <Field label="Code" hint={editing?._id ? "Cannot be changed (used in SKUs)" : "2-6 letters, e.g. VIT. Leave empty to generate."}>
              <Input value={form.code} disabled={Boolean(editing?._id)} maxLength={6} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Sort order">
              <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
            </Field>
          </div>
          <Field label="Description">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

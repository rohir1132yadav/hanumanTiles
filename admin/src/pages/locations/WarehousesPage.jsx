import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Warehouse } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { formatCurrency } from "../../utils/format.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const TYPES = { warehouse: "Warehouse", godown: "Godown", showroom: "Showroom display", yard: "Stone yard" };
const EMPTY = { name: "", code: "", branch: "", type: "warehouse", address: "", manager: "", locations: [], allowNegativeStock: false, reason: "" };

export default function WarehousesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [warehouses, setWarehouses] = useState([]);
  const [branches, setBranches] = useState([]);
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
      const [w, b] = await Promise.all([api.get("/warehouses"), api.get("/branches", { params: { status: "active" } })]);
      setWarehouses(w.data.data);
      setBranches(b.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load warehouses"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openForm = (wh) => {
    setFormError("");
    setEditing(wh || {});
    setForm(wh ? { ...EMPTY, ...wh, branch: wh.branch?._id || "", manager: wh.manager?._id || "", locations: wh.locations || [], reason: "" } : { ...EMPTY, branch: branches[0]?._id || "" });
  };
  const setLocation = (i, patch) => setForm((f) => ({ ...f, locations: f.locations.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const body = {
        name: form.name, branch: form.branch, type: form.type, address: form.address, manager: form.manager || null,
        locations: form.locations, allowNegativeStock: form.allowNegativeStock, reason: form.reason,
      };
      const res = editing._id ? await api.patch(`/warehouses/${editing._id}`, body) : await api.post("/warehouses", { ...body, code: form.code || undefined });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setEditing(null);
      load();
    } catch (err) {
      setFormError(getErrorMessage(err, "Could not save warehouse"));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (wh, status) => {
    try {
      await api.patch(`/warehouses/${wh._id}`, { status });
      toast.success(status === "active" ? "Warehouse activated" : "Warehouse deactivated");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Warehouses"
        subtitle="Godowns, showrooms and stone yards where stock is kept, with their rack and bin locations"
        actions={can("warehouses.create") && <Button icon={Plus} disabled={!branches.length} onClick={() => openForm(null)}>Add warehouse</Button>}
      />
      <ErrorBanner message={error} onRetry={load} />

      <Card>
        {loading ? (
          <Spinner />
        ) : warehouses.length === 0 ? (
          <EmptyState icon={Warehouse} title="No warehouses yet" message={branches.length ? "Add a warehouse to start recording stock." : "Create a branch first (Administration → Branches)."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Warehouse</th>
                  <th className="px-5 py-3 font-medium">Branch</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 text-right font-medium">Locations</th>
                  <th className="px-5 py-3 text-right font-medium">Stock value</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {warehouses.map((w) => (
                  <tr key={w._id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{w.name}</p>
                      <p className="text-xs text-slate-500">{w.code}{w.manager ? ` · ${w.manager.name}` : ""}{w.allowNegativeStock ? " · negative stock allowed" : ""}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{w.branch?.name}</td>
                    <td className="px-5 py-3 text-slate-600">{TYPES[w.type]}</td>
                    <td className="tabular px-5 py-3 text-right">{w.locations?.length || 0}</td>
                    <td className="tabular px-5 py-3 text-right font-medium">{formatCurrency(w.stockValue)}</td>
                    <td className="px-5 py-3"><DocStatusBadge status={w.status} /></td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        {can("warehouses.edit") && w.status !== "pending_approval" && (
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(w)}>{w.status === "changes_requested" ? "Fix & resubmit" : "Edit"}</Button>
                        )}
                        {can("warehouses.edit") && w.status === "active" && <Button size="sm" variant="ghost" onClick={() => setStatus(w, "inactive")}>Deactivate</Button>}
                        {can("warehouses.edit") && w.status === "inactive" && <Button size="sm" variant="ghost" onClick={() => setStatus(w, "active")}>Activate</Button>}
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
        wide
        title={editing?._id ? `Edit ${editing.name}` : "Add warehouse"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form="warehouse-form" loading={saving}>Save</Button>
          </>
        }
      >
        <form id="warehouse-form" onSubmit={save} className="space-y-4">
          <ErrorBanner message={formError} />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Warehouse name" required><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            </div>
            <Field label="Code" hint={editing?._id ? "Cannot be changed" : "Empty = automatic"}>
              <Input maxLength={6} disabled={Boolean(editing?._id)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Branch" required>
              <Select required value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                <option value="">Choose a branch</option>
                {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Address"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          </div>

          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.allowNegativeStock} onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })} className="mt-0.5 h-4 w-4 accent-blue-600" />
            <span>Allow negative stock <span className="block text-xs text-slate-500">Not recommended. Normally stock can never go below zero.</span></span>
          </label>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Rack / bin locations</p>
            <p className="mb-2 text-xs text-slate-500">Optional. If you add locations, stock in this warehouse must use one of these codes (e.g. A-01).</p>
            <div className="space-y-2">
              {form.locations.map((loc, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_2fr_auto_auto]">
                  <Input placeholder="Code e.g. A-01" value={loc.code} onChange={(e) => setLocation(i, { code: e.target.value.toUpperCase() })} />
                  <Input placeholder="Rack" value={loc.rack} onChange={(e) => setLocation(i, { rack: e.target.value })} />
                  <Input placeholder="Bin" value={loc.bin} onChange={(e) => setLocation(i, { bin: e.target.value })} />
                  <Input placeholder="Description" value={loc.description} onChange={(e) => setLocation(i, { description: e.target.value })} />
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input type="checkbox" checked={loc.isActive !== false} onChange={(e) => setLocation(i, { isActive: e.target.checked })} className="h-4 w-4 accent-blue-600" /> Active
                  </label>
                  <Button variant="ghost" icon={Trash2} aria-label="Remove location" onClick={() => setForm((f) => ({ ...f, locations: f.locations.filter((_, j) => j !== i) }))} />
                </div>
              ))}
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setForm((f) => ({ ...f, locations: [...f.locations, { code: "", rack: "", bin: "", description: "", isActive: true }] }))}>
                Add location
              </Button>
            </div>
          </div>

          {(!editing?._id || editing.status === "changes_requested") && (
            <Field label="Note for the approver"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          )}
        </form>
      </Modal>
    </div>
  );
}

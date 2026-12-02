import { useCallback, useEffect, useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const TYPES = { head_office: "Head office", branch: "Branch", showroom: "Showroom", franchise: "Franchise" };
const EMPTY = { name: "", code: "", type: "branch", address: { line1: "", line2: "", city: "", state: "", pincode: "" }, phone: "", email: "", gstin: "", manager: "", notes: "", reason: "" };

export default function BranchesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [branches, setBranches] = useState([]);
  const [staff, setStaff] = useState([]);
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
      const res = await api.get("/branches");
      setBranches(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load branches"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    if (can("users.view")) api.get("/users", { params: { limit: 100, status: "Active" } }).then((res) => setStaff(res.data.data.items)).catch(() => {});
  }, [load, can]);

  const openForm = (branch) => {
    setFormError("");
    setEditing(branch || {});
    setForm(branch ? { ...EMPTY, ...branch, address: { ...EMPTY.address, ...branch.address }, manager: branch.manager?._id || "", reason: "" } : EMPTY);
  };
  const setAddress = (field, value) => setForm((f) => ({ ...f, address: { ...f.address, [field]: value } }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const body = { name: form.name, type: form.type, address: form.address, phone: form.phone, email: form.email, gstin: form.gstin, manager: form.manager || null, notes: form.notes, reason: form.reason };
      const res = editing._id ? await api.patch(`/branches/${editing._id}`, body) : await api.post("/branches", { ...body, code: form.code || undefined });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setEditing(null);
      load();
    } catch (err) {
      setFormError(getErrorMessage(err, "Could not save branch"));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (branch, status) => {
    try {
      await api.patch(`/branches/${branch._id}`, { status });
      toast.success(status === "active" ? "Branch activated" : "Branch deactivated");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Branches"
        subtitle="Showrooms and offices. Staff can be limited to the branches assigned to them in User Management."
        actions={can("branches.create") && <Button icon={Plus} onClick={() => openForm(null)}>Add branch</Button>}
      />
      <ErrorBanner message={error} onRetry={load} />

      <Card>
        {loading ? (
          <Spinner />
        ) : branches.length === 0 ? (
          <EmptyState icon={Building2} title="No branches yet" message="Add your first branch, then its warehouses, then stock." action={can("branches.create") && <Button icon={Plus} onClick={() => openForm(null)}>Add branch</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Branch</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">City</th>
                  <th className="px-5 py-3 font-medium">Manager</th>
                  <th className="px-5 py-3 text-right font-medium">Warehouses</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branches.map((b) => (
                  <tr key={b._id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{b.name}</p>
                      <p className="text-xs text-slate-500">{b.code}{b.gstin ? ` · GSTIN ${b.gstin}` : ""}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{TYPES[b.type]}</td>
                    <td className="px-5 py-3 text-slate-600">{[b.address?.city, b.address?.state].filter(Boolean).join(", ") || "-"}</td>
                    <td className="px-5 py-3 text-slate-600">{b.manager?.name || "-"}</td>
                    <td className="tabular px-5 py-3 text-right">{b.warehouseCount}</td>
                    <td className="px-5 py-3"><DocStatusBadge status={b.status} /></td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        {can("branches.edit") && !["pending_approval"].includes(b.status) && (
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => openForm(b)}>{b.status === "changes_requested" ? "Fix & resubmit" : "Edit"}</Button>
                        )}
                        {can("branches.edit") && b.status === "active" && <Button size="sm" variant="ghost" onClick={() => setStatus(b, "inactive")}>Deactivate</Button>}
                        {can("branches.edit") && b.status === "inactive" && <Button size="sm" variant="ghost" onClick={() => setStatus(b, "active")}>Activate</Button>}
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
        title={editing?._id ? `Edit ${editing.name}` : "Add branch"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form="branch-form" loading={saving}>Save</Button>
          </>
        }
      >
        <form id="branch-form" onSubmit={save} className="space-y-4">
          <ErrorBanner message={formError} />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Branch name" required><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            </div>
            <Field label="Code" hint={editing?._id ? "Cannot be changed" : "e.g. JAI. Empty = automatic"}>
              <Input maxLength={6} disabled={Boolean(editing?._id)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="GSTIN"><Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} /></Field>
            <Field label="Manager">
              <Select value={form.manager} onChange={(e) => setForm({ ...form, manager: e.target.value })}>
                <option value="">None</option>
                {staff.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
              </Select>
            </Field>
            <div className="sm:col-span-3"><Field label="Address line 1"><Input value={form.address.line1} onChange={(e) => setAddress("line1", e.target.value)} /></Field></div>
            <div className="sm:col-span-3"><Field label="Address line 2"><Input value={form.address.line2} onChange={(e) => setAddress("line2", e.target.value)} /></Field></div>
            <Field label="City"><Input value={form.address.city} onChange={(e) => setAddress("city", e.target.value)} /></Field>
            <Field label="State"><Input value={form.address.state} onChange={(e) => setAddress("state", e.target.value)} /></Field>
            <Field label="PIN code"><Input value={form.address.pincode} onChange={(e) => setAddress("pincode", e.target.value)} /></Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field></div>
          </div>
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          {(!editing?._id || editing.status === "changes_requested") && (
            <Field label="Note for the approver" hint="Used if new branches need approval"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          )}
        </form>
      </Modal>
    </div>
  );
}

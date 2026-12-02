import { useEffect, useState } from "react";
import api, { getErrorMessage } from "../../api/client.js";
import Modal from "../../components/ui/Modal.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { ErrorBanner } from "../../components/ui/Feedback.jsx";
import { useAuth } from "../../auth/useAuth.js";

const EMPTY = { name: "", email: "", mobile: "", password: "", roleId: "", status: "Active", isSuperAdmin: false, branchIds: [], commissionPercent: "0" };

// Used for both "Add user" (user = null) and "Edit user".
export default function UserFormModal({ open, user, roles, branches = [], onClose, onSaved }) {
  const { user: me } = useAuth();
  const isEdit = Boolean(user);
  const isSelf = isEdit && user._id === me._id;
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setForm(
      user
        ? { ...EMPTY, name: user.name, email: user.email, mobile: user.mobile || "", roleId: user.role?._id || "", status: user.status, isSuperAdmin: user.isSuperAdmin, branchIds: (user.branches || []).map((b) => b._id), commissionPercent: String(user.commissionPercent || 0) }
        : EMPTY
    );
  }, [open, user]);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (isEdit) {
        const body = { name: form.name, mobile: form.mobile, commissionPercent: form.commissionPercent };
        if (!user.isSuperAdmin && !isSelf) {
          body.roleId = form.roleId;
          body.status = form.status;
          body.branchIds = form.branchIds;
        }
        await api.patch(`/users/${user._id}`, body);
      } else {
        await api.post("/users", {
          name: form.name,
          email: form.email,
          mobile: form.mobile,
          password: form.password,
          roleId: form.isSuperAdmin ? undefined : form.roleId,
          status: form.status,
          isSuperAdmin: form.isSuperAdmin,
          branchIds: form.isSuperAdmin ? [] : form.branchIds,
          commissionPercent: form.commissionPercent,
        });
      }
      onSaved(isEdit ? "User updated" : "User created");
    } catch (err) {
      setError(getErrorMessage(err, "Could not save user"));
    } finally {
      setSaving(false);
    }
  };

  const activeRoles = roles.filter((r) => r.isActive);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${user.name}` : "Add staff user"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="user-form" loading={saving}>{isEdit ? "Save changes" : "Create user"}</Button>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} className="space-y-4">
        <ErrorBanner message={error} />
        <Field label="Full name" required>
          <Input required value={form.name} onChange={update("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" required hint={isEdit ? "Email cannot be changed" : undefined}>
            <Input type="email" required disabled={isEdit} value={form.email} onChange={update("email")} />
          </Field>
          <Field label="Mobile">
            <Input value={form.mobile} onChange={update("mobile")} />
          </Field>
          <Field label="Sales commission %" hint="Of taxable sale value, on invoices where they are the salesperson">
            <Input type="number" min="0" max="100" step="0.1" value={form.commissionPercent} onChange={update("commissionPercent")} />
          </Field>
        </div>

        {!isEdit && (
          <Field label="Temporary password" required hint="8+ characters with letters and numbers. Share it privately with the user.">
            <Input type="password" required value={form.password} onChange={update("password")} autoComplete="new-password" />
          </Field>
        )}

        {!isEdit && me.isSuperAdmin && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={form.isSuperAdmin} onChange={(e) => setForm({ ...form, isSuperAdmin: e.target.checked })} className="h-4 w-4 accent-blue-600" />
            Make this user a Super Admin (full control of everything)
          </label>
        )}

        {!form.isSuperAdmin && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role" required hint={isSelf ? "You cannot change your own role" : undefined}>
              <Select required disabled={isSelf} value={form.roleId} onChange={update("roleId")}>
                <option value="">Select a role</option>
                {activeRoles.map((role) => (
                  <option key={role._id} value={role._id}>{role.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select disabled={isSelf} value={form.status} onChange={update("status")}>
                <option value="Active">Active</option>
                <option value="Inactive">Suspended</option>
              </Select>
            </Field>
          </div>
        )}
        {!form.isSuperAdmin && branches.length > 0 && (
          <div>
            <p className="text-sm font-medium text-slate-700">Branches</p>
            <p className="mb-2 text-xs text-slate-500">
              The user only sees stock, documents and approvals of these branches, unless their role has “Branches: access all”.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {branches.map((b) => (
                <label key={b._id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-blue-600"
                    disabled={isSelf}
                    checked={form.branchIds.includes(b._id)}
                    onChange={(e) =>
                      setForm({ ...form, branchIds: e.target.checked ? [...form.branchIds, b._id] : form.branchIds.filter((x) => x !== b._id) })
                    }
                  />
                  {b.name} <span className="text-xs text-slate-400">{b.code}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

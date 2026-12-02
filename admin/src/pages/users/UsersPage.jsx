import { useCallback, useEffect, useState } from "react";
import { Download, KeyRound, LockOpen, Pencil, Plus, Search, Trash2, UserCog } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatDateTime, timeAgo } from "../../utils/format.js";
import { useDebounced } from "../../utils/hooks.js";
import { exportCsv } from "../../utils/exportCsv.js";
import UserFormModal from "./UserFormModal.jsx";

export default function UsersPage() {
  const { user: me, can } = useAuth();
  const toast = useToast();

  const [filters, setFilters] = useState({ search: "", role: "", status: "", sort: "createdAt", order: "desc", page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Which dialog is open: { type: "form" | "password" | "delete", user }
  const [dialog, setDialog] = useState(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/users", {
        params: { search, role: filters.role, status: filters.status, sort: filters.sort, order: filters.order, page: filters.page },
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load users"));
    } finally {
      setLoading(false);
    }
  }, [search, filters.role, filters.status, filters.sort, filters.order, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get("/roles").then((res) => setRoles(res.data.data)).catch(() => setRoles([]));
    api.get("/branches", { params: { status: "active" } }).then((res) => setBranches(res.data.data)).catch(() => setBranches([]));
  }, []);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));

  const closeDialog = () => {
    setDialog(null);
    setPassword("");
  };

  const runAction = async (fn, successMessage) => {
    setBusy(true);
    try {
      const res = await fn();
      // Phase 10: a request may go to approval instead (202) — show the server's message then
      toast.success(res?.status === 202 ? res.data.message : successMessage);
      closeDialog();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = (u) =>
    runAction(
      () => api.patch(`/users/${u._id}`, { status: u.status === "Active" ? "Inactive" : "Active" }),
      u.status === "Active" ? `${u.name} suspended` : `${u.name} activated`
    );

  const onExport = () =>
    exportCsv(
      "staff-users.csv",
      [
        { header: "Name", value: (u) => u.name },
        { header: "Email", value: (u) => u.email },
        { header: "Mobile", value: (u) => u.mobile },
        { header: "Role", value: (u) => u.role?.name },
        { header: "Status", value: (u) => u.status },
        { header: "Last login", value: (u) => formatDateTime(u.lastLogin) },
      ],
      result.items
    );

  // Can the current user manage this row?
  const canManage = (u) => !u.isSuperAdmin || me.isSuperAdmin;
  const isSelf = (u) => u._id === me._id;

  return (
    <div>
      <PageHeader
        title="User Management"
        subtitle="Staff accounts that can sign in to the ERP"
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={onExport} disabled={!result.items.length}>Export CSV</Button>
            {can("users.create") && <Button icon={Plus} onClick={() => setDialog({ type: "form", user: null })}>Add user</Button>}
          </>
        }
      />

      <Card>
        {/* Filters */}
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search name, email or mobile" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          <Select value={filters.role} onChange={(e) => setFilter("role", e.target.value)} aria-label="Filter by role">
            <option value="">All roles</option>
            <option value="super-admin">Super Admin</option>
            {roles.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
          </Select>
          <div className="flex gap-2">
            <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Filter by status">
              <option value="">Any status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Suspended</option>
            </Select>
            <Select
              value={`${filters.sort}:${filters.order}`}
              onChange={(e) => {
                const [sort, order] = e.target.value.split(":");
                setFilters((f) => ({ ...f, sort, order, page: 1 }));
              }}
              aria-label="Sort"
            >
              <option value="createdAt:desc">Newest</option>
              <option value="name:asc">Name A-Z</option>
              <option value="lastLogin:desc">Last login</option>
            </Select>
          </div>
        </div>

        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={UserCog} title="No users found" message="Try a different search or filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last login</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{u.name} {isSelf(u) && <span className="text-xs text-slate-400">(you)</span>}</p>
                      <p className="text-xs text-slate-500">{u.email}{u.mobile ? ` · ${u.mobile}` : ""}</p>
                    </td>
                    <td className="px-5 py-3">
                      {u.isSuperAdmin ? <Badge tone="violet">Super Admin</Badge> : u.role ? <Badge tone="blue">{u.role.name}</Badge> : <Badge>No role</Badge>}
                      {!u.isSuperAdmin && u.branches?.length > 0 && <p className="mt-1 text-xs text-slate-500">{u.branches.map((b) => b.code || b.name).join(", ")}</p>}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.status === "Active" ? <Badge tone="green">Active</Badge> : <Badge tone="red">Suspended</Badge>}
                        {u.locked && <Badge tone="amber">Locked</Badge>}
                        {u.pending?.creation && <Badge tone="amber">Waiting approval</Badge>}
                        {u.pending?.access && <Badge tone="violet">Role change pending</Badge>}
                        {u.pending?.deletion && <Badge tone="red">Deletion pending</Badge>}
                        {u.twoFactorEnabled && <Badge tone="green">2FA</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-600" title={formatDateTime(u.lastLogin)}>{u.lastLogin ? timeAgo(u.lastLogin) : "Never"}</td>
                    <td className="px-5 py-3">
                      {canManage(u) && (
                        <div className="flex justify-end gap-1">
                          {can("users.edit") && (
                            <>
                              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog({ type: "form", user: u })} title="Edit">Edit</Button>
                              <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setDialog({ type: "password", user: u })} title="Reset password" aria-label="Reset password" />
                              {u.locked && (
                                <Button size="sm" variant="ghost" icon={LockOpen} title="Unlock" aria-label="Unlock" onClick={() => runAction(() => api.post(`/users/${u._id}/unlock`), `${u.name} unlocked`)} />
                              )}
                              {u.twoFactorEnabled && !isSelf(u) && (
                                <Button size="sm" variant="ghost" title="Reset two-factor login (lost phone)" onClick={() => runAction(() => api.post(`/users/${u._id}/reset-2fa`), `Two-factor login reset for ${u.name}`)}>Reset 2FA</Button>
                              )}
                              {!isSelf(u) && !u.isSuperAdmin && (
                                <Button size="sm" variant="ghost" disabled={busy} onClick={() => toggleStatus(u)}>
                                  {u.status === "Active" ? "Suspend" : "Activate"}
                                </Button>
                              )}
                            </>
                          )}
                          {can("users.delete") && !isSelf(u) && (
                            <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-600 hover:bg-rose-50" title="Delete" aria-label="Delete" onClick={() => setDialog({ type: "delete", user: u })} />
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>

      <UserFormModal
        open={dialog?.type === "form"}
        user={dialog?.user}
        roles={roles}
        branches={branches}
        onClose={closeDialog}
        onSaved={(message) => {
          toast.success(message);
          closeDialog();
          load();
        }}
      />

      <Modal
        open={dialog?.type === "password"}
        onClose={closeDialog}
        title={`Reset password for ${dialog?.user?.name || ""}`}
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog}>Cancel</Button>
            <Button loading={busy} onClick={() => runAction(() => api.post(`/users/${dialog.user._id}/reset-password`, { password }), "Password reset")}>
              Reset password
            </Button>
          </>
        }
      >
        <Field label="New password" hint="8+ characters with letters and numbers. The user will be signed out everywhere.">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
      </Modal>

      <Modal
        open={dialog?.type === "delete"}
        onClose={closeDialog}
        title="Delete user?"
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={() => runAction(() => api.delete(`/users/${dialog.user._id}`), "User deleted")}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          <strong className="text-slate-900">{dialog?.user?.name}</strong> will lose access immediately. The record is kept for the audit trail (soft delete).
        </p>
      </Modal>
    </div>
  );
}

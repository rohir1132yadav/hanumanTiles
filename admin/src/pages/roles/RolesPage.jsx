import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

export default function RolesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/roles");
      setRoles(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load roles"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/roles/${toDelete._id}`);
      toast.success(`Role "${toDelete.name}" deleted`);
      setToDelete(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Roles & Permissions"
        subtitle="A role is a named set of permissions. Assign roles to users in User Management."
        actions={can("roles.create") && <Button icon={Plus} onClick={() => navigate("/roles/new")}>New role</Button>}
      />

      <ErrorBanner message={error} onRetry={load} />

      <Card>
        {loading ? (
          <Spinner />
        ) : roles.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No roles yet" message="Default roles are created automatically when the server connects to the database." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 text-right font-medium">Permissions</th>
                  <th className="px-5 py-3 text-right font-medium">Users</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-violet-50/40">
                  <td className="px-5 py-3">
                    <p className="font-medium text-slate-900">Super Admin <Badge tone="violet">Built in</Badge></p>
                    <p className="text-xs text-slate-500">Complete control. Not editable; set per user.</p>
                  </td>
                  <td className="tabular px-5 py-3 text-right text-slate-700">All</td>
                  <td className="px-5 py-3 text-right text-slate-400">-</td>
                  <td className="px-5 py-3"><Badge tone="green">Active</Badge></td>
                  <td />
                </tr>
                {roles.map((role) => (
                  <tr key={role._id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <Link to={`/roles/${role._id}`} className="font-medium text-slate-900 hover:text-blue-600">{role.name}</Link>{" "}
                      {role.isSystem && <Badge tone="slate">System</Badge>}
                      <p className="max-w-md truncate text-xs text-slate-500">{role.description || "-"}</p>
                    </td>
                    <td className="tabular px-5 py-3 text-right text-slate-700">{role.permissionCount}</td>
                    <td className="tabular px-5 py-3 text-right text-slate-700">{role.userCount}</td>
                    <td className="px-5 py-3">{role.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => navigate(`/roles/${role._id}`)}>
                          {can("roles.edit") ? "Edit" : "View"}
                        </Button>
                        {can("roles.delete") && !role.isSystem && (
                          <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-600 hover:bg-rose-50" aria-label="Delete role" onClick={() => setToDelete(role)} />
                        )}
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
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Delete role?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete}>Delete</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Delete <strong className="text-slate-900">{toDelete?.name}</strong>? A role can only be deleted when no users have it.
        </p>
      </Modal>
    </div>
  );
}

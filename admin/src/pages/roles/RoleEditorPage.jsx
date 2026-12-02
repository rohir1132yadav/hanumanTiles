import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Textarea } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

// Column order for the permission grid.
const ACTION_ORDER = ["view", "create", "edit", "delete", "approve", "adjust", "transfer", "export"];

export default function RoleEditorPage() {
  const { id } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const readOnly = isNew ? !can("roles.create") : !can("roles.edit");

  const [catalog, setCatalog] = useState([]);
  const [role, setRole] = useState({ name: "", description: "", isActive: true, isSystem: false });
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [catalogRes, roleRes] = await Promise.all([
          api.get("/roles/permissions"),
          isNew ? Promise.resolve(null) : api.get(`/roles/${id}`),
        ]);
        if (cancelled) return;
        setCatalog(catalogRes.data.data);
        if (roleRes) {
          const r = roleRes.data.data;
          setRole({ name: r.name, description: r.description, isActive: r.isActive, isSystem: r.isSystem });
          setSelected(new Set(r.permissions));
        }
      } catch (err) {
        if (!cancelled) setError(getErrorMessage(err, "Could not load role"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, isNew]);

  // Which action columns exist at all
  const columns = useMemo(() => {
    const used = new Set(catalog.flatMap((m) => m.actions));
    return ACTION_ORDER.filter((a) => used.has(a));
  }, [catalog]);

  // Modules grouped by their "group" label
  const groups = useMemo(() => {
    const map = new Map();
    catalog.forEach((m) => {
      if (!map.has(m.group)) map.set(m.group, []);
      map.get(m.group).push(m);
    });
    return [...map.entries()];
  }, [catalog]);

  const toggle = (permission) => {
    if (readOnly) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  };

  // Tick or untick a whole module row
  const toggleRow = (module) => {
    if (readOnly) return;
    const perms = module.actions.map((a) => `${module.key}.${a}`);
    const allOn = perms.every((p) => selected.has(p));
    setSelected((prev) => {
      const next = new Set(prev);
      perms.forEach((p) => (allOn ? next.delete(p) : next.add(p)));
      return next;
    });
  };

  const onSave = async () => {
    setSaving(true);
    setError("");
    try {
      const body = { name: role.name, description: role.description, permissions: [...selected], isActive: role.isActive };
      if (isNew) {
        await api.post("/roles", body);
        toast.success("Role created");
      } else {
        await api.patch(`/roles/${id}`, body);
        toast.success("Role saved. Users with this role get the new permissions immediately.");
      }
      navigate("/roles");
    } catch (err) {
      setError(getErrorMessage(err, "Could not save role"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div>
      <Link to="/roles" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> All roles
      </Link>
      <PageHeader
        title={isNew ? "New role" : role.name}
        subtitle={`${selected.size} permission(s) selected`}
        actions={!readOnly && <Button icon={Save} loading={saving} onClick={onSave}>Save role</Button>}
      />

      <div className="space-y-6">
        <ErrorBanner message={error} />

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Role name" required hint={role.isSystem ? "System role names cannot be changed" : undefined}>
              <Input value={role.name} disabled={readOnly || role.isSystem} onChange={(e) => setRole({ ...role, name: e.target.value })} />
            </Field>
            <Field label="Description">
              <Textarea value={role.description} disabled={readOnly} onChange={(e) => setRole({ ...role, description: e.target.value })} />
            </Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={role.isActive} disabled={readOnly} onChange={(e) => setRole({ ...role, isActive: e.target.checked })} className="h-4 w-4 accent-blue-600" />
            Role is active (users with an inactive role have no permissions)
          </label>
        </Card>

        <Card>
          <CardHeader title="Permissions" subtitle="Click a module name to select its whole row" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 text-left font-medium">Module</th>
                  {columns.map((action) => (
                    <th key={action} className="px-3 py-3 text-center font-medium">{action}</th>
                  ))}
                </tr>
              </thead>
              {groups.map(([group, modules]) => (
                <tbody key={group} className="divide-y divide-slate-100 border-t border-slate-200">
                  <tr className="bg-slate-50/60">
                    <td colSpan={columns.length + 1} className="px-5 py-1.5 text-xs font-semibold text-slate-500">{group}</td>
                  </tr>
                  {modules.map((module) => {
                    const count = module.actions.filter((a) => selected.has(`${module.key}.${a}`)).length;
                    return (
                      <tr key={module.key} className="hover:bg-slate-50/60">
                        <td className="px-5 py-2.5">
                          <button type="button" onClick={() => toggleRow(module)} disabled={readOnly} className="text-left font-medium text-slate-800 hover:text-blue-600 disabled:hover:text-slate-800">
                            {module.label}
                          </button>{" "}
                          {count > 0 && <Badge tone={count === module.actions.length ? "green" : "blue"}>{count}/{module.actions.length}</Badge>}
                        </td>
                        {columns.map((action) => {
                          const permission = `${module.key}.${action}`;
                          const exists = module.actions.includes(action);
                          return (
                            <td key={action} className="px-3 py-2.5 text-center">
                              {exists ? (
                                <input
                                  type="checkbox"
                                  aria-label={`${module.label} ${action}`}
                                  checked={selected.has(permission)}
                                  disabled={readOnly}
                                  onChange={() => toggle(permission)}
                                  className="h-4 w-4 cursor-pointer accent-blue-600 disabled:cursor-default"
                                />
                              ) : (
                                <span className="text-slate-300">·</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Plus, Save, Trash2, AlertTriangle } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Input } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

function Toggle({ checked, onChange, disabled, label, hint }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-600" />
      <span>
        <span className="font-medium text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

function RuleEditor({ item, roles, readOnly, onSaved }) {
  const toast = useToast();
  const [rule, setRule] = useState(() => ({
    requiresApproval: item.rule.requiresApproval,
    autoApproveSuperAdmin: item.rule.autoApproveSuperAdmin,
    allowSelfApproval: item.rule.allowSelfApproval,
    slaHours: item.rule.slaHours ?? 24,
    levels: (item.rule.levels || []).map((l) => ({ ...l, approverRoles: (l.approverRoles || []).map(String) })),
  }));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const update = (patch) => {
    setRule((r) => ({ ...r, ...patch }));
    setDirty(true);
  };
  const updateLevel = (index, patch) => update({ levels: rule.levels.map((l, i) => (i === index ? { ...l, ...patch } : l)) });
  const toggleRole = (index, roleId) => {
    const roleIds = rule.levels[index].approverRoles;
    updateLevel(index, { approverRoles: roleIds.includes(roleId) ? roleIds.filter((r) => r !== roleId) : [...roleIds, roleId] });
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put(`/approvals/rules/${item.type}`, rule);
      toast.success(res.data.message);
      setDirty(false);
      onSaved?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={item.label}
        subtitle={`Queue: ${item.queue} · ${item.type}`}
        action={!readOnly && <Button size="sm" icon={Save} loading={saving} disabled={!dirty} onClick={save}>Save</Button>}
      />
      <div className="space-y-4 px-5 py-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Toggle checked={rule.requiresApproval} disabled={readOnly} onChange={(v) => update({ requiresApproval: v })} label="Requires approval" hint="Off = applied immediately (still logged)" />
          <Toggle checked={rule.autoApproveSuperAdmin} disabled={readOnly || !rule.requiresApproval} onChange={(v) => update({ autoApproveSuperAdmin: v })} label="Super Admin skips approval" hint="Super Admin's own actions apply directly" />
          <Toggle checked={rule.allowSelfApproval} disabled={readOnly || !rule.requiresApproval} onChange={(v) => update({ allowSelfApproval: v })} label="Allow self-approval" hint="Not recommended" />
        </div>
        {rule.requiresApproval && (
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            Decide each level within
            <input type="number" min="0" max="720" disabled={readOnly} value={rule.slaHours} onChange={(e) => update({ slaHours: e.target.value })} className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-sm disabled:bg-slate-100" />
            hours <span className="text-xs text-slate-500">(0 = no target; later requests show as overdue)</span>
          </label>
        )}

        {rule.requiresApproval && (
          <div className="space-y-3">
            {rule.levels.map((level, index) => (
              <div key={index} className="rounded-lg border border-slate-200 p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <span className="text-sm font-semibold text-slate-700">Level {index + 1}</span>
                  <Input className="max-w-xs" value={level.label} disabled={readOnly} onChange={(e) => updateLevel(index, { label: e.target.value })} aria-label="Level name" />
                  {index > 0 && item.hasAmount && (
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      Only from ₹
                      <Input type="number" min="0" className="w-32" value={level.minAmount || 0} disabled={readOnly} onChange={(e) => updateLevel(index, { minAmount: Number(e.target.value) })} />
                    </label>
                  )}
                  {index > 0 && !readOnly && (
                    <Button size="sm" variant="ghost" icon={Trash2} className="ml-auto text-rose-600 hover:bg-rose-50" onClick={() => update({ levels: rule.levels.filter((_, i) => i !== index) })}>
                      Remove
                    </Button>
                  )}
                </div>
                <p className="mb-2 text-xs text-slate-500">
                  Who can approve this level? {level.approverRoles.length === 0 && <strong className="text-slate-700">Nobody ticked = Super Admin only.</strong>}
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {roles.map((role) => (
                    <label key={role._id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="h-4 w-4 accent-blue-600" disabled={readOnly} checked={level.approverRoles.includes(String(role._id))} onChange={() => toggleRole(index, String(role._id))} />
                      {role.name}
                      {!role.canApprove && level.approverRoles.includes(String(role._id)) && (
                        <span title="This role lacks the approvals.approve permission, so its users cannot approve yet." className="text-amber-600"><AlertTriangle size={14} /></span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {!readOnly && rule.levels.length < 5 && (
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => update({ levels: [...rule.levels, { label: `Level ${rule.levels.length + 1}`, approverRoles: [], minAmount: 0 }] })}>
                Add approval level
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function ApprovalRulesPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const readOnly = !user.isSuperAdmin;

  const load = () =>
    api
      .get("/approvals/rules")
      .then((res) => setData(res.data.data))
      .catch((err) => setError(getErrorMessage(err, "Could not load rules")));

  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner />;

  const available = data.types.filter((t) => t.available);
  const upcoming = data.types.filter((t) => !t.available);

  return (
    <div>
      <Link to="/approvals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Approval Center
      </Link>
      <PageHeader
        title="Approval rules"
        subtitle={readOnly ? "Only the Super Admin can change these rules." : "Decide which actions need approval and who approves them. Changes apply to new requests."}
      />

      <div className="space-y-6">
        {available.map((item) => (
          <RuleEditor key={item.type} item={item} roles={data.roles} readOnly={readOnly} />
        ))}

        {upcoming.length > 0 && <Card>
          <CardHeader title="Coming in later phases" subtitle="These approval queues switch on when their module is built" />
          <div className="flex flex-wrap gap-2 px-5 py-4">
            {upcoming.map((t) => <Badge key={t.type} tone="slate">{t.label} · Phase {t.phase}</Badge>)}
          </div>
        </Card>}
      </div>
    </div>
  );
}

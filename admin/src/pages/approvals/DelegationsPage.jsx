import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Plus, UserCheck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatDate } from "../../utils/format.js";

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** "Out of office": hand your approvals to a colleague for some days. */
export default function DelegationsPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const [form, setForm] = useState(null);
  const [people, setPeople] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get("/approvals/delegations", { params: { all: all ? "1" : undefined } }).then((res) => setItems(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [all]);
  useEffect(() => {
    load();
  }, [load]);

  const openNew = async () => {
    try {
      const res = can("users.view") ? await api.get("/users", { params: { status: "Active", limit: 100 } }) : await api.get("/approvals/approvers");
      setPeople((res.data.data.items || res.data.data).filter((u) => u._id !== user._id));
    } catch {
      setPeople([]);
    }
    setForm({ to: "", from: "", startDate: istToday(), endDate: istToday(), reason: "" });
  };
  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      setForm(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Link to="/approvals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Approval Center</Link>
      <PageHeader title="Out of office" subtitle="Going on leave? Let a colleague decide your approvals. Every decision is recorded as made on your behalf."
        actions={(can("approvals.approve") || user.isSuperAdmin) && <Button icon={Plus} onClick={openNew}>Delegate my approvals</Button>} />
      {user.isSuperAdmin && <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show everyone's delegations</label>}
      <ErrorBanner message={error} onRetry={load} />
      <Card>
        {!items ? <Spinner /> : items.length === 0 ? <EmptyState icon={UserCheck} title="No delegations" /> : (
          <ul className="divide-y divide-slate-100">
            {items.map((d) => (
              <li key={d._id} className="flex flex-col gap-2 px-5 py-3 text-sm md:flex-row md:items-center md:justify-between">
                <span>
                  <strong>{d.fromName}</strong> → <strong>{d.toName}</strong>
                  <span className="block text-xs text-slate-500">{formatDate(d.startDate)} – {formatDate(d.endDate)}{d.reason ? ` · ${d.reason}` : ""} · set by {d.createdByName}</span>
                </span>
                <span className="flex items-center gap-2">
                  {d.cancelled ? <Badge tone="slate">Ended</Badge> : d.active ? <Badge tone="green">Active now</Badge> : d.upcoming ? <Badge tone="blue">Upcoming</Badge> : <Badge tone="slate">Finished</Badge>}
                  {!d.cancelled && (d.active || d.upcoming) && (String(d.from) === String(user._id) || user.isSuperAdmin) && (
                    <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/approvals/delegations/${d._id}/cancel`))}>End now</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={Boolean(form)} onClose={() => setForm(null)} title="Delegate approvals"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post("/approvals/delegations", { ...form, from: form.from || undefined }))}>Save</Button></>}>
        {form && (
          <div className="space-y-3">
            {user.isSuperAdmin && (
              <Field label="Whose approvals" hint="Empty = yours">
                <Select value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })}><option value="">Mine</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Who decides in the meantime" required>
              <Select value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })}><option value="">Choose</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}</Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From"><Input type="date" min={istToday()} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
              <Field label="To" hint="Up to 90 days"><Input type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
            </div>
            <Field label="Reason"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="On leave, travelling…" /></Field>
            <p className="text-xs text-slate-500">They cannot approve their own requests or yours. A Super Admin's delegate only gets the Super-Admin steps.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

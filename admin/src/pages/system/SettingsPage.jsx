import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, Building2, DatabaseBackup, Download, ImagePlus, RotateCcw, Save, ShieldCheck, Trash2, Upload } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatDateTime } from "../../utils/format.js";
import { sizeText } from "../../utils/documents.js";
import { refreshCompany } from "../../utils/company.js";

const TABS = [
  ["company", "Company", Building2, null],
  ["security", "Security", ShieldCheck, "superAdmin"],
  ["notifications", "Notifications", Bell, null],
  ["backups", "Backups", DatabaseBackup, "superAdmin"],
];

export default function SettingsPage() {
  const { user, can, logout } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState("company");
  const [s, setS] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const editable = can("settings.edit");

  const load = useCallback(() => {
    api.get("/settings").then((res) => setS(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (key, body) => {
    setBusy(key);
    try {
      const res = await api.patch("/settings", body);
      toast.success(res.data.message);
      if (body.company) refreshCompany();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!s) return <Spinner />;
  const c = s.company;
  const setC = (patch) => setS({ ...s, company: { ...c, ...patch } });

  return (
    <div>
      <PageHeader title="System settings" subtitle={s.updatedByName ? `Last changed by ${s.updatedByName} · ${formatDateTime(s.updatedAt)}` : ""} />
      <div className="mb-5 flex gap-1 overflow-x-auto">
        {TABS.filter(([, , , need]) => !need || user.isSuperAdmin).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${tab === key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}><Icon size={15} /> {label}</button>
        ))}
      </div>

      {tab === "company" && (
        <Card className="max-w-4xl space-y-4 p-5">
          <p className="text-sm text-slate-500">Printed on invoices, quotations, purchase orders, challans and payslips.</p>
          <div className="flex items-center gap-4">
            {c.logoUrl ? <img src={c.logoUrl} alt="Logo" className="h-16 w-16 rounded-lg border border-slate-200 object-contain" /> : <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400">No logo</div>}
            {editable && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">
                <ImagePlus size={16} /> Upload logo
                <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const data = new FormData();
                  data.append("image", f);
                  try {
                    setC({ logoUrl: (await api.post("/uploads/logo", data)).data.data.url });
                  } catch (err) {
                    toast.error(getErrorMessage(err));
                  }
                }} />
              </label>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Business name" required><Input disabled={!editable} value={c.name} onChange={(e) => setC({ name: e.target.value })} /></Field>
            <Field label="Legal name"><Input disabled={!editable} value={c.legalName} onChange={(e) => setC({ legalName: e.target.value })} placeholder="e.g. Hanuman Tiles Pvt Ltd" /></Field>
            <Field label="Tagline"><Input disabled={!editable} value={c.tagline} onChange={(e) => setC({ tagline: e.target.value })} /></Field>
            <Field label="GSTIN"><Input disabled={!editable} value={c.gstin} onChange={(e) => setC({ gstin: e.target.value.toUpperCase() })} maxLength={15} /></Field>
            <Field label="PAN"><Input disabled={!editable} value={c.pan} onChange={(e) => setC({ pan: e.target.value.toUpperCase() })} maxLength={10} /></Field>
            <Field label="Phone"><Input disabled={!editable} value={c.phone} onChange={(e) => setC({ phone: e.target.value })} /></Field>
            <Field label="Email"><Input disabled={!editable} value={c.email} onChange={(e) => setC({ email: e.target.value })} /></Field>
            <Field label="Website"><Input disabled={!editable} value={c.website} onChange={(e) => setC({ website: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            {[["line1", "Address"], ["line2", "Area"], ["city", "City"], ["state", "State"], ["pincode", "PIN"]].map(([k, l]) => (
              <Field key={k} label={l}><Input disabled={!editable} value={c.address?.[k] || ""} onChange={(e) => setC({ address: { ...c.address, [k]: e.target.value } })} /></Field>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            {[["name", "Bank name"], ["accountNumber", "Account no."], ["ifsc", "IFSC"], ["upi", "UPI ID"]].map(([k, l]) => (
              <Field key={k} label={l}><Input disabled={!editable} value={c.bank?.[k] || ""} onChange={(e) => setC({ bank: { ...c.bank, [k]: e.target.value } })} /></Field>
            ))}
          </div>
          <Field label="Terms printed on invoices"><Textarea disabled={!editable} value={c.invoiceTerms} onChange={(e) => setC({ invoiceTerms: e.target.value })} /></Field>
          {editable && <Button icon={Save} loading={busy === "company"} onClick={() => save("company", { company: c })}>Save company profile</Button>}
        </Card>
      )}

      {tab === "security" && (
        <Card className="max-w-3xl space-y-4 p-5">
          <Field label="Two-factor login (authenticator app)" hint={user.twoFactorEnabled ? "" : "Turn it on for yourself first (Profile → Security), so you cannot lock yourself out."}>
            <Select value={s.security.require2fa} onChange={(e) => setS({ ...s, security: { ...s.security, require2fa: e.target.value } })}>
              <option value="none">Optional for everyone</option>
              <option value="admins">Compulsory for Super Admins</option>
              <option value="all">Compulsory for all staff</option>
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Minimum password length" hint="Plus at least one letter and one number"><Input type="number" min="8" max="64" value={s.security.passwordMinLength} onChange={(e) => setS({ ...s, security: { ...s.security, passwordMinLength: e.target.value } })} /></Field>
            <Field label="Stay logged in for (hours)" hint="Then the user must log in again"><Input type="number" min="1" max="168" value={s.security.sessionHours} onChange={(e) => setS({ ...s, security: { ...s.security, sessionHours: e.target.value } })} /></Field>
          </div>
          <p className="text-xs text-slate-500">Also built in: 5 wrong passwords or codes lock an account for 15 minutes; every login, change and export is in the audit log.</p>
          <Button icon={Save} loading={busy === "security"} onClick={() => save("security", { security: s.security })}>Save security settings</Button>
        </Card>
      )}

      {tab === "notifications" && (
        <Card className="max-w-3xl space-y-4 p-5">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" disabled={!editable} checked={s.notifications.emailApprovals} onChange={(e) => setS({ ...s, notifications: { ...s.notifications, emailApprovals: e.target.checked } })} />
            <span>Also e-mail approvers when a request waits for them{!s.emailConfigured && <span className="block text-xs text-amber-700">E-mail is not configured on the server (RESEND_API), so only in-app notifications are sent.</span>}</span>
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable} checked={s.notifications.lowStockDigest} onChange={(e) => setS({ ...s, notifications: { ...s.notifications, lowStockDigest: e.target.checked } })} /> Daily low-stock reminder</label>
          <Field label="Remind about expiring documents (days before)"><Input type="number" min="1" max="180" disabled={!editable} className="w-32" value={s.notifications.expiryReminderDays} onChange={(e) => setS({ ...s, notifications: { ...s.notifications, expiryReminderDays: e.target.value } })} /></Field>
          <p className="text-xs text-slate-500">Reminders run every hour: overdue approvals, vehicle papers & licences, expiring documents, low stock. Nobody gets the same reminder twice.</p>
          {editable && (
            <div className="flex gap-2">
              <Button icon={Save} loading={busy === "notifications"} onClick={() => save("notifications", { notifications: s.notifications })}>Save</Button>
              <Button variant="secondary" loading={busy === "run"} onClick={async () => { setBusy("run"); try { toast.success((await api.post("/settings/run-reminders")).data.message); } catch (err) { toast.error(getErrorMessage(err)); } finally { setBusy(""); } }}>Check reminders now</Button>
            </div>
          )}
        </Card>
      )}

      {tab === "backups" && <BackupsPanel settings={s} onSettings={(backup) => save("backup", { backup })} busy={busy} onRestored={async () => { await logout(); window.location.assign(`${import.meta.env.BASE_URL}login`); }} />}
    </div>
  );
}

function BackupsPanel({ settings, onSettings, busy: savingSettings, onRestored }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [cfg, setCfg] = useState(settings.backup);
  const [busy, setBusy] = useState("");
  const [restore, setRestore] = useState(null);
  const [confirm, setConfirm] = useState("");
  const load = useCallback(() => {
    api.get("/backups").then((res) => setList(res.data.data)).catch(() => setList([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (key, fn, after) => {
    setBusy(key);
    try {
      const res = await fn();
      toast.success(res.data.message);
      if (after) await after(res);
      else load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };
  const download = async (b) => {
    try {
      const res = await api.get(`/backups/${b._id}/download`, { responseType: "blob", timeout: 300000 });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = b.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} /> Automatic daily backup</label>
          <Field label="At (hour, India time)"><Input type="number" min="0" max="23" className="w-24" value={cfg.hour} onChange={(e) => setCfg({ ...cfg, hour: e.target.value })} /></Field>
          <Field label="Keep last"><Input type="number" min="1" max="365" className="w-24" value={cfg.keep} onChange={(e) => setCfg({ ...cfg, keep: e.target.value })} /></Field>
          <Button variant="secondary" icon={Save} loading={savingSettings === "backup"} onClick={() => onSettings(cfg)}>Save</Button>
        </div>
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle size={16} className="shrink-0" />
          Backups are saved on the server in <code>{settings.backupDir}</code>. On Render the server disk is wiped on every deploy unless a persistent disk is attached there, so <strong>download important backups</strong> and keep them safe. Backups contain password hashes and customer data: store them privately.</p>
      </Card>
      <Card>
        <CardHeader title="Backups" action={(
          <div className="flex gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
              <Upload size={15} /> Upload
              <input type="file" accept=".gz" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const data = new FormData();
                data.append("file", f);
                run("upload", () => api.post("/backups/upload", data, { timeout: 300000 }));
              }} />
            </label>
            <Button size="sm" icon={DatabaseBackup} loading={busy === "create"} onClick={() => run("create", () => api.post("/backups", null, { timeout: 300000 }))}>Back up now</Button>
          </div>
        )} />
        {!list ? <Spinner /> : list.length === 0 ? <EmptyState icon={DatabaseBackup} title="No backups yet" /> : (
          <ul className="divide-y divide-slate-100">
            {list.map((b) => (
              <li key={b._id} className="flex flex-col gap-2 px-5 py-3 text-sm md:flex-row md:items-center md:justify-between">
                <span className="min-w-0">
                  <span className="font-medium text-slate-900">{formatDateTime(b.createdAt)}</span> <Badge tone={{ auto: "blue", manual: "green", pre_restore: "violet", uploaded: "amber" }[b.kind]}>{b.kind.replace("_", "-")}</Badge>
                  {b.status === "failed" && <Badge tone="red">Failed</Badge>}{b.restoredAt && <Badge tone="violet">Restored {formatDateTime(b.restoredAt)}</Badge>}
                  <span className="block truncate text-xs text-slate-500">{b.fileName} · {b.totalDocs} records · {sizeText(b.size)} · {b.createdByName}{b.error ? ` · ${b.error}` : ""}{b.status === "ok" && !b.fileExists ? " · file no longer on the server" : ""}</span>
                </span>
                {b.status === "ok" && (
                  <span className="flex shrink-0 gap-1">
                    {b.fileExists && <Button size="sm" variant="ghost" icon={Download} onClick={() => download(b)}>Download</Button>}
                    {b.fileExists && <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => { setRestore(b); setConfirm(""); }}>Restore</Button>}
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label="Delete backup" onClick={() => window.confirm(`Delete backup ${b.fileName}?`) && run(`del-${b._id}`, () => api.delete(`/backups/${b._id}`))} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Modal open={Boolean(restore)} onClose={() => setRestore(null)} title="Restore this backup?"
        footer={<><Button variant="secondary" onClick={() => setRestore(null)}>Cancel</Button><Button variant="danger" loading={busy === "restore"} disabled={confirm !== restore?.fileName} onClick={() => run("restore", () => api.post(`/backups/${restore._id}/restore`, { confirm }, { timeout: 600000 }), onRestored)}>Replace all data</Button></>}>
        {restore && (
          <div className="space-y-3 text-sm">
            <p className="flex gap-2 rounded-lg bg-rose-50 p-3 text-rose-900"><AlertTriangle size={16} className="shrink-0" />All current data is replaced with the data of <strong>{formatDateTime(restore.createdAt)}</strong>. A safety backup of the current data is made first. Audit logs are kept. Everyone (including you) is logged out.</p>
            <Field label={`Type the file name to confirm: ${restore.fileName}`}><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

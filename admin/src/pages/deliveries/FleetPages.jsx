import { useCallback, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { AlertTriangle, Building, Pencil, Plus, Truck, UserRound } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { VEHICLE_TYPES, VEHICLE_STATUS, VEHICLE_DOCS, expiryState, dateInput } from "../../utils/orders.js";

function ExpiryCell({ date }) {
  const state = expiryState(date);
  if (!state) return <span className="text-slate-400">-</span>;
  const tone = { expired: "font-semibold text-rose-600", soon: "font-medium text-amber-600", ok: "text-slate-700" }[state];
  return <span className={tone}>{formatDate(date)}{state === "expired" ? " (expired)" : ""}</span>;
}

function FleetTabs() {
  const tab = ({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="mb-4 flex gap-1">
      <NavLink to="/fleet/vehicles" className={tab}>Vehicles</NavLink>
      <NavLink to="/fleet/drivers" className={tab}>Drivers</NavLink>
      <NavLink to="/fleet/transporters" className={tab}>Transporters</NavLink>
    </div>
  );
}

/** Small hook: load a list, plus a modal form to add/edit one row. */
function useMaster(endpoint) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(null); // {} = new, row = edit
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems((await api.get(endpoint, { params: { all: showAll ? "1" : undefined } })).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [endpoint, showAll]);

  useEffect(() => {
    load();
  }, [load]);

  const open = (row, initial) => {
    setEditing(row || {});
    setForm(initial);
    setFormError("");
  };
  const save = async (payload) => {
    setSaving(true);
    setFormError("");
    try {
      const res = editing?._id ? await api.patch(`${endpoint}/${editing._id}`, payload) : await api.post(endpoint, payload);
      toast.success(res.data.message);
      setEditing(null);
      load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return { items, error, load, showAll, setShowAll, editing, setEditing, form, setForm, open, save, saving, formError };
}

function FleetAlerts() {
  const [alerts, setAlerts] = useState([]);
  useEffect(() => {
    api.get("/fleet/alerts").then((res) => setAlerts(res.data.data)).catch(() => {});
  }, []);
  if (!alerts.length) return null;
  return (
    <Card className="mb-6 border-amber-200">
      <CardHeader title={`Documents expiring (${alerts.length})`} subtitle="Expired papers block dispatch. Renew them and update the date here." />
      <ul className="divide-y divide-slate-100">
        {alerts.map((a) => (
          <li key={`${a.kind}-${a.id}-${a.document}`} className="flex items-center justify-between px-5 py-2.5 text-sm">
            <span className="flex items-center gap-2">{a.kind === "vehicle" ? <Truck size={15} className="text-slate-400" /> : <UserRound size={15} className="text-slate-400" />}<strong>{a.name}</strong> · {a.document}</span>
            {a.expired ? <Badge tone="red">Expired {formatDate(a.expiry)}</Badge> : <Badge tone="amber">{a.daysLeft} day(s) left</Badge>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ═════════════════════════════ VEHICLES ═════════════════════════════

export function VehiclesPage() {
  const { can } = useAuth();
  const m = useMaster("/fleet/vehicles");
  const [transporters, setTransporters] = useState([]);
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    api.get("/fleet/transporters").then((res) => setTransporters(res.data.data)).catch(() => {});
    api.get("/branches").then((res) => setBranches(res.data.data)).catch(() => {});
  }, []);
  const set = (field) => (e) => m.setForm({ ...m.form, [field]: e.target.value });
  const openRow = (v) => m.open(v, v ? {
    number: v.number, type: v.type, capacityKg: String(v.capacityKg || ""), ownership: v.ownership, transporter: v.transporter?._id || "",
    branch: v.branch?._id || "", status: v.status, notes: v.notes || "",
    ...Object.fromEntries(Object.keys(VEHICLE_DOCS).map((k) => [k, dateInput(v[k])])),
  } : { number: "", type: "truck", capacityKg: "", ownership: "own", transporter: "", branch: "", status: "available", notes: "", insuranceExpiry: "", fitnessExpiry: "", permitExpiry: "", pucExpiry: "" });

  return (
    <div>
      <PageHeader title="Fleet" subtitle="Own and hired vehicles with their papers" actions={can("deliveries.create") && <Button icon={Plus} onClick={() => openRow(null)}>Add vehicle</Button>} />
      <FleetTabs />
      <FleetAlerts />
      <Card>
        <div className="flex justify-end border-b border-slate-100 px-5 py-2 text-sm">
          <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" checked={m.showAll} onChange={(e) => m.setShowAll(e.target.checked)} /> Show inactive</label>
        </div>
        {m.error && <div className="p-4"><ErrorBanner message={m.error} onRetry={m.load} /></div>}
        {!m.items ? <Spinner /> : m.items.length === 0 ? <EmptyState icon={Truck} title="No vehicles yet" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3 font-medium">Vehicle</th>{Object.values(VEHICLE_DOCS).map((l) => <th key={l} className="px-3 py-3 font-medium">{l}</th>)}<th className="px-3 py-3 font-medium">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.items.map((v) => (
                  <tr key={v._id}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{v.number}</p>
                      <p className="text-xs text-slate-500">{VEHICLE_TYPES[v.type]}{v.capacityKg ? ` · ${v.capacityKg} kg` : ""} · {v.ownership === "hired" ? `hired · ${v.transporter?.name || "-"}` : "own"}{v.branch ? ` · ${v.branch.name}` : ""}</p>
                    </td>
                    {Object.keys(VEHICLE_DOCS).map((k) => <td key={k} className="px-3 py-3"><ExpiryCell date={v[k]} /></td>)}
                    <td className="px-3 py-3"><StatusPill status={v.status} map={VEHICLE_STATUS} /></td>
                    <td className="px-3 py-3 text-right">{can("deliveries.create") && <Button size="sm" variant="ghost" icon={Pencil} aria-label="Edit" onClick={() => openRow(v)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal wide open={Boolean(m.editing)} onClose={() => m.setEditing(null)} title={m.editing?._id ? `Edit ${m.editing.number}` : "Add vehicle"}
        footer={<><Button variant="secondary" onClick={() => m.setEditing(null)}>Cancel</Button><Button loading={m.saving} onClick={() => m.save({ ...m.form, transporter: m.form.ownership === "hired" ? m.form.transporter : null, branch: m.form.branch || null })}>Save</Button></>}>
        <div className="space-y-3">
          {m.formError && <p className="text-sm text-rose-600">{m.formError}</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Vehicle number" required><Input value={m.form.number || ""} onChange={set("number")} placeholder="RJ14 GA 1234" /></Field>
            <Field label="Type"><Select value={m.form.type} onChange={set("type")}>{Object.entries(VEHICLE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Capacity (kg)"><Input type="number" min="0" value={m.form.capacityKg || ""} onChange={set("capacityKg")} /></Field>
            <Field label="Ownership"><Select value={m.form.ownership} onChange={set("ownership")}><option value="own">Own</option><option value="hired">Hired</option></Select></Field>
            {m.form.ownership === "hired" && (
              <Field label="Transporter" required>
                <Select value={m.form.transporter} onChange={set("transporter")}><option value="">Choose</option>{transporters.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Branch" hint="Empty = all branches"><Select value={m.form.branch} onChange={set("branch")}><option value="">All branches</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
            {Object.entries(VEHICLE_DOCS).map(([k, label]) => <Field key={k} label={`${label} valid till`}><Input type="date" value={m.form[k] || ""} onChange={set(k)} /></Field>)}
            {m.editing?._id && (
              <Field label="Status"><Select value={m.form.status} onChange={set("status")}><option value="available">Available</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive</option>{m.form.status === "on_trip" && <option value="on_trip">On a trip</option>}</Select></Field>
            )}
          </div>
          <Field label="Notes"><Textarea value={m.form.notes || ""} onChange={set("notes")} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ DRIVERS ═════════════════════════════

export function DriversPage() {
  const { can } = useAuth();
  const m = useMaster("/fleet/drivers");
  const [users, setUsers] = useState([]);
  const [transporters, setTransporters] = useState([]);
  useEffect(() => {
    if (can("users.view")) api.get("/users", { params: { status: "Active", limit: 100 } }).then((res) => setUsers(res.data.data.items)).catch(() => {});
    api.get("/fleet/transporters").then((res) => setTransporters(res.data.data)).catch(() => {});
  }, [can]);
  const set = (field) => (e) => m.setForm({ ...m.form, [field]: e.target.value });
  const openRow = (d) => m.open(d, d ? {
    name: d.name, mobile: d.mobile, licenceNumber: d.licenceNumber || "", licenceExpiry: dateInput(d.licenceExpiry), address: d.address || "",
    user: d.user?._id || "", transporter: d.transporter?._id || "", status: d.status,
  } : { name: "", mobile: "", licenceNumber: "", licenceExpiry: "", address: "", user: "", transporter: "", status: "active" });

  return (
    <div>
      <PageHeader title="Fleet" subtitle="Drivers. Link a login (role Driver) so they see only their own deliveries on their phone." actions={can("deliveries.create") && <Button icon={Plus} onClick={() => openRow(null)}>Add driver</Button>} />
      <FleetTabs />
      <Card>
        <div className="flex justify-end border-b border-slate-100 px-5 py-2 text-sm">
          <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" checked={m.showAll} onChange={(e) => m.setShowAll(e.target.checked)} /> Show inactive</label>
        </div>
        {m.error && <div className="p-4"><ErrorBanner message={m.error} onRetry={m.load} /></div>}
        {!m.items ? <Spinner /> : m.items.length === 0 ? <EmptyState icon={UserRound} title="No drivers yet" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3 font-medium">Driver</th><th className="px-3 py-3 font-medium">Licence</th><th className="px-3 py-3 font-medium">Valid till</th><th className="px-3 py-3 font-medium">ERP login</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.items.map((d) => (
                  <tr key={d._id}>
                    <td className="px-5 py-3"><p className="font-semibold text-slate-900">{d.name}{d.status === "inactive" && <Badge tone="slate">Inactive</Badge>}</p><p className="text-xs text-slate-500">{d.mobile}{d.transporter ? ` · ${d.transporter.name}` : ""}</p></td>
                    <td className="px-3 py-3">{d.licenceNumber || "-"}</td>
                    <td className="px-3 py-3"><ExpiryCell date={d.licenceExpiry} /></td>
                    <td className="px-3 py-3">{d.user ? d.user.name : <span className="text-slate-400">No login</span>}</td>
                    <td className="px-3 py-3 text-right">{can("deliveries.create") && <Button size="sm" variant="ghost" icon={Pencil} aria-label="Edit" onClick={() => openRow(d)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(m.editing)} onClose={() => m.setEditing(null)} title={m.editing?._id ? `Edit ${m.editing.name}` : "Add driver"}
        footer={<><Button variant="secondary" onClick={() => m.setEditing(null)}>Cancel</Button><Button loading={m.saving} onClick={() => m.save({ ...m.form, user: m.form.user || null, transporter: m.form.transporter || null })}>Save</Button></>}>
        <div className="space-y-3">
          {m.formError && <p className="text-sm text-rose-600">{m.formError}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" required><Input value={m.form.name || ""} onChange={set("name")} /></Field>
            <Field label="Mobile" required><Input value={m.form.mobile || ""} onChange={set("mobile")} /></Field>
            <Field label="Licence number"><Input value={m.form.licenceNumber || ""} onChange={set("licenceNumber")} /></Field>
            <Field label="Licence valid till"><Input type="date" value={m.form.licenceExpiry || ""} onChange={set("licenceExpiry")} /></Field>
            <Field label="Works for" hint="Empty = our own driver">
              <Select value={m.form.transporter || ""} onChange={set("transporter")}><option value="">Hanuman Tiles</option>{transporters.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</Select>
            </Field>
            {can("users.view") && (
              <Field label="ERP login" hint="Create the user with role Driver first">
                <Select value={m.form.user || ""} onChange={set("user")}><option value="">No login</option>{users.map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email}</option>)}</Select>
              </Field>
            )}
            {m.editing?._id && <Field label="Status"><Select value={m.form.status} onChange={set("status")}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>}
          </div>
          <Field label="Address"><Input value={m.form.address || ""} onChange={set("address")} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ TRANSPORTERS ═════════════════════════════

export function TransportersPage() {
  const { can } = useAuth();
  const m = useMaster("/fleet/transporters");
  const set = (field) => (e) => m.setForm({ ...m.form, [field]: e.target.value });
  const openRow = (t) => m.open(t, t ? {
    name: t.name, contactPerson: t.contactPerson || "", phone: t.phone || "", gstin: t.gstin || "", address: t.address || "", ratePerTrip: String(t.ratePerTrip || ""), notes: t.notes || "", isActive: t.isActive,
  } : { name: "", contactPerson: "", phone: "", gstin: "", address: "", ratePerTrip: "", notes: "", isActive: true });

  return (
    <div>
      <PageHeader title="Fleet" subtitle="Transport companies you hire trucks from" actions={can("deliveries.create") && <Button icon={Plus} onClick={() => openRow(null)}>Add transporter</Button>} />
      <FleetTabs />
      <Card>
        {m.error && <div className="p-4"><ErrorBanner message={m.error} onRetry={m.load} /></div>}
        {!m.items ? <Spinner /> : m.items.length === 0 ? <EmptyState icon={Building} title="No transporters yet" /> : (
          <ul className="divide-y divide-slate-100">
            {m.items.map((t) => (
              <li key={t._id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span>
                  <span className="font-semibold text-slate-900">{t.name}</span>
                  <span className="block text-xs text-slate-500">{[t.contactPerson, t.phone, t.gstin && `GSTIN ${t.gstin}`, t.ratePerTrip ? `${formatCurrency(t.ratePerTrip)}/trip` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                {can("deliveries.create") && <Button size="sm" variant="ghost" icon={Pencil} aria-label="Edit" onClick={() => openRow(t)} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Modal open={Boolean(m.editing)} onClose={() => m.setEditing(null)} title={m.editing?._id ? `Edit ${m.editing.name}` : "Add transporter"}
        footer={<><Button variant="secondary" onClick={() => m.setEditing(null)}>Cancel</Button><Button loading={m.saving} onClick={() => m.save({ ...m.form, isActive: m.form.isActive !== false && m.form.isActive !== "false" })}>Save</Button></>}>
        <div className="space-y-3">
          {m.formError && <p className="flex gap-2 text-sm text-rose-600"><AlertTriangle size={16} /> {m.formError}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" required><Input value={m.form.name || ""} onChange={set("name")} /></Field>
            <Field label="Contact person"><Input value={m.form.contactPerson || ""} onChange={set("contactPerson")} /></Field>
            <Field label="Phone"><Input value={m.form.phone || ""} onChange={set("phone")} /></Field>
            <Field label="GSTIN"><Input value={m.form.gstin || ""} onChange={set("gstin")} /></Field>
            <Field label="Usual rate per trip ₹"><Input type="number" min="0" value={m.form.ratePerTrip || ""} onChange={set("ratePerTrip")} /></Field>
            {m.editing?._id && <Field label="Status"><Select value={String(m.form.isActive)} onChange={set("isActive")}><option value="true">Active</option><option value="false">Inactive</option></Select></Field>}
          </div>
          <Field label="Address"><Input value={m.form.address || ""} onChange={set("address")} /></Field>
          <Field label="Notes"><Textarea value={m.form.notes || ""} onChange={set("notes")} /></Field>
        </div>
      </Modal>
    </div>
  );
}

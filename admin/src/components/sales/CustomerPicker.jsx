import { useEffect, useRef, useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import Button from "../ui/Button.jsx";
import Modal from "../ui/Modal.jsx";
import { Field, Input, Select } from "../ui/Field.jsx";
import { Badge } from "../ui/Feedback.jsx";
import { useDebounced } from "../../utils/hooks.js";
import { formatCurrency } from "../../utils/format.js";
import { CUSTOMER_TYPES, PRICE_LEVELS } from "../../utils/sales.js";

/** Search customers by mobile/name, or add a new one. value = customer from /customers/lookup */
export default function CustomerPicker({ value, onChange }) {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const search = useDebounced(q, 250);
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: "", mobile: "", type: "retail", state: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (search.trim().length < 2) {
      setResults([]);
      return;
    }
    api.get("/customers/lookup", { params: { q: search } }).then((res) => setResults(res.data.data)).catch(() => setResults([]));
  }, [search]);

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const add = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/customers", { name: form.name, mobile: form.mobile, type: form.type, billingAddress: { state: form.state } });
      const created = (await api.get("/customers/lookup", { params: { q: res.data.data.mobile } })).data.data[0];
      onChange(created);
      setAddOpen(false);
      setForm({ name: "", mobile: "", type: "retail", state: "" });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (value) {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold text-slate-900">{value.businessName || value.name}</p>
            <p className="text-slate-600">{value.mobile} · {CUSTOMER_TYPES[value.type]}</p>
          </div>
          <button type="button" onClick={() => onChange(null)} className="text-slate-400 hover:text-slate-700" aria-label="Remove customer"><X size={16} /></button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Badge tone="blue">{PRICE_LEVELS[value.priceLevel]}</Badge>
          {value.balance > 0 && <Badge tone="amber">Owes {formatCurrency(value.balance)}</Badge>}
          {value.advance > 0 && <Badge tone="green">Advance {formatCurrency(value.advance)}</Badge>}
          <Badge tone="slate">{value.creditLimit > 0 ? `Credit limit ${formatCurrency(value.creditLimit)}` : "No credit"}</Badge>
        </div>
      </div>
    );
  }

  return (
    <div className="relative" ref={box}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Customer mobile or name" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
        </div>
        {can("customers.create") && <Button variant="secondary" icon={UserPlus} aria-label="New customer" onClick={() => { setForm((f) => ({ ...f, mobile: /^\d+$/.test(q) ? q : "", name: /^\d+$/.test(q) ? "" : q })); setAddOpen(true); }} />}
      </div>
      {open && results.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {results.map((c) => (
            <li key={c._id}>
              <button type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { onChange(c); setQ(""); setOpen(false); }}>
                <span className="font-medium text-slate-900">{c.businessName || c.name}</span>
                <span className="text-xs text-slate-500">{c.mobile}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="New customer"
        footer={<><Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button><Button loading={saving} onClick={add}>Add & select</Button></>}>
        <div className="space-y-3">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile" required><Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type">
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="State" hint="For GST (IGST if another state)"><Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}

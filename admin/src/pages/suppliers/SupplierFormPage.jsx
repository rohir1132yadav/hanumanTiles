import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";

const EMPTY = {
  name: "", code: "", companyName: "", contactPerson: "", phone: "", whatsapp: "", email: "",
  address: { line1: "", line2: "", city: "", state: "", pincode: "" },
  gstin: "", pan: "", registrationNumber: "",
  bank: { accountName: "", accountNumber: "", ifsc: "", bankName: "", branchName: "", upiId: "" },
  paymentTermsDays: "30", creditLimit: "0", openingBalance: "0", rating: "0",
  agreement: { startDate: "", endDate: "", terms: "" },
  documents: [], notes: "", status: "active",
};

const dateOnly = (d) => (d ? String(d).slice(0, 10) : "");

export default function SupplierFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isEdit) return;
    api
      .get(`/suppliers/${id}`)
      .then((res) => {
        const s = res.data.data;
        setForm({
          ...EMPTY, ...s,
          address: { ...EMPTY.address, ...s.address },
          bank: { ...EMPTY.bank, ...s.bank },
          agreement: { startDate: dateOnly(s.agreement?.startDate), endDate: dateOnly(s.agreement?.endDate), terms: s.agreement?.terms || "" },
          paymentTermsDays: String(s.paymentTermsDays ?? 30), creditLimit: String(s.creditLimit ?? 0), rating: String(s.rating ?? 0),
          documents: s.documents || [],
        });
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setIn = (group, field, value) => setForm((f) => ({ ...f, [group]: { ...f[group], [field]: value } }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = {
        name: form.name, companyName: form.companyName, contactPerson: form.contactPerson, phone: form.phone,
        whatsapp: form.whatsapp, email: form.email, address: form.address, gstin: form.gstin, pan: form.pan,
        registrationNumber: form.registrationNumber, bank: form.bank, paymentTermsDays: form.paymentTermsDays,
        creditLimit: form.creditLimit, rating: form.rating, agreement: form.agreement, documents: form.documents, notes: form.notes,
      };
      const res = isEdit
        ? await api.patch(`/suppliers/${id}`, { ...body, status: form.status })
        : await api.post("/suppliers", { ...body, code: form.code || undefined, openingBalance: form.openingBalance });
      toast.success(res.data.message);
      navigate(`/suppliers/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the supplier"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <Link to={isEdit ? `/suppliers/${id}` : "/suppliers"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Back
      </Link>
      <PageHeader title={isEdit ? `Edit ${form.name}` : "Add supplier"} />

      <div className="space-y-6">
        <ErrorBanner message={error} />

        <Card>
          <CardHeader title="Basic details" />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
            <div className="md:col-span-2"><Field label="Supplier name" required><Input required value={form.name} onChange={(e) => set("name", e.target.value)} /></Field></div>
            <Field label="Code" hint={isEdit ? "Cannot be changed" : "Empty = automatic"}><Input maxLength={6} disabled={isEdit} value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} /></Field>
            <Field label="Registered company name"><Input value={form.companyName} onChange={(e) => set("companyName", e.target.value)} /></Field>
            <Field label="Contact person"><Input value={form.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} /></Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
            <Field label="WhatsApp"><Input value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
            {isEdit && (
              <Field label="Status">
                <Select value={form.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="active">Active</option><option value="inactive">Inactive</option>
                </Select>
              </Field>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Address & tax" subtitle="The state decides CGST+SGST (same state as your branch) or IGST (other state)" />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
            <div className="md:col-span-3"><Field label="Address line 1"><Input value={form.address.line1} onChange={(e) => setIn("address", "line1", e.target.value)} /></Field></div>
            <div className="md:col-span-3"><Field label="Address line 2"><Input value={form.address.line2} onChange={(e) => setIn("address", "line2", e.target.value)} /></Field></div>
            <Field label="City"><Input value={form.address.city} onChange={(e) => setIn("address", "city", e.target.value)} /></Field>
            <Field label="State"><Input value={form.address.state} onChange={(e) => setIn("address", "state", e.target.value)} placeholder="e.g. Rajasthan" /></Field>
            <Field label="PIN code"><Input value={form.address.pincode} onChange={(e) => setIn("address", "pincode", e.target.value)} /></Field>
            <Field label="GSTIN" hint="15 characters"><Input maxLength={15} value={form.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} /></Field>
            <Field label="PAN"><Input maxLength={10} value={form.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} /></Field>
            <Field label="Business registration no."><Input value={form.registrationNumber} onChange={(e) => set("registrationNumber", e.target.value)} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Bank details" subtitle="Shown to the approver when a payment is requested" />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
            <Field label="Account holder name"><Input value={form.bank.accountName} onChange={(e) => setIn("bank", "accountName", e.target.value)} /></Field>
            <Field label="Account number"><Input value={form.bank.accountNumber} onChange={(e) => setIn("bank", "accountNumber", e.target.value)} /></Field>
            <Field label="IFSC"><Input maxLength={11} value={form.bank.ifsc} onChange={(e) => setIn("bank", "ifsc", e.target.value.toUpperCase())} /></Field>
            <Field label="Bank name"><Input value={form.bank.bankName} onChange={(e) => setIn("bank", "bankName", e.target.value)} /></Field>
            <Field label="Branch"><Input value={form.bank.branchName} onChange={(e) => setIn("bank", "branchName", e.target.value)} /></Field>
            <Field label="UPI ID"><Input value={form.bank.upiId} onChange={(e) => setIn("bank", "upiId", e.target.value)} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Terms" />
          <div className="grid gap-4 px-5 py-4 md:grid-cols-4">
            <Field label="Payment terms (days)" hint="Bills fall due this many days after the bill date"><Input type="number" min="0" value={form.paymentTermsDays} onChange={(e) => set("paymentTermsDays", e.target.value)} /></Field>
            <Field label="Credit limit (₹)" hint="0 = no limit. Orders above it are flagged to the approver."><Input type="number" min="0" value={form.creditLimit} onChange={(e) => set("creditLimit", e.target.value)} /></Field>
            <Field label="Opening balance (₹)" hint={isEdit ? "Set when the supplier was added" : "What you already owe today"}><Input type="number" step="0.01" disabled={isEdit} value={form.openingBalance} onChange={(e) => set("openingBalance", e.target.value)} /></Field>
            <Field label="Rating (0-5)"><Input type="number" min="0" max="5" step="0.5" value={form.rating} onChange={(e) => set("rating", e.target.value)} /></Field>
            <Field label="Agreement from"><Input type="date" value={form.agreement.startDate} onChange={(e) => setIn("agreement", "startDate", e.target.value)} /></Field>
            <Field label="Agreement until"><Input type="date" value={form.agreement.endDate} onChange={(e) => setIn("agreement", "endDate", e.target.value)} /></Field>
            <div className="md:col-span-2"><Field label="Agreement terms"><Input value={form.agreement.terms} onChange={(e) => setIn("agreement", "terms", e.target.value)} /></Field></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Documents" subtitle="Links to agreements, GST certificate, cancelled cheque..." />
          <div className="space-y-2 px-5 py-4">
            {form.documents.map((doc, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <Input placeholder="Name" value={doc.name} onChange={(e) => set("documents", form.documents.map((d, j) => (j === i ? { ...d, name: e.target.value } : d)))} />
                <Input placeholder="https://..." value={doc.url} onChange={(e) => set("documents", form.documents.map((d, j) => (j === i ? { ...d, url: e.target.value } : d)))} />
                <Button variant="ghost" icon={Trash2} aria-label="Remove document" onClick={() => set("documents", form.documents.filter((_, j) => j !== i))} />
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => set("documents", [...form.documents, { name: "", url: "" }])}>Add document link</Button>
          </div>
        </Card>

        <Card className="p-5">
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        </Card>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Save} loading={saving}>Save supplier</Button>
        </div>
      </div>
    </form>
  );
}

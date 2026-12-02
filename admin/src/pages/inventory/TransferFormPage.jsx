import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Send, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import ProductPicker from "../../components/inventory/ProductPicker.jsx";
import LotSelect from "../../components/inventory/LotSelect.jsx";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const emptyLine = () => ({ key: Math.random().toString(36).slice(2), product: null, lot: "", lotData: null, quantity: "" });

export default function TransferFormPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [myWarehouses, setMyWarehouses] = useState([]);
  const [allWarehouses, setAllWarehouses] = useState([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([emptyLine()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/warehouses", { params: { status: "active" } }), api.get("/warehouses", { params: { all: "1" } })])
      .then(([mine, all]) => {
        setMyWarehouses(mine.data.data);
        setAllWarehouses(all.data.data);
        if (mine.data.data.length === 1) setFrom(mine.data.data[0]._id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const updateLine = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/inventory/transfers", {
        fromWarehouse: from, toWarehouse: to, reason, notes,
        lines: lines.map((l) => ({ product: l.product?._id, lot: l.lot, quantity: l.quantity })),
      });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/inventory/transfers/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not create the transfer"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <Link to="/inventory/transfers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Transfers
      </Link>
      <PageHeader title="New stock transfer" subtitle="The stock is reserved immediately, so it cannot be used for anything else while the transfer is open." />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="From (source)" required>
              <Select required value={from} onChange={(e) => { setFrom(e.target.value); setLines([emptyLine()]); }}>
                <option value="">Choose source warehouse</option>
                {myWarehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
              </Select>
            </Field>
            <Field label="To (destination)" required>
              <Select required value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Choose destination warehouse</option>
                {allWarehouses.filter((w) => w._id !== from).map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
              </Select>
            </Field>
            <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer order at Delhi showroom" /></Field>
            <Field label="Notes"><Textarea rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="What to send" subtitle="Pick the exact batch & shade. Each lot keeps its batch and shade at the destination." />
          <div className="space-y-3 px-5 py-4">
            {lines.map((line, index) => (
              <div key={line.key} className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_2fr_1fr_auto] md:items-end">
                <Field label={`Product ${index + 1}`}>
                  <ProductPicker value={line.product} onChange={(p) => updateLine(line.key, { product: p, lot: "", lotData: null })} />
                </Field>
                <Field label="Batch / shade">
                  <LotSelect productId={line.product?._id} warehouseId={from} condition="good" value={line.lot} onChange={(lotId, lot) => updateLine(line.key, { lot: lotId, lotData: lot })} />
                </Field>
                <Field label="Quantity" hint={line.lotData ? `${line.lotData.available} available` : undefined}>
                  <Input type="number" min="0" step="any" required value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
                </Field>
                <Button variant="ghost" icon={Trash2} aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((l) => l.key !== line.key))} />
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines([...lines, emptyLine()])}>Add line</Button>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} disabled={!from || !to}>Create transfer</Button>
        </div>
      </div>
    </form>
  );
}

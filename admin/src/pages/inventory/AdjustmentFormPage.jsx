import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import ProductPicker from "../../components/inventory/ProductPicker.jsx";
import LotSelect from "../../components/inventory/LotSelect.jsx";
import { formatCurrency } from "../../utils/format.js";
import { ADJUSTMENT_REASONS, ADJUSTMENT_TYPES, lotLabel } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const emptyLine = () => ({
  key: Math.random().toString(36).slice(2),
  product: null,
  mode: "new", // "new" = type batch details, "existing" = pick a lot
  lot: "",
  lotData: null,
  lotInfo: { batchNumber: "", shadeNumber: "", calibration: "", lotNumber: "", bundleNumber: "", slabNumber: "", location: "" },
  quantity: "",
  unitCost: "",
  note: "",
});

// Used for a new adjustment and for fixing one that was sent back (/:id/edit).
export default function AdjustmentFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [warehouses, setWarehouses] = useState([]);
  const [warehouse, setWarehouse] = useState("");
  const [type, setType] = useState("opening");
  const [reason, setReason] = useState(ADJUSTMENT_REASONS.opening[0]);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([emptyLine()]);
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get("/warehouses", { params: { status: "active" } });
        setWarehouses(res.data.data);
        if (isEdit) {
          const doc = (await api.get(`/inventory/adjustments/${id}`)).data.data;
          setOriginal(doc);
          setWarehouse(doc.warehouse._id);
          setType(doc.type);
          setReason(doc.reason);
          setNotes(doc.notes || "");
          setLines(doc.lines.map((l) => ({
            ...emptyLine(),
            product: { _id: l.product, name: l.productName, sku: l.sku },
            mode: l.lot ? "existing" : "new",
            lot: l.lot || "",
            lotInfo: { ...emptyLine().lotInfo, ...l.lotInfo },
            quantity: String(l.quantity),
            unitCost: l.direction === "in" ? String(l.unitCost) : "",
            note: l.note || "",
            direction: l.direction,
          })));
        } else if (res.data.data.length === 1) {
          setWarehouse(res.data.data[0]._id);
        }
      } catch (err) {
        setError(getErrorMessage(err, "Could not load the form"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isEdit]);

  const direction = ADJUSTMENT_TYPES[type]?.direction;
  const wh = warehouses.find((w) => w._id === warehouse);
  const locations = (wh?.locations || []).filter((l) => l.isActive);

  const updateLine = (key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const setLotInfo = (key, field, value) => setLines((all) => all.map((l) => (l.key === key ? { ...l, lotInfo: { ...l.lotInfo, [field]: value } } : l)));

  const changeType = (next) => {
    setType(next);
    setReason(ADJUSTMENT_REASONS[next]?.[0] || "");
    setLines([emptyLine()]);
  };

  // Approximate value shown while typing (the server calculates the real one)
  const total = useMemo(
    () => lines.reduce((sum, l) => {
      const cost = l.unitCost !== "" ? Number(l.unitCost) : l.lotData?.unitCost || 0;
      return sum + (Number(l.quantity) || 0) * cost;
    }, 0),
    [lines]
  );

  const lineDirection = (l) => direction || l.direction || "in";

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payloadLines = lines.map((l) => {
        const out = lineDirection(l) === "out";
        return {
          product: l.product?._id,
          lot: out || l.mode === "existing" ? l.lot || undefined : undefined,
          lotInfo: !out && l.mode === "new" ? l.lotInfo : undefined,
          quantity: l.quantity,
          unitCost: !out && l.unitCost !== "" ? l.unitCost : undefined,
          direction: type === "count" ? l.direction : undefined,
          note: l.note,
        };
      });
      const res = isEdit
        ? await api.patch(`/inventory/adjustments/${id}`, { reason, notes, lines: payloadLines, comment: notes })
        : await api.post("/inventory/adjustments", { warehouse, type, reason, notes, lines: payloadLines });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/inventory/adjustments/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the adjustment"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  const lotCondition = type === "write_off" ? "damaged" : type === "damage" ? "good" : undefined;

  return (
    <form onSubmit={onSubmit}>
      <Link to={isEdit ? `/inventory/adjustments/${id}` : "/inventory/adjustments"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Back
      </Link>
      <PageHeader title={isEdit ? `Fix ${original?.number}` : "New stock adjustment"} subtitle={ADJUSTMENT_TYPES[type]?.hint} />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        {isEdit && original?.approval && (
          <div className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
            Approver&apos;s comment: <strong>{[...original.approval.history].reverse().find((h) => h.action === "changes_requested")?.comment}</strong>
          </div>
        )}

        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Warehouse" required>
              <Select required disabled={isEdit} value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setLines([emptyLine()]); }}>
                <option value="">Choose a warehouse</option>
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.branch?.name})</option>)}
              </Select>
            </Field>
            <Field label="Type" required>
              <Select disabled={isEdit} value={type} onChange={(e) => changeType(e.target.value)}>
                {Object.entries(ADJUSTMENT_TYPES).filter(([k]) => k !== "count" || isEdit).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            <Field label="Reason" required>
              <Input required list="adj-reasons" value={reason} onChange={(e) => setReason(e.target.value)} />
              <datalist id="adj-reasons">{(ADJUSTMENT_REASONS[type] || []).map((r) => <option key={r} value={r} />)}</datalist>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Lines" subtitle={direction === "out" ? "Choose the exact batch & shade to take stock from" : "Enter batch and shade exactly as printed on the box"} />
          <div className="space-y-4 px-5 py-4">
            {lines.map((line, index) => {
              const out = lineDirection(line) === "out";
              return (
                <div key={line.key} className="rounded-lg border border-slate-200 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-700">Line {index + 1}{type === "count" ? ` · ${out ? "remove" : "add"}` : ""}</span>
                    {lines.length > 1 && <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-600" onClick={() => setLines(lines.filter((l) => l.key !== line.key))}>Remove</Button>}
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="md:col-span-2">
                      <Field label="Product" required>
                        <ProductPicker value={line.product} onChange={(p) => updateLine(line.key, { product: p, lot: "", lotData: null })} />
                      </Field>
                    </div>
                    <Field label="Quantity" required hint={line.lotData ? `${line.lotData.available} available` : undefined}>
                      <Input type="number" min="0" step="any" required value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
                    </Field>

                    {!out && (
                      <div className="flex gap-4 text-sm md:col-span-3">
                        <label className="flex items-center gap-2"><input type="radio" checked={line.mode === "new"} onChange={() => updateLine(line.key, { mode: "new", lot: "" })} className="accent-blue-600" /> New batch / shade</label>
                        <label className="flex items-center gap-2"><input type="radio" checked={line.mode === "existing"} onChange={() => updateLine(line.key, { mode: "existing" })} className="accent-blue-600" /> Add to an existing lot</label>
                      </div>
                    )}

                    {(out || line.mode === "existing") && (
                      <div className="md:col-span-3">
                        <Field label="Batch / shade" required>
                          <LotSelect productId={line.product?._id} warehouseId={warehouse} condition={lotCondition} value={line.lot} onChange={(lotId, lot) => updateLine(line.key, { lot: lotId, lotData: lot })} />
                        </Field>
                      </div>
                    )}

                    {!out && line.mode === "new" && (
                      <>
                        <Field label="Batch no."><Input value={line.lotInfo.batchNumber} onChange={(e) => setLotInfo(line.key, "batchNumber", e.target.value)} /></Field>
                        <Field label="Shade no."><Input value={line.lotInfo.shadeNumber} onChange={(e) => setLotInfo(line.key, "shadeNumber", e.target.value)} /></Field>
                        <Field label="Calibration / size"><Input value={line.lotInfo.calibration} onChange={(e) => setLotInfo(line.key, "calibration", e.target.value)} /></Field>
                        <Field label="Lot no." hint="Stone"><Input value={line.lotInfo.lotNumber} onChange={(e) => setLotInfo(line.key, "lotNumber", e.target.value)} /></Field>
                        <Field label="Bundle no." hint="Stone"><Input value={line.lotInfo.bundleNumber} onChange={(e) => setLotInfo(line.key, "bundleNumber", e.target.value)} /></Field>
                        <Field label="Slab no." hint="Stone"><Input value={line.lotInfo.slabNumber} onChange={(e) => setLotInfo(line.key, "slabNumber", e.target.value)} /></Field>
                        <Field label="Rack / bin">
                          {locations.length ? (
                            <Select value={line.lotInfo.location} onChange={(e) => setLotInfo(line.key, "location", e.target.value)}>
                              <option value="">No specific location</option>
                              {locations.map((l) => <option key={l.code} value={l.code}>{l.code}{l.description ? ` - ${l.description}` : ""}</option>)}
                            </Select>
                          ) : (
                            <Input value={line.lotInfo.location} onChange={(e) => setLotInfo(line.key, "location", e.target.value)} placeholder="Optional" />
                          )}
                        </Field>
                      </>
                    )}

                    {!out && (
                      <Field label="Unit cost (₹)" hint="Empty = purchase price from the product">
                        <Input type="number" min="0" step="0.01" value={line.unitCost} onChange={(e) => updateLine(line.key, { unitCost: e.target.value })} />
                      </Field>
                    )}
                    <div className={out ? "md:col-span-3" : "md:col-span-2"}>
                      <Field label="Line note"><Input value={line.note} onChange={(e) => updateLine(line.key, { note: e.target.value })} /></Field>
                    </div>
                  </div>
                  {line.lotData && <p className="mt-2 text-xs text-slate-500">Selected: {lotLabel(line.lotData)}</p>}
                </div>
              );
            })}
            {type !== "count" && (
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLines([...lines, emptyLine()])}>Add line</Button>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <Field label="Notes for the approver"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </Card>

        <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          <span className="text-sm text-slate-600">Approx. value: <strong className="tabular text-slate-900">{formatCurrency(total)}</strong></span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" icon={Save} loading={saving} disabled={!warehouse}>{isEdit ? "Resubmit" : "Submit"}</Button>
          </div>
        </div>
      </div>
    </form>
  );
}

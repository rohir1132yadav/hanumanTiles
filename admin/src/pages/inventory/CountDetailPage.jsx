import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Ban, Eye, EyeOff, Plus, Save, Send, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import ProductPicker from "../../components/inventory/ProductPicker.jsx";
import { formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

export default function CountDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const [doc, setDoc] = useState(null);
  const [counted, setCounted] = useState({});
  const [showSystem, setShowSystem] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [found, setFound] = useState({ product: null, batchNumber: "", shadeNumber: "", location: "", countedQty: "" });

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/inventory/counts/${id}`);
      setDoc(res.data.data);
      setCounted(Object.fromEntries(res.data.data.lines.map((l) => [l._id, l.countedQty === null ? "" : String(l.countedQty)])));
    } catch (err) {
      setError(getErrorMessage(err, "Could not load stock count"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const editable = doc?.status === "in_progress" && can("inventory.adjust");
  const progress = useMemo(() => Object.values(counted).filter((v) => v !== "").length, [counted]);

  const save = async (extra = {}) => {
    const lines = Object.entries(counted).map(([lineId, value]) => ({ lineId, countedQty: value === "" ? null : value }));
    const res = await api.patch(`/inventory/counts/${id}`, { lines, ...extra });
    return res;
  };

  const run = async (key, fn, after) => {
    setBusy(key);
    try {
      const res = await fn();
      toast.success(res.data.message);
      after?.(res);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!doc) return <Spinner />;

  return (
    <div>
      <Link to="/inventory/counts" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Stock counts
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{doc.number}</h1>
            <DocStatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {doc.warehouse?.name}{doc.filters?.location ? ` · rack ${doc.filters.location}` : ""} · started by {doc.createdByName} · {formatDateTime(doc.createdAt)}
          </p>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Save} loading={busy === "save"} onClick={() => run("save", () => save())}>Save progress</Button>
            <Button icon={Send} loading={busy === "submit"} onClick={() => run("submit", async () => { await save(); return api.post(`/inventory/counts/${id}/submit`); }, () => notifyApprovalsChanged())}>Submit count</Button>
            <Button variant="ghost" icon={Ban} loading={busy === "cancel"} onClick={() => run("cancel", () => api.post(`/inventory/counts/${id}/cancel`))}>Cancel</Button>
          </div>
        )}
      </div>

      {doc.status === "submitted" && (
        <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Submitted {formatDateTime(doc.submittedAt)} by {doc.submittedByName}.{" "}
          {doc.adjustment ? <>Differences went into correction <Link to={`/inventory/adjustments/${doc.adjustment._id}`} className="font-medium underline">{doc.adjustment.number}</Link> ({doc.adjustment.status.replace("_", " ")}).</> : "Everything matched the system."}
        </div>
      )}

      <Card>
        <CardHeader
          title={`Count sheet · ${progress} of ${doc.lines.length} counted`}
          subtitle="Count each batch & shade separately. Leave blank until counted."
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" icon={showSystem ? EyeOff : Eye} onClick={() => setShowSystem((v) => !v)}>{showSystem ? "Hide" : "Show"} system qty</Button>
              {editable && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAddOpen(true)}>Add found item</Button>}
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Product</th>
                <th className="px-5 py-2 font-medium">Batch / shade / location</th>
                {showSystem && <th className="px-5 py-2 text-right font-medium">System</th>}
                <th className="px-5 py-2 text-right font-medium">Counted</th>
                {showSystem && <th className="px-5 py-2 text-right font-medium">Difference</th>}
                {editable && <th className="w-10 px-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doc.lines.map((l) => {
                const value = counted[l._id] ?? "";
                const diff = value === "" ? null : Math.round((Number(value) - l.systemQty) * 1000) / 1000;
                return (
                  <tr key={l._id} className={diff ? "bg-amber-50/50" : ""}>
                    <td className="px-5 py-2"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}{!l.lot ? " · found item" : ""}</p></td>
                    <td className="px-5 py-2 text-slate-600">{lotLabel(l.lotInfo)}</td>
                    {showSystem && <td className="tabular px-5 py-2 text-right text-slate-500">{formatQty(l.systemQty, l.unit)}</td>}
                    <td className="px-5 py-2 text-right">
                      {editable ? (
                        <Input type="number" min="0" step="any" className="ml-auto w-28 text-right" value={value} onChange={(e) => setCounted((c) => ({ ...c, [l._id]: e.target.value }))} aria-label={`Counted ${l.productName}`} />
                      ) : (
                        <span className="tabular">{l.countedQty === null ? "-" : formatQty(l.countedQty, l.unit)}</span>
                      )}
                    </td>
                    {showSystem && <td className={`tabular px-5 py-2 text-right font-medium ${diff > 0 ? "text-emerald-700" : diff < 0 ? "text-rose-600" : "text-slate-400"}`}>{diff === null ? "-" : diff > 0 ? `+${diff}` : diff}</td>}
                    {editable && (
                      <td className="px-2">
                        {!l.lot && <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove found item" onClick={() => run("remove", () => save({ removeLineIds: [l._id] }))} />}
                      </td>
                    )}
                  </tr>
                );
              })}
              {doc.lines.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-500">The system shows no stock here. Use “Add found item” for anything on the shelves.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add an item the system did not list"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              loading={busy === "add"}
              disabled={!found.product || found.countedQty === ""}
              onClick={() =>
                run("add", () => save({ addLines: [{ product: found.product._id, countedQty: found.countedQty, lotInfo: { batchNumber: found.batchNumber, shadeNumber: found.shadeNumber, location: found.location } }] }), () => {
                  setAddOpen(false);
                  setFound({ product: null, batchNumber: "", shadeNumber: "", location: "", countedQty: "" });
                })
              }
            >
              Add
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Product"><ProductPicker value={found.product} onChange={(p) => setFound({ ...found, product: p })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Batch no."><Input value={found.batchNumber} onChange={(e) => setFound({ ...found, batchNumber: e.target.value })} /></Field>
            <Field label="Shade no."><Input value={found.shadeNumber} onChange={(e) => setFound({ ...found, shadeNumber: e.target.value })} /></Field>
            <Field label="Rack / bin"><Input value={found.location} onChange={(e) => setFound({ ...found, location: e.target.value.toUpperCase() })} /></Field>
            <Field label="Counted quantity"><Input type="number" min="0" step="any" value={found.countedQty} onChange={(e) => setFound({ ...found, countedQty: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}

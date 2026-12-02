import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Ban, Check, PackageCheck, Truck } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { formatCurrency, formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const STEPS = [
  { key: "created", label: "Created & reserved" },
  { key: "approved", label: "Approved" },
  { key: "in_transit", label: "Dispatched" },
  { key: "received", label: "Received" },
];
const ORDER = { pending_approval: 0, changes_requested: 0, approved: 1, in_transit: 2, received: 3 };

export default function TransferDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // "dispatch" | "receive" | "cancel"
  const [dispatch, setDispatch] = useState({ vehicleNumber: "", driverName: "", driverPhone: "", notes: "" });
  const [receipt, setReceipt] = useState({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/inventory/transfers/${id}`);
      setDoc(res.data.data);
      setReceipt(Object.fromEntries(res.data.data.lines.map((l) => [l._id, { receivedQty: String(l.quantity), damagedQty: "0", location: "" }])));
    } catch (err) {
      setError(getErrorMessage(err, "Could not load transfer"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!doc) return <Spinner />;

  const step = ORDER[doc.status] ?? -1;
  const closed = ["rejected", "cancelled"].includes(doc.status);
  const canCancel = can("inventory.transfer") && ["pending_approval", "changes_requested", "approved"].includes(doc.status) && (String(doc.createdBy) === String(user._id) || user.isSuperAdmin || doc.canDispatch);
  const toLocations = (doc.toWarehouse?.locations || []).filter((l) => l.isActive);
  const setLineReceipt = (lineId, patch) => setReceipt((r) => ({ ...r, [lineId]: { ...r[lineId], ...patch } }));

  return (
    <div>
      <Link to="/inventory/transfers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Transfers
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{doc.number}</h1>
            <DocStatusBadge status={doc.status} />
            {doc.hasDiscrepancy && <Badge tone="red">Short / damaged on arrival</Badge>}
          </div>
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-500">
            {doc.fromWarehouse?.name} ({doc.fromBranch?.name}) <ArrowRight size={14} /> {doc.toWarehouse?.name} ({doc.toBranch?.name})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {doc.canDispatch && can("inventory.transfer") && <Button icon={Truck} onClick={() => setDialog("dispatch")}>Dispatch</Button>}
          {doc.canReceive && can("inventory.transfer") && <Button icon={PackageCheck} onClick={() => setDialog("receive")}>Receive</Button>}
          {canCancel && <Button variant="secondary" icon={Ban} onClick={() => setDialog("cancel")}>Cancel</Button>}
        </div>
      </div>

      {!closed && (
        <Card className="mb-6 p-5">
          <ol className="grid gap-3 sm:grid-cols-4">
            {STEPS.map((s, i) => {
              const done = step >= i;
              return (
                <li key={s.key} className="flex items-center gap-2 text-sm">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full ${done ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500"}`}>
                    {done ? <Check size={14} /> : i + 1}
                  </span>
                  <span className={done ? "font-medium text-slate-900" : "text-slate-500"}>{s.label}</span>
                </li>
              );
            })}
          </ol>
          {doc.status === "pending_approval" && doc.approval && (
            <p className="mt-3 text-sm text-slate-600">Waiting for approval: <Link to={`/approvals/${doc.approval._id}`} className="text-blue-600 hover:underline">{doc.approval.requestNumber}</Link></p>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" subtitle={`Value ${formatCurrency(doc.totalValue)}`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Product</th>
                  <th className="px-5 py-2 font-medium">Batch / shade</th>
                  <th className="px-5 py-2 text-right font-medium">Sent</th>
                  <th className="px-5 py-2 text-right font-medium">Received</th>
                  <th className="px-5 py-2 text-right font-medium">Damaged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doc.lines.map((l) => {
                  const short = l.receivedQty !== null && l.receivedQty + (l.damagedQty || 0) < l.quantity;
                  return (
                    <tr key={l._id}>
                      <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                      <td className="px-5 py-2.5 text-slate-600">{lotLabel(l.lotInfo)}</td>
                      <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                      <td className={`tabular px-5 py-2.5 text-right ${short ? "font-semibold text-rose-600" : ""}`}>{l.receivedQty === null ? "-" : formatQty(l.receivedQty, l.unit)}</td>
                      <td className="tabular px-5 py-2.5 text-right text-rose-600">{l.damagedQty ? formatQty(l.damagedQty, l.unit) : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">Created by</dt><dd className="text-slate-900">{doc.createdByName} · {formatDateTime(doc.createdAt)}</dd></div>
            {doc.reason && <div><dt className="text-slate-500">Reason</dt><dd className="text-slate-900">{doc.reason}</dd></div>}
            {doc.dispatch?.at && (
              <div>
                <dt className="text-slate-500">Dispatched</dt>
                <dd className="text-slate-900">{doc.dispatch.byName} · {formatDateTime(doc.dispatch.at)}</dd>
                {(doc.dispatch.vehicleNumber || doc.dispatch.driverName) && (
                  <dd className="text-slate-600">Vehicle {doc.dispatch.vehicleNumber || "-"} · {doc.dispatch.driverName || "-"} {doc.dispatch.driverPhone}</dd>
                )}
                {doc.dispatch.notes && <dd className="text-slate-600">{doc.dispatch.notes}</dd>}
              </div>
            )}
            {doc.receipt?.at && (
              <div>
                <dt className="text-slate-500">Received</dt>
                <dd className="text-slate-900">{doc.receipt.byName} · {formatDateTime(doc.receipt.at)}</dd>
                {doc.receipt.notes && <dd className="text-slate-600">{doc.receipt.notes}</dd>}
              </div>
            )}
            {doc.cancelledReason && <div><dt className="text-slate-500">Cancelled because</dt><dd className="text-slate-900">{doc.cancelledReason}</dd></div>}
          </dl>
        </Card>
      </div>

      <Modal
        open={dialog === "dispatch"}
        onClose={() => setDialog(null)}
        title={`Dispatch ${doc.number}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button icon={Truck} loading={busy} onClick={() => run(() => api.post(`/inventory/transfers/${id}/dispatch`, dispatch))}>Confirm dispatch</Button></>}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Confirm the goods have left {doc.fromWarehouse?.name}. Stock will be removed from it now.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle number"><Input value={dispatch.vehicleNumber} onChange={(e) => setDispatch({ ...dispatch, vehicleNumber: e.target.value.toUpperCase() })} /></Field>
            <Field label="Driver name"><Input value={dispatch.driverName} onChange={(e) => setDispatch({ ...dispatch, driverName: e.target.value })} /></Field>
            <Field label="Driver phone"><Input value={dispatch.driverPhone} onChange={(e) => setDispatch({ ...dispatch, driverPhone: e.target.value })} /></Field>
          </div>
          <Field label="Notes"><Textarea value={dispatch.notes} onChange={(e) => setDispatch({ ...dispatch, notes: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={dialog === "receive"}
        onClose={() => setDialog(null)}
        wide
        title={`Receive ${doc.number}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button icon={PackageCheck} loading={busy} onClick={() => run(() => api.post(`/inventory/transfers/${id}/receive`, { notes: receiveNotes, lines: Object.entries(receipt).map(([lineId, r]) => ({ lineId, ...r })) }))}>Confirm receipt</Button></>}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Count what actually arrived. Anything not entered as received or damaged is recorded as missing.</p>
          {doc.lines.map((l) => {
            const r = receipt[l._id] || {};
            const missing = l.quantity - (Number(r.receivedQty) || 0) - (Number(r.damagedQty) || 0);
            return (
              <div key={l._id} className="rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium text-slate-900">{l.productName} <span className="font-normal text-slate-500">· {lotLabel(l.lotInfo)} · sent {formatQty(l.quantity, l.unit)}</span></p>
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  <Field label="Received in good condition"><Input type="number" min="0" step="any" value={r.receivedQty} onChange={(e) => setLineReceipt(l._id, { receivedQty: e.target.value })} /></Field>
                  <Field label="Arrived damaged"><Input type="number" min="0" step="any" value={r.damagedQty} onChange={(e) => setLineReceipt(l._id, { damagedQty: e.target.value })} /></Field>
                  <Field label="Put in rack / bin">
                    {toLocations.length ? (
                      <Select value={r.location} onChange={(e) => setLineReceipt(l._id, { location: e.target.value })}>
                        <option value="">No specific location</option>
                        {toLocations.map((loc) => <option key={loc.code} value={loc.code}>{loc.code}</option>)}
                      </Select>
                    ) : (
                      <Input value={r.location} onChange={(e) => setLineReceipt(l._id, { location: e.target.value })} placeholder="Optional" />
                    )}
                  </Field>
                </div>
                {missing > 0 && <p className="mt-1 text-xs font-medium text-rose-600">{formatQty(missing, l.unit)} missing</p>}
                {missing < 0 && <p className="mt-1 text-xs font-medium text-rose-600">More than was sent</p>}
              </div>
            );
          })}
          <Field label="Notes"><Textarea value={receiveNotes} onChange={(e) => setReceiveNotes(e.target.value)} placeholder="e.g. 2 boxes broken in the truck" /></Field>
        </div>
      </Modal>

      <Modal
        open={dialog === "cancel"}
        onClose={() => setDialog(null)}
        title={`Cancel ${doc.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Keep it</Button><Button variant="danger" loading={busy} onClick={() => run(() => api.post(`/inventory/transfers/${id}/cancel`, { reason: cancelReason }))}>Cancel transfer</Button></>}
      >
        <div className="space-y-3 text-sm text-slate-600">
          <p>The reserved stock will be released and can be used again.</p>
          <Field label="Reason"><Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

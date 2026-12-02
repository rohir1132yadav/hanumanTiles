import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClipboardCheck, Plus } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { timeAgo } from "../../utils/format.js";

export default function CountsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [startOpen, setStartOpen] = useState(false);
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ warehouse: "", category: "", location: "", notes: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/inventory/counts", { params: { page } });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load stock counts"));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const openStart = async () => {
    setStartOpen(true);
    try {
      const [w, c] = await Promise.all([api.get("/warehouses", { params: { status: "active" } }), api.get("/categories")]);
      setWarehouses(w.data.data);
      setCategories(c.data.data);
      if (w.data.data.length === 1) setForm((f) => ({ ...f, warehouse: w.data.data[0]._id }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      const res = await api.post("/inventory/counts", form);
      toast.success(res.data.message);
      navigate(`/inventory/counts/${res.data.data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const selected = warehouses.find((w) => w._id === form.warehouse);

  return (
    <div>
      <PageHeader
        title="Physical stock counts"
        subtitle="Count what is really on the shelves. Differences become a correction that follows the approval rules."
        actions={can("inventory.adjust") && <Button icon={Plus} onClick={openStart}>Start a count</Button>}
      />
      <Card>
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}
        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No stock counts yet" message="Regular counts catch breakage, theft and data-entry mistakes early." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Count</th>
                  <th className="px-5 py-3 font-medium">Warehouse</th>
                  <th className="px-5 py-3 text-right font-medium">Progress</th>
                  <th className="px-5 py-3 font-medium">Correction</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((c) => (
                  <tr key={c._id} className="cursor-pointer hover:bg-slate-50/60" onClick={() => navigate(`/inventory/counts/${c._id}`)}>
                    <td className="px-5 py-3"><p className="font-medium text-slate-900">{c.number}</p><p className="text-xs text-slate-500">{c.createdByName} · {timeAgo(c.createdAt)}</p></td>
                    <td className="px-5 py-3 text-slate-600">{c.warehouse?.name}{c.filters?.location ? ` · ${c.filters.location}` : ""}</td>
                    <td className="tabular px-5 py-3 text-right">{c.countedCount} / {c.lineCount}</td>
                    <td className="px-5 py-3 text-slate-600">{c.adjustment ? c.adjustment.number : c.status === "submitted" ? "No differences" : "-"}</td>
                    <td className="px-5 py-3"><DocStatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>

      <Modal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title="Start a stock count"
        footer={<><Button variant="secondary" onClick={() => setStartOpen(false)}>Cancel</Button><Button loading={busy} disabled={!form.warehouse} onClick={start}>Start</Button></>}
      >
        <div className="space-y-4">
          <Field label="Warehouse" required>
            <Select value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value, location: "" })}>
              <option value="">Choose a warehouse</option>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Only this category" hint="Optional">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">All categories</option>
                {categories.map((c) => <option key={c._id} value={c._id}>{c.parentName ? `${c.parentName} › ` : ""}{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Only this rack / bin" hint="Optional">
              {selected?.locations?.length ? (
                <Select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}>
                  <option value="">All locations</option>
                  {selected.locations.map((l) => <option key={l.code} value={l.code}>{l.code}</option>)}
                </Select>
              ) : (
                <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              )}
            </Field>
          </div>
          <Field label="Notes"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

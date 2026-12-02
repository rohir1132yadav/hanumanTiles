import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Clock, Copy, ImageOff, Pencil, RotateCcw, Trash2, XCircle } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { ProductStatusBadge } from "../../components/StatusBadge.jsx";
import DiffTable from "../../components/DiffTable.jsx";
import { formatCurrency, formatDateTime } from "../../utils/format.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import { formatQty, lotLabel } from "../../utils/lots.js";

const UNIT_LABEL = { piece: "piece", box: "box", sqft: "sq ft", sqm: "sq m", slab: "slab", kg: "kg", tonne: "tonne", set: "set", carton: "carton" };

const REVISION_TEXT = {
  created: "Created",
  approved: "Approved and activated",
  updated: "Changes applied",
  revised: "Revised",
  rejected: "Rejected",
  change_rejected: "Requested change rejected",
  deleted: "Deleted (archived)",
  restored: "Restored",
  imported: "Imported from website",
};

// Stock of this product per warehouse, batch and shade
function ProductStock({ productId }) {
  const [lots, setLots] = useState(null);
  useEffect(() => {
    api.get("/inventory/lots", { params: { product: productId, limit: 100 } }).then((res) => setLots(res.data.data.items)).catch(() => setLots([]));
  }, [productId]);

  const good = (lots || []).filter((l) => l.condition === "good");
  const available = good.reduce((s, l) => s + l.available, 0);
  const unit = lots?.[0]?.unit;

  return (
    <Card>
      <CardHeader
        title="Stock"
        subtitle={lots ? `${formatQty(available, unit)} available in ${new Set(good.map((l) => l.warehouse?._id)).size} warehouse(s)` : "Loading..."}
        action={<Link to="/inventory" className="text-sm font-medium text-blue-600 hover:underline">Inventory →</Link>}
      />
      {lots && lots.length === 0 ? (
        <EmptyState title="No stock" message="Add opening stock from Inventory → Adjustments." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {(lots || []).map((l) => (
            <li key={l._id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{l.warehouse?.name}</span>
                <span className="block text-xs text-slate-500">{lotLabel(l)}</span>
              </span>
              <span className="tabular shrink-0 text-right">
                <span className={l.condition === "damaged" ? "text-rose-600" : "font-semibold text-slate-900"}>{formatQty(l.available, l.unit)}</span>
                {l.reserved > 0 && <span className="block text-xs text-slate-500">{formatQty(l.reserved, l.unit)} reserved</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Label/value list that skips empty values
function Facts({ items }) {
  const shown = items.filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (!shown.length) return <p className="text-sm text-slate-500">Nothing entered.</p>;
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt className="text-slate-500">{label}</dt>
          <dd className="font-medium text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ApprovalBanner({ product, approval, onCancel, cancelling }) {
  const { user } = useAuth();
  if (approval && ["pending", "changes_requested"].includes(approval.status)) {
    const pending = approval.status === "pending";
    const lastAsk = [...approval.history].reverse().find((h) => h.action === "changes_requested");
    const mine = String(approval.submittedBy) === String(user._id) || user.isSuperAdmin;
    return (
      <div className={`flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${pending ? "border-amber-200 bg-amber-50 text-amber-900" : "border-violet-200 bg-violet-50 text-violet-900"}`}>
        <div className="flex gap-2">
          {pending ? <Clock size={18} className="mt-0.5 shrink-0" /> : <AlertCircle size={18} className="mt-0.5 shrink-0" />}
          <div>
            <p className="font-medium">
              {pending ? "Waiting for approval" : "The approver asked for changes"} ·{" "}
              <Link to={`/approvals/${approval._id}`} className="underline">{approval.requestNumber}</Link>
            </p>
            <p>{pending ? approval.title : lastAsk?.comment ? `"${lastAsk.comment}" — ${lastAsk.byName}` : approval.title}</p>
            {pending && product.pendingAction === "update" && <p className="text-xs">The values below are still the current live values.</p>}
          </div>
        </div>
        <div className="flex gap-2">
          {!pending && <Link to={`/products/${product._id}/edit`} className="inline-flex h-8 items-center rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700">Edit & resubmit</Link>}
          {mine && <Button size="sm" variant="secondary" loading={cancelling} onClick={onCancel}>Cancel request</Button>}
        </div>
      </div>
    );
  }
  if (product.status === "rejected") {
    const rejection = product.revisions.find((r) => r.kind === "rejected");
    return (
      <div className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
        <XCircle size={18} className="mt-0.5 shrink-0" />
        <p>
          This product was rejected{rejection?.byName ? ` by ${rejection.byName}` : ""}{rejection?.note ? `: "${rejection.note}"` : "."} You can edit it and submit it again.
        </p>
      </div>
    );
  }
  return null;
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const [imageIndex, setImageIndex] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [openRevision, setOpenRevision] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await api.get(`/products/${id}`);
      setProduct(res.data.data);
      setImageIndex(0);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the product"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, fn) => {
    setBusy(key);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDeleteOpen(false);
      setReason("");
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!product) return <Spinner />;

  const approval = product.approval;
  const openRequest = approval && ["pending", "changes_requested"].includes(approval.status) ? approval : null;
  const deleted = Boolean(product.deletedAt);
  const editable = !deleted && can("products.edit") && product.status !== "pending_approval" && openRequest?.status !== "pending";
  const pr = product.pricing || {};
  const unit = UNIT_LABEL[pr.priceUnit] || pr.priceUnit;
  const money = (v) => (v === null || v === undefined ? null : `${formatCurrency(v)} / ${unit}`);
  const images = product.images || [];
  const t = product.tileSpecs || {};
  const s = product.stoneSpecs || {};
  const sa = product.sanitarySpecs || {};

  return (
    <div>
      <Link to="/products" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Products
      </Link>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{product.name}</h1>
            <ProductStatusBadge status={product.status} pendingAction={product.pendingAction} />
            {product.isFeatured && <Badge tone="blue">Featured</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            SKU {product.sku} · {product.category?.name} · {product.brand?.name} · revision {product.revision}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/products/${id}/edit`)}>Edit</Button>}
          {!deleted && can("products.create") && <Button variant="secondary" icon={Copy} onClick={() => navigate(`/products/new?variantOf=${product.variantOf?._id || id}`)}>Add variant</Button>}
          {!deleted && can("products.delete") && !openRequest && product.status !== "pending_approval" && (
            <Button variant="secondary" icon={Trash2} className="text-rose-600" onClick={() => setDeleteOpen(true)}>Delete</Button>
          )}
          {deleted && user.isSuperAdmin && (
            <Button icon={RotateCcw} loading={busy === "restore"} onClick={() => run("restore", () => api.post(`/products/${id}/restore`))}>Restore</Button>
          )}
        </div>
      </div>

      <div className="mb-6">
        <ApprovalBanner
          product={product}
          approval={openRequest}
          cancelling={busy === "cancel"}
          onCancel={() => run("cancel", () => api.post(`/approvals/${openRequest._id}/cancel`))}
        />
        {deleted && <ErrorBanner message={`This product was deleted on ${formatDateTime(product.deletedAt)}. It is hidden everywhere but kept for history.`} />}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card className="p-3">
            {images.length ? (
              <>
                <img src={images[imageIndex]?.url} alt={product.name} className="aspect-square w-full rounded-lg object-cover" />
                {images.length > 1 && (
                  <div className="mt-2 grid grid-cols-5 gap-2">
                    {images.map((img, i) => (
                      <button key={img.url} type="button" onClick={() => setImageIndex(i)} className={`overflow-hidden rounded-md border-2 ${i === imageIndex ? "border-blue-500" : "border-transparent"}`}>
                        <img src={img.url} alt="" className="aspect-square w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex aspect-square flex-col items-center justify-center rounded-lg bg-slate-100 text-slate-400"><ImageOff size={32} /><span className="mt-2 text-sm">No photos</span></div>
            )}
          </Card>

          <Card>
            <CardHeader title="Pricing" subtitle={`GST ${pr.taxRate ?? 0}% · max discount ${pr.discountPercent ?? 0}%`} />
            <div className="px-5 py-4">
              <Facts
                items={[
                  ["Retail price", money(pr.retailPrice)],
                  ["MRP", money(pr.mrp)],
                  ["Wholesale price", money(pr.wholesalePrice)],
                  ["Dealer price", money(pr.dealerPrice)],
                  ["Purchase price", money(pr.purchasePrice)],
                  ["Minimum selling price", money(pr.minSellingPrice)],
                  ["Profit margin", product.margin === null ? null : `${product.margin}%`],
                ]}
              />
            </div>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Details" />
            <div className="px-5 py-4">
              <Facts
                items={[
                  ["Category", product.category?.name],
                  ["Brand", product.brand?.name],
                  ["Barcode", product.barcode],
                  ["HSN code", product.hsnCode],
                  ["Model number", product.modelNumber],
                  ["Collection", product.collectionName],
                  ["Manufacturer", product.manufacturer],
                  ["Country of origin", product.countryOfOrigin],
                  ["Supplier", product.supplierName],
                  ["Units (stock / sale / purchase)", `${UNIT_LABEL[product.units?.base]} / ${UNIT_LABEL[product.units?.sale]} / ${UNIT_LABEL[product.units?.purchase]}`],
                  ["On website", product.showOnWebsite ? "Yes (when active)" : "No"],
                  ["Variant of", product.variantOf ? product.variantOf.name : null],
                  ["Created by", product.createdBy?.name],
                  ["Approved by", product.approvedBy ? `${product.approvedBy.name} · ${formatDateTime(product.approvedAt)}` : null],
                ]}
              />
              {product.description && <p className="mt-4 whitespace-pre-line text-sm text-slate-700">{product.description}</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Specifications" />
            <div className="space-y-4 px-5 py-4">
              {product.productType === "tile" && (
                <Facts
                  items={[
                    ["Size", t.size ? `${t.size} mm` : null], ["Thickness", t.thicknessMm ? `${t.thicknessMm} mm` : null],
                    ["Finish", t.finish], ["Surface", t.surfaceType], ["Colour", t.color], ["Design", t.design], ["Pattern", t.pattern],
                    ["Grade", t.grade], ["Edge", t.edgeType], ["Tiles per box", t.piecesPerBox],
                    ["Coverage per box", t.sqftPerBox ? `${t.sqftPerBox} sq ft (${t.sqmPerBox} sq m)` : null],
                    ["Weight per box", t.weightPerBoxKg ? `${t.weightPerBoxKg} kg` : null], ["Boxes per pallet", t.boxesPerPallet],
                  ]}
                />
              )}
              {product.productType === "stone" && (
                <Facts
                  items={[
                    ["Stone type", s.stoneType], ["Origin", s.origin], ["Colour", s.color], ["Surface finish", s.surfaceFinish], ["Grade", s.grade],
                    ["Standard slab", s.slabLengthMm && s.slabWidthMm ? `${s.slabLengthMm} x ${s.slabWidthMm} mm` : null],
                    ["Thickness", s.thicknessMm ? `${s.thicknessMm} mm` : null],
                    ["Price per sq ft", s.pricePerSqft ? formatCurrency(s.pricePerSqft) : null], ["Price per sq m", s.pricePerSqm ? formatCurrency(s.pricePerSqm) : null],
                  ]}
                />
              )}
              {product.productType === "sanitary" && (
                <Facts
                  items={[
                    ["Product type", sa.productType], ["Material", sa.material], ["Colour", sa.color], ["Installation", sa.installationType],
                    ["Dimensions", sa.dimensions], ["Flushing system", sa.flushingSystem], ["Water consumption", sa.waterConsumption],
                    ["Warranty", sa.warrantyYears ? `${sa.warrantyYears} year(s)` : null], ["Included accessories", sa.includedAccessories],
                  ]}
                />
              )}
              {product.specifications?.length > 0 && <Facts items={product.specifications.map((x) => [x.key, x.value])} />}
              {product.videos?.length > 0 && (
                <div className="text-sm">
                  <p className="text-slate-500">Videos</p>
                  {product.videos.map((v) => <a key={v} href={v} target="_blank" rel="noreferrer" className="block truncate text-blue-600 hover:underline">{v}</a>)}
                </div>
              )}
              <Facts
                items={[
                  ["Minimum stock level", product.stockSettings?.minLevel], ["Maximum stock level", product.stockSettings?.maxLevel],
                  ["Default location", product.stockSettings?.defaultLocation], ["Default rack", product.stockSettings?.defaultRack],
                ]}
              />
            </div>
          </Card>

          {can("inventory.view") && !deleted && <ProductStock productId={product._id} unitFallback={product.units?.base} />}

          <Card>
            <CardHeader title="Variants" subtitle="The same design in other sizes or finishes. Each has its own SKU and stock." />
            {product.variants.length === 0 ? (
              <EmptyState title="No variants" message="Use 'Add variant' to create another size or finish of this design." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {product.variants.map((v) => (
                  <li key={v._id}>
                    <Link to={`/products/${v._id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-900">{v.name} {v.isMain && <Badge tone="blue">Main</Badge>}</span>
                        <span className="text-xs text-slate-500">{v.sku}{v.tileSpecs?.size ? ` · ${v.tileSpecs.size}` : ""}{v.tileSpecs?.finish ? ` · ${v.tileSpecs.finish}` : ""}</span>
                      </span>
                      <ProductStatusBadge status={v.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Price history" subtitle="Every price this product has had" />
            {product.priceHistory.length === 0 ? (
              <EmptyState title="No price history yet" message="It starts when the product is approved." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2 font-medium">From</th>
                      <th className="px-5 py-2 text-right font-medium">Retail</th>
                      <th className="px-5 py-2 text-right font-medium">MRP</th>
                      <th className="px-5 py-2 text-right font-medium">Purchase</th>
                      <th className="px-5 py-2 font-medium">Changed / approved by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {product.priceHistory.map((h) => (
                      <tr key={h._id}>
                        <td className="px-5 py-2 text-slate-600">{formatDateTime(h.effectiveFrom)}</td>
                        <td className="tabular px-5 py-2 text-right font-medium">{h.pricing?.retailPrice !== null ? formatCurrency(h.pricing?.retailPrice) : "-"}</td>
                        <td className="tabular px-5 py-2 text-right">{h.pricing?.mrp ? formatCurrency(h.pricing.mrp) : "-"}</td>
                        <td className="tabular px-5 py-2 text-right">{h.pricing?.purchasePrice ? formatCurrency(h.pricing.purchasePrice) : "-"}</td>
                        <td className="px-5 py-2 text-slate-600">
                          {h.changedByName || "-"}{h.approvedByName && h.approvedByName !== h.changedByName ? ` / ${h.approvedByName}` : ""}
                          {h.requestNumber && <span className="text-xs text-slate-400"> · {h.requestNumber}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Revision history" subtitle="Every version, including rejected ones. Click a row to see what changed." />
            <ul className="divide-y divide-slate-100">
              {product.revisions.map((r) => (
                <Fragment key={r._id}>
                  <li>
                    <button type="button" onClick={() => setOpenRevision(openRevision === r._id ? null : r._id)} className="flex w-full items-start justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50">
                      <span className="min-w-0 text-sm">
                        <span className="font-medium text-slate-900">{REVISION_TEXT[r.kind] || r.kind}</span>
                        <span className="text-slate-500"> by {r.byName || "system"}</span>
                        {r.requestNumber && <span className="text-xs text-slate-400"> · {r.requestNumber}</span>}
                        {r.note && <span className="block truncate text-xs text-slate-500">{r.note}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-slate-500">{formatDateTime(r.createdAt)}</span>
                    </button>
                  </li>
                  {openRevision === r._id && (r.before || r.after) && (
                    <li className="bg-slate-50/60 px-5 py-3">
                      <DiffTable before={r.before} after={r.after} />
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${product.name}?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" loading={busy === "delete"} onClick={() => run("delete", () => api.delete(`/products/${id}`, { data: { reason } }))}>Delete</Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-600">
          <p>The product will be hidden everywhere but kept in the database for history. A Super Admin can restore it. If the approval rule requires it, this goes to the Approval Center first.</p>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Discontinued by manufacturer" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

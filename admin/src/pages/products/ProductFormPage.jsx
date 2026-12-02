import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Info, Plus, Save, Trash2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { formatCurrency } from "../../utils/format.js";
import ImageUploader from "./ImageUploader.jsx";
import { emptyForm, fromProduct, margin, tileCoverage, toPayload } from "./productForm.js";

function Section({ title, subtitle, children }) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
}

// Text input that also suggests common values (e.g. tile finishes).
function SuggestInput({ id, options = [], ...props }) {
  return (
    <>
      <Input list={id} {...props} />
      <datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}

export default function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [params] = useSearchParams();
  const variantOfId = params.get("variantOf");
  const navigate = useNavigate();
  const toast = useToast();

  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sourceId = id || variantOfId;
        const [optionsRes, productRes] = await Promise.all([
          api.get("/products/options"),
          sourceId ? api.get(`/products/${sourceId}`) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setOptions(optionsRes.data.data);
        if (productRes) {
          const product = productRes.data.data;
          setOriginal(product);
          setForm(fromProduct(product, { asVariant: !id }));
        }
      } catch (err) {
        if (!cancelled) setError(getErrorMessage(err, "Could not load the form"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, variantOfId]);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setGroup = (group, field, value) => setForm((f) => ({ ...f, [group]: { ...f[group], [field]: value } }));

  // Tiles: changing size / pieces per box recalculates box coverage.
  const setTile = (field, value) =>
    setForm((f) => {
      const tile = { ...f.tileSpecs, [field]: value };
      if (field === "size") {
        const match = String(value).match(/^\s*(\d+)\s*[xX×*]\s*(\d+)/);
        if (match) {
          tile.lengthMm = match[1];
          tile.widthMm = match[2];
        }
      }
      if (["size", "lengthMm", "widthMm", "piecesPerBox"].includes(field)) {
        const coverage = tileCoverage(tile.lengthMm, tile.widthMm, tile.piecesPerBox);
        if (coverage) {
          tile.sqmPerBox = String(coverage.sqm);
          tile.sqftPerBox = String(coverage.sqft);
        }
      }
      return { ...f, tileSpecs: tile };
    });

  // Stone: price per sq m follows price per sq ft.
  const setStone = (field, value) =>
    setForm((f) => {
      const stone = { ...f.stoneSpecs, [field]: value };
      if (field === "pricePerSqft" && Number(value) > 0) {
        stone.pricePerSqm = String(Math.round(Number(value) * (options?.sqftPerSqm || 10.7639) * 100) / 100);
      }
      return { ...f, stoneSpecs: stone };
    });

  const category = useMemo(() => options?.categories.find((c) => c._id === form.category), [options, form.category]);
  const productType = category?.productType || "general";

  // Categories grouped under their main category for the dropdown
  const categoryGroups = useMemo(() => {
    if (!options) return [];
    const mains = options.categories.filter((c) => !c.parent);
    return mains.map((main) => ({ main, children: options.categories.filter((c) => String(c.parent) === String(main._id)) }));
  }, [options]);

  const isLive = isEdit && ["active", "inactive"].includes(original?.status);
  const blocked = isEdit && (original?.status === "pending_approval" || original?.approval?.status === "pending");

  const p = form.pricing;
  const marginPct = margin(p.retailPrice, p.purchasePrice);
  const warnings = [];
  if (Number(p.mrp) > 0 && Number(p.retailPrice) > Number(p.mrp)) warnings.push("Retail price is above MRP. This is not allowed.");
  if (Number(p.minSellingPrice) > 0 && Number(p.minSellingPrice) > Number(p.retailPrice)) warnings.push("Minimum selling price is above the retail price.");
  if (marginPct !== null && marginPct < 0) warnings.push("Retail price is below the purchase price (negative margin).");

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = toPayload(form, { includeStatus: isLive });
      const res = isEdit ? await api.patch(`/products/${id}`, body) : await api.post("/products", body);
      toast.success(res.data.message);
      navigate(`/products/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the product"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;
  if (!options) return <ErrorBanner message={error} />;

  const unitOptions = options.units.map((u) => <option key={u.value} value={u.value}>{u.label}</option>);
  const title = isEdit ? `Edit ${original?.name || "product"}` : variantOfId ? `New variant of ${original?.name || "product"}` : "New product";

  return (
    <form onSubmit={onSubmit}>
      <Link to={isEdit ? `/products/${id}` : "/products"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Back
      </Link>
      <PageHeader title={title} subtitle={original?.sku && isEdit ? `SKU ${original.sku}` : "Fields marked * are required"} />

      <div className="space-y-6">
        <ErrorBanner message={error} />

        {blocked && <ErrorBanner message="This product has a request waiting for approval. Wait for the decision, or cancel the request, before editing." />}
        {isLive && !blocked && (
          <div className="flex gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            <Info size={18} className="mt-0.5 shrink-0" />
            <span>This product is live. Your changes will be sent for approval (if the rules require it) and the product keeps its current values until they are approved.</span>
          </div>
        )}
        {original?.approval?.status === "changes_requested" && (
          <div className="flex gap-2 rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
            <Info size={18} className="mt-0.5 shrink-0" />
            <span>
              The approver asked for changes: <strong>{[...original.approval.history].reverse().find((h) => h.action === "changes_requested")?.comment}</strong>. Saving will resubmit the request.
            </span>
          </div>
        )}

        <Section title="Basic information">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <Field label="Product name" required>
                <Input required value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Oryan White Glossy" />
              </Field>
            </div>
            {isLive && (
              <Field label="Status">
                <Select value={form.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="active">Active (can be sold)</option>
                  <option value="inactive">Inactive (hidden)</option>
                </Select>
              </Field>
            )}
            <Field label="Category" required hint={category ? `Type: ${options.productTypes.find((t) => t.value === productType)?.label}` : undefined}>
              <Select required value={form.category} onChange={(e) => set("category", e.target.value)}>
                <option value="">Choose a category</option>
                {categoryGroups.map(({ main, children }) => (
                  <optgroup key={main._id} label={main.name}>
                    <option value={main._id}>{main.name} (general)</option>
                    {children.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Brand" required hint={options.brands.length === 0 ? "Add a brand first under Catalog → Brands" : undefined}>
              <Select required value={form.brand} onChange={(e) => set("brand", e.target.value)}>
                <option value="">Choose a brand</option>
                {options.brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="SKU / product code" hint={isEdit ? undefined : "Leave empty to generate, e.g. VIT-KC-00001"}>
              <Input value={form.sku} onChange={(e) => set("sku", e.target.value.toUpperCase())} />
            </Field>
            <Field label="Barcode">
              <Input value={form.barcode} onChange={(e) => set("barcode", e.target.value)} />
            </Field>
            <Field label="HSN code" hint="Printed on GST invoices, e.g. 6907 (tiles), 6802 (marble/granite), 6910 (sanitary)">
              <Input value={form.hsnCode} onChange={(e) => set("hsnCode", e.target.value)} />
            </Field>
            <Field label="Model number">
              <Input value={form.modelNumber} onChange={(e) => set("modelNumber", e.target.value)} />
            </Field>
            <Field label="Collection name">
              <Input value={form.collectionName} onChange={(e) => set("collectionName", e.target.value)} />
            </Field>
            <Field label="Manufacturer">
              <Input value={form.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
            </Field>
            <Field label="Country of origin">
              <Input value={form.countryOfOrigin} onChange={(e) => set("countryOfOrigin", e.target.value)} />
            </Field>
            <Field label="Supplier" hint="Linked to supplier records in Phase 4">
              <Input value={form.supplierName} onChange={(e) => set("supplierName", e.target.value)} />
            </Field>
            <div className="md:col-span-3">
              <Field label="Description">
                <Textarea rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Photos & videos">
          <ImageUploader images={form.images} onChange={(images) => set("images", images)} />
          <div className="mt-4">
            <Field label="Video links" hint="One link per line (YouTube, Google Drive...)">
              <Textarea value={form.videos} onChange={(e) => set("videos", e.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title="Units & pricing" subtitle="All prices are per the selected price unit">
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Stock unit" hint="How stock is counted">
              <Select value={form.units.base} onChange={(e) => setGroup("units", "base", e.target.value)}>{unitOptions}</Select>
            </Field>
            <Field label="Selling unit">
              <Select value={form.units.sale} onChange={(e) => setGroup("units", "sale", e.target.value)}>{unitOptions}</Select>
            </Field>
            <Field label="Purchase unit">
              <Select value={form.units.purchase} onChange={(e) => setGroup("units", "purchase", e.target.value)}>{unitOptions}</Select>
            </Field>
            <Field label="Prices are per">
              <Select value={p.priceUnit} onChange={(e) => setGroup("pricing", "priceUnit", e.target.value)}>{unitOptions}</Select>
            </Field>

            {[
              ["purchasePrice", "Purchase price"],
              ["wholesalePrice", "Wholesale price"],
              ["dealerPrice", "Dealer price"],
              ["retailPrice", "Retail price", true],
              ["mrp", "MRP"],
              ["minSellingPrice", "Minimum selling price"],
            ].map(([field, label, required]) => (
              <Field key={field} label={`${label} (₹)`} required={required}>
                <Input type="number" min="0" step="0.01" required={required} value={p[field]} onChange={(e) => setGroup("pricing", field, e.target.value)} />
              </Field>
            ))}
            <Field label="GST rate (%)">
              <Select value={p.taxRate} onChange={(e) => setGroup("pricing", "taxRate", e.target.value)}>
                {options.gstRates.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
              </Select>
            </Field>
            <Field label="Max discount (%)">
              <Input type="number" min="0" max="100" step="0.1" value={p.discountPercent} onChange={(e) => setGroup("pricing", "discountPercent", e.target.value)} />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <span>Profit margin: <strong className={marginPct !== null && marginPct < 0 ? "text-rose-600" : "text-slate-900"}>{marginPct === null ? "-" : `${marginPct}%`}</strong></span>
            <span>Retail incl. GST: <strong className="text-slate-900">{Number(p.retailPrice) > 0 ? formatCurrency(Number(p.retailPrice) * (1 + Number(p.taxRate || 0) / 100)) : "-"}</strong></span>
          </div>
          {warnings.map((w) => (
            <p key={w} className="mt-2 flex items-center gap-2 text-sm text-rose-700"><AlertTriangle size={16} />{w}</p>
          ))}
        </Section>

        {productType === "tile" && (
          <Section title="Tile specifications" subtitle="Batch, shade and calibration are recorded per stock batch in Inventory (Phase 3)">
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Size (mm)" hint="e.g. 600x1200">
                <SuggestInput id="tile-sizes" options={options.tileSizes} value={form.tileSpecs.size} onChange={(e) => setTile("size", e.target.value)} />
              </Field>
              <Field label="Length (mm)"><Input type="number" min="0" value={form.tileSpecs.lengthMm} onChange={(e) => setTile("lengthMm", e.target.value)} /></Field>
              <Field label="Width (mm)"><Input type="number" min="0" value={form.tileSpecs.widthMm} onChange={(e) => setTile("widthMm", e.target.value)} /></Field>
              <Field label="Thickness (mm)"><Input type="number" min="0" step="0.1" value={form.tileSpecs.thicknessMm} onChange={(e) => setTile("thicknessMm", e.target.value)} /></Field>
              <Field label="Finish"><SuggestInput id="tile-finishes" options={options.tileFinishes} value={form.tileSpecs.finish} onChange={(e) => setTile("finish", e.target.value)} /></Field>
              <Field label="Surface type"><Input value={form.tileSpecs.surfaceType} onChange={(e) => setTile("surfaceType", e.target.value)} /></Field>
              <Field label="Colour"><Input value={form.tileSpecs.color} onChange={(e) => setTile("color", e.target.value)} /></Field>
              <Field label="Design"><Input value={form.tileSpecs.design} onChange={(e) => setTile("design", e.target.value)} /></Field>
              <Field label="Pattern"><Input value={form.tileSpecs.pattern} onChange={(e) => setTile("pattern", e.target.value)} /></Field>
              <Field label="Grade"><SuggestInput id="grades" options={options.grades} value={form.tileSpecs.grade} onChange={(e) => setTile("grade", e.target.value)} /></Field>
              <Field label="Edge type"><SuggestInput id="tile-edges" options={options.tileEdges} value={form.tileSpecs.edgeType} onChange={(e) => setTile("edgeType", e.target.value)} /></Field>
              <Field label="Tiles per box"><Input type="number" min="0" value={form.tileSpecs.piecesPerBox} onChange={(e) => setTile("piecesPerBox", e.target.value)} /></Field>
              <Field label="Sq ft per box" hint="Calculated, you can adjust"><Input type="number" min="0" step="0.001" value={form.tileSpecs.sqftPerBox} onChange={(e) => setTile("sqftPerBox", e.target.value)} /></Field>
              <Field label="Sq m per box" hint="Calculated, you can adjust"><Input type="number" min="0" step="0.0001" value={form.tileSpecs.sqmPerBox} onChange={(e) => setTile("sqmPerBox", e.target.value)} /></Field>
              <Field label="Weight per box (kg)"><Input type="number" min="0" step="0.1" value={form.tileSpecs.weightPerBoxKg} onChange={(e) => setTile("weightPerBoxKg", e.target.value)} /></Field>
              <Field label="Boxes per pallet"><Input type="number" min="0" value={form.tileSpecs.boxesPerPallet} onChange={(e) => setTile("boxesPerPallet", e.target.value)} /></Field>
            </div>
          </Section>
        )}

        {productType === "stone" && (
          <Section title="Marble / granite specifications" subtitle="Slab, bundle and lot numbers and slab photos are recorded per slab in Inventory (Phase 3)">
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Stone type"><Input value={form.stoneSpecs.stoneType} onChange={(e) => setStone("stoneType", e.target.value)} placeholder="e.g. Italian marble" /></Field>
              <Field label="Origin"><Input value={form.stoneSpecs.origin} onChange={(e) => setStone("origin", e.target.value)} placeholder="e.g. Rajasthan" /></Field>
              <Field label="Colour"><Input value={form.stoneSpecs.color} onChange={(e) => setStone("color", e.target.value)} /></Field>
              <Field label="Surface finish"><SuggestInput id="stone-finishes" options={options.stoneFinishes} value={form.stoneSpecs.surfaceFinish} onChange={(e) => setStone("surfaceFinish", e.target.value)} /></Field>
              <Field label="Standard slab length (mm)"><Input type="number" min="0" value={form.stoneSpecs.slabLengthMm} onChange={(e) => setStone("slabLengthMm", e.target.value)} /></Field>
              <Field label="Standard slab width (mm)"><Input type="number" min="0" value={form.stoneSpecs.slabWidthMm} onChange={(e) => setStone("slabWidthMm", e.target.value)} /></Field>
              <Field label="Thickness (mm)"><Input type="number" min="0" value={form.stoneSpecs.thicknessMm} onChange={(e) => setStone("thicknessMm", e.target.value)} /></Field>
              <Field label="Grade"><SuggestInput id="stone-grades" options={options.grades} value={form.stoneSpecs.grade} onChange={(e) => setStone("grade", e.target.value)} /></Field>
              <Field label="Price per sq ft (₹)"><Input type="number" min="0" step="0.01" value={form.stoneSpecs.pricePerSqft} onChange={(e) => setStone("pricePerSqft", e.target.value)} /></Field>
              <Field label="Price per sq m (₹)" hint="Calculated from sq ft"><Input type="number" min="0" step="0.01" value={form.stoneSpecs.pricePerSqm} onChange={(e) => setStone("pricePerSqm", e.target.value)} /></Field>
            </div>
          </Section>
        )}

        {productType === "sanitary" && (
          <Section title="Sanitary ware specifications">
            <div className="grid gap-4 md:grid-cols-3">
              {[
                ["productType", "Product type", "e.g. Wall hung WC"],
                ["material", "Material", "e.g. Vitreous china"],
                ["color", "Colour"],
                ["installationType", "Installation type", "e.g. Wall mounted"],
                ["dimensions", "Dimensions", "e.g. 520 x 360 x 400 mm"],
                ["flushingSystem", "Flushing system", "e.g. Dual flush"],
                ["waterConsumption", "Water consumption", "e.g. 3/6 L"],
                ["includedAccessories", "Included accessories"],
              ].map(([field, label, placeholder]) => (
                <Field key={field} label={label}>
                  <Input value={form.sanitarySpecs[field]} placeholder={placeholder} onChange={(e) => setGroup("sanitarySpecs", field, e.target.value)} />
                </Field>
              ))}
              <Field label="Warranty (years)">
                <Input type="number" min="0" value={form.sanitarySpecs.warrantyYears} onChange={(e) => setGroup("sanitarySpecs", "warrantyYears", e.target.value)} />
              </Field>
            </div>
          </Section>
        )}

        <Section title="More specifications" subtitle="Anything else, e.g. water absorption, PEI rating, certification">
          <div className="space-y-2">
            {form.specifications.map((spec, index) => (
              <div key={index} className="flex gap-2">
                <Input placeholder="Name" value={spec.key} onChange={(e) => set("specifications", form.specifications.map((s, i) => (i === index ? { ...s, key: e.target.value } : s)))} />
                <Input placeholder="Value" value={spec.value} onChange={(e) => set("specifications", form.specifications.map((s, i) => (i === index ? { ...s, value: e.target.value } : s)))} />
                <Button variant="ghost" icon={Trash2} aria-label="Remove" onClick={() => set("specifications", form.specifications.filter((_, i) => i !== index))} />
              </div>
            ))}
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => set("specifications", [...form.specifications, { key: "", value: "" }])}>Add specification</Button>
          </div>
        </Section>

        <Section title="Stock settings" subtitle="Actual stock quantities are managed in Inventory (Phase 3)">
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Minimum stock level" hint="Low-stock alert below this"><Input type="number" min="0" value={form.stockSettings.minLevel} onChange={(e) => setGroup("stockSettings", "minLevel", e.target.value)} /></Field>
            <Field label="Maximum stock level"><Input type="number" min="0" value={form.stockSettings.maxLevel} onChange={(e) => setGroup("stockSettings", "maxLevel", e.target.value)} /></Field>
            <Field label="Default location"><Input value={form.stockSettings.defaultLocation} onChange={(e) => setGroup("stockSettings", "defaultLocation", e.target.value)} /></Field>
            <Field label="Default rack"><Input value={form.stockSettings.defaultRack} onChange={(e) => setGroup("stockSettings", "defaultRack", e.target.value)} /></Field>
          </div>
        </Section>

        <Section title="Website" subtitle="How this product appears on the shop website. The 1st photo is the main one, the 2nd shows when a customer hovers over it.">
          <div className="space-y-4 text-sm">
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={form.showOnWebsite} onChange={(e) => set("showOnWebsite", e.target.checked)} className="h-4 w-4 accent-blue-600" />
              Show on the website (only once approved and active, and it needs at least one photo)
            </label>
            {form.showOnWebsite && (
              <div className="grid gap-4 md:grid-cols-[1fr_220px]">
                <div>
                  <p className="mb-1.5 font-medium text-slate-700">Rooms / areas <span className="font-normal text-slate-500">(website filter "Tile Area")</span></p>
                  <div className="flex flex-wrap gap-2">
                    {(options.websiteRooms || []).map((room) => {
                      const on = form.websiteRooms.includes(room);
                      return (
                        <button key={room} type="button" onClick={() => set("websiteRooms", on ? form.websiteRooms.filter((r) => r !== room) : [...form.websiteRooms, room])}
                          className={`rounded-full border px-3 py-1 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>{room}</button>
                      );
                    })}
                  </div>
                </div>
                <Field label="Wall / floor">
                  <Select value={form.websiteApplication} onChange={(e) => set("websiteApplication", e.target.value)}>
                    <option value="">Not set</option>
                    {(options.websiteApplications || []).map((a) => <option key={a} value={a}>{a}</option>)}
                  </Select>
                </Field>
              </div>
            )}
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={form.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} className="h-4 w-4 accent-blue-600" />
              Featured product
            </label>
            {form.variantOf && (
              <p className="text-slate-600">
                Variant of: <Link to={`/products/${form.variantOf}`} className="text-blue-600 hover:underline">{original?.variantOf?.name || original?.name || "main product"}</Link>
              </p>
            )}
          </div>
        </Section>

        <Section title="Note for the approver" subtitle="Why is this product being added or changed?">
          <Textarea value={form.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. New collection from Kajaria, price revised as per new price list" />
        </Section>

        <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Save} loading={saving} disabled={blocked}>
            {isEdit ? "Save changes" : "Save product"}
          </Button>
        </div>
      </div>
    </form>
  );
}

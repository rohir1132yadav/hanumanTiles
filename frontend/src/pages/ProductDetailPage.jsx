import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Minus, Plus, Scale, ShoppingBag, Truck, Store, Ruler } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { Breadcrumb, EmptyState, SectionHeading } from "../components/ui/Basics";
import ProductGallery from "../components/product/ProductGallery";
import ProductCard from "../components/product/ProductCard";
import TileCalculator from "../components/product/TileCalculator";
import { useProducts } from "../context/ProductsContext";
import { useCart } from "../context/useCart";
import { COMPARE_LIMIT, useCompare } from "../context/CompareContext";
import { useToast } from "../context/ToastContext";
import { inStock, priceText, unitLabel } from "../services/products";
import { sectionLabel } from "../config/catalog";
import { SITE } from "../config/site";
import { productEnquiryText, waLink } from "../utils/whatsapp";
import { addRecentlyViewed, getRecentlyViewed } from "../utils/recentlyViewed";
import { usePageTitle } from "../utils/usePageTitle";

function Row({ label, value }) {
  if (!value) return null;
  return (
    <div className="grid grid-cols-[130px_1fr] gap-4 border-b border-line py-3 text-sm sm:grid-cols-[180px_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="container-site grid gap-10 py-12 lg:grid-cols-2 lg:gap-16">
      <div className="skeleton aspect-square w-full" />
      <div>
        <div className="skeleton h-4 w-40" />
        <div className="skeleton mt-6 h-10 w-3/4" />
        <div className="skeleton mt-4 h-4 w-1/3" />
        <div className="skeleton mt-10 h-40 w-full" />
      </div>
    </div>
  );
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const { products, loading, error, getProduct } = useProducts();
  const p = getProduct(id);
  const { addToCart } = useCart();
  const compare = useCompare();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState("specs");

  // reset quantity and tab when moving to another product
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setQty(1);
    setTab("specs");
  }

  usePageTitle(p?.name || "Product");

  // what was viewed before this one (read before this visit is recorded)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recentIds = useMemo(() => getRecentlyViewed().filter((x) => x !== id), [id, p]);

  useEffect(() => {
    if (p) addRecentlyViewed(p.id);
  }, [p]);

  const related = useMemo(() => {
    if (!p) return [];
    const score = (x) => (x.material && x.material === p.material ? 3 : 0) + (x.finish && x.finish === p.finish ? 1 : 0) + (x.size && x.size === p.size ? 1 : 0);
    return products
      .filter((x) => x.id !== p.id && x.section === p.section)
      .sort((a, b) => score(b) - score(a))
      .slice(0, 4);
  }, [products, p]);

  const recent = useMemo(() => recentIds.map((rid) => getProduct(rid)).filter(Boolean).slice(0, 4), [recentIds, getProduct]);

  if (loading) return <DetailSkeleton />;
  if (!p) {
    return (
      <div className="container-site py-20">
        <EmptyState title="Product not found" text={error || "This product may have been removed or is no longer shown online. Browse the catalogue or ask us on WhatsApp."}>
          <Link to="/products" className="btn btn-primary">
            Browse products
          </Link>
          <a href={waLink()} target="_blank" rel="noreferrer" className="btn btn-outline">
            Ask on WhatsApp
          </a>
        </EmptyState>
      </div>
    );
  }

  const price = priceText(p);
  const available = inStock(p);
  const isTile = p.section === "tiles";
  const comparing = compare.has(p.id);

  const add = () => {
    addToCart({ id: p.id, name: p.name, price: p.price, size: p.size, img: p.img, category: p.section, quantity: qty });
    toast(`${p.name} added to your enquiry list`, { action: { label: "View", onClick: () => navigate("/cart") } });
  };

  const toggleCompare = () => {
    const r = compare.toggle(p.id);
    if (r === "full") toast(`You can compare up to ${COMPARE_LIMIT} products.`, { type: "info" });
  };

  const description =
    p.description ||
    `${p.name} from our ${sectionLabel(p.section).toLowerCase()} range${p.finish ? ` in a ${p.finish.toLowerCase()} finish` : ""}${p.size ? `, size ${p.size}` : ""}. Visit the showroom to see the real shade and texture, or message us for photos of the full batch.`;

  return (
    <>
      <div className="container-site pt-8">
        <Breadcrumb
          items={[
            { label: "Home", to: "/" },
            { label: "Products", to: "/products" },
            { label: sectionLabel(p.section), to: `/products?section=${p.section}` },
            { label: p.name },
          ]}
        />
      </div>

      <section className="container-site grid gap-10 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-12">
        <ProductGallery images={p.images} name={p.name} />

        <div className="lg:pt-2">
          <p className="eyebrow">{[p.material || sectionLabel(p.section), p.brand].filter(Boolean).join(" · ")}</p>
          <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">{p.name}</h1>
          {p.sku && <p className="mt-3 text-xs uppercase tracking-[0.18em] text-muted">SKU: {p.sku}</p>}

          <div className="mt-6 flex flex-wrap items-end gap-x-4 gap-y-2 border-y border-line py-5">
            {price ? (
              <>
                <p className="font-display text-3xl text-ink">{price}</p>
                {p.mrp > p.price && <p className="pb-1 text-sm text-muted line-through">₹{Number(p.mrp).toLocaleString("en-IN")}</p>}
              </>
            ) : (
              <p className="bg-beige px-3 py-1.5 text-xs font-medium uppercase tracking-[0.16em] text-ink">Contact for price</p>
            )}
            <p className={`ml-auto flex items-center gap-1.5 pb-1 text-xs uppercase tracking-[0.14em] ${available ? "text-whatsapp" : "text-accent"}`}>
              <span className={`h-2 w-2 rounded-full ${available ? "bg-whatsapp" : "bg-accent"}`} />
              {available ? "Available" : "Ask for availability"}
            </p>
          </div>

          <dl className="mt-2">
            <Row label="Material" value={p.material} />
            <Row label="Size" value={p.size} />
            <Row label="Finish" value={p.finish} />
            <Row label="Colour" value={p.color} />
            <Row label="Brand" value={p.brand} />
            <Row label="Best for" value={[...(p.rooms || []), p.application].filter(Boolean).join(", ")} />
          </dl>

          <p className="mt-6 text-[15px] leading-relaxed text-muted">{description}</p>

          <div className="mt-8 flex flex-wrap gap-3">
            <div className="flex items-center border border-line bg-white">
              <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} className="flex h-12 w-11 items-center justify-center hover:text-accent" aria-label="Decrease quantity">
                <Minus size={15} />
              </button>
              <input
                type="number"
                min="1"
                value={qty}
                onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="h-12 w-14 border-x border-line text-center text-sm outline-none"
                aria-label={`Quantity in ${unitLabel(p.priceUnit)}`}
              />
              <button type="button" onClick={() => setQty(qty + 1)} className="flex h-12 w-11 items-center justify-center hover:text-accent" aria-label="Increase quantity">
                <Plus size={15} />
              </button>
            </div>
            <button type="button" onClick={add} className="btn btn-primary flex-1">
              <ShoppingBag size={16} /> Add to enquiry list
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">Quantity in {unitLabel(p.priceUnit).toLowerCase()}s.</p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <a href={waLink(productEnquiryText(p, `Quantity: ${qty} ${unitLabel(p.priceUnit)}`))} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
              <FaWhatsapp size={17} /> Enquire on WhatsApp
            </a>
            <button type="button" onClick={toggleCompare} className={`btn ${comparing ? "btn-accent" : "btn-outline"}`} aria-pressed={comparing}>
              {comparing ? <Check size={16} /> : <Scale size={16} />} {comparing ? "Added to compare" : "Compare"}
            </button>
          </div>

          <ul className="mt-8 grid gap-4 border-t border-line pt-6 text-sm text-muted sm:grid-cols-3">
            <li className="flex items-start gap-3">
              <Store size={18} strokeWidth={1.4} className="shrink-0 text-ink" /> See it in our {SITE.address.city} showroom
            </li>
            <li className="flex items-start gap-3">
              <Ruler size={18} strokeWidth={1.4} className="shrink-0 text-ink" /> Help with quantity & shade
            </li>
            <li className="flex items-start gap-3">
              <Truck size={18} strokeWidth={1.4} className="shrink-0 text-ink" /> Ask about delivery to site
            </li>
          </ul>
        </div>
      </section>

      {/* specifications / description / calculator */}
      <section className="border-t border-line bg-white">
        <div className="container-site py-12 lg:py-16">
          <div className="flex gap-8 overflow-x-auto border-b border-line scrollbar-hide" role="tablist">
            {[
              ["specs", "Specifications"],
              ["description", "Description"],
              ...(isTile ? [["calculator", "Tile Calculator"]] : []),
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`-mb-px shrink-0 border-b-2 pb-4 text-xs font-medium uppercase tracking-[0.16em] transition ${tab === key ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="animate-fade-in pt-8" key={tab}>
            {tab === "specs" && (
              <dl className="max-w-3xl">
                <Row label="Product" value={p.name} />
                <Row label="SKU" value={p.sku} />
                <Row label="Range" value={sectionLabel(p.section)} />
                <Row label="Material / type" value={p.material} />
                <Row label="Size" value={p.size} />
                <Row label="Finish" value={p.finish} />
                <Row label="Colour" value={p.color} />
                <Row label="Brand" value={p.brand} />
                <Row label="Rooms" value={(p.rooms || []).join(", ")} />
                <Row label="Application" value={p.application} />
                <Row label="Sold per" value={unitLabel(p.priceUnit)} />
              </dl>
            )}
            {tab === "description" && <p className="max-w-3xl whitespace-pre-line text-[15px] leading-relaxed text-muted">{description}</p>}
            {tab === "calculator" && (
              <div className="max-w-4xl">
                <TileCalculator defaultSize={p.size} productName={p.name} />
              </div>
            )}
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="bg-paper">
          <div className="container-site py-16 lg:py-20">
            <SectionHeading eyebrow="You may also like" title="Related products" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
              {related.map((x) => (
                <ProductCard key={x.id} product={x} />
              ))}
            </div>
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="border-t border-line bg-paper">
          <div className="container-site py-16 lg:py-20">
            <SectionHeading eyebrow="Your history" title="Recently viewed" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 md:gap-x-6">
              {recent.map((x) => (
                <ProductCard key={x.id} product={x} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

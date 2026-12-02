import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { EmptyState, PageHero, ProductCardSkeleton } from "../components/ui/Basics";
import ProductCard from "../components/product/ProductCard";
import { useProducts } from "../context/ProductsContext";
import { SECTIONS, buildCollections, collectionName, findCollection, matchesCollection, sectionLabel } from "../config/catalog";
import { IMAGES } from "../config/site";
import { usePageTitle } from "../utils/usePageTitle";
import { waLink } from "../utils/whatsapp";

const PAGE_SIZE = 12;

// Checkbox filter groups. Options are built from the live products.
const GROUPS = [
  { key: "material", title: "Material", values: (p) => (p.material ? [p.material] : []) },
  { key: "size", title: "Size", values: (p) => (p.size ? [p.size] : []) },
  { key: "color", title: "Colour", values: (p) => (p.color ? [p.color] : []) },
  { key: "finish", title: "Finish", values: (p) => (p.finish ? [p.finish] : []) },
  { key: "brand", title: "Brand", values: (p) => (p.brand ? [p.brand] : []) },
  { key: "room", title: "Room", values: (p) => p.rooms || [] },
  {
    key: "application",
    title: "Wall / Floor",
    values: (p) => (p.application === "Walls & Floors" ? ["Walls", "Floors"] : p.application ? [p.application] : []),
  },
];

const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "name", label: "Name A–Z" },
];

const list = (params, key) => (params.get(key) || "").split(",").map((s) => s.trim()).filter(Boolean);
const haystack = (p) => `${p.name} ${p.sku} ${p.brand} ${p.color} ${p.finish} ${p.material} ${p.size} ${p.description}`.toLowerCase();

function sortProducts(items, sort) {
  const out = [...items];
  if (sort === "featured") out.sort((a, b) => Number(b.featured) - Number(a.featured));
  if (sort === "price-asc") out.sort((a, b) => (a.price || Infinity) - (b.price || Infinity));
  if (sort === "price-desc") out.sort((a, b) => (b.price || 0) - (a.price || 0));
  if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name));
  return out; // "newest" keeps the API order (latest first)
}

function FilterGroup({ title, options, selected, onToggle, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const [all, setAll] = useState(false);
  const shown = all ? options : options.slice(0, 6);
  return (
    <div className="border-b border-line py-5">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-xs font-medium uppercase tracking-[0.16em] text-ink" aria-expanded={open}>
        {title}
        <ChevronDown size={15} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-4 space-y-2.5">
          {shown.map(({ value, count }) => (
            <label key={value} className="flex cursor-pointer items-center gap-3 text-sm text-body">
              <input type="checkbox" checked={selected.includes(value)} onChange={() => onToggle(value)} className="h-4 w-4 accent-[#222222]" />
              <span className="flex-1">{value}</span>
              <span className="text-xs text-muted">{count}</span>
            </label>
          ))}
          {options.length > 6 && (
            <button type="button" onClick={() => setAll(!all)} className="text-xs uppercase tracking-[0.14em] text-accent hover:underline">
              {all ? "Show less" : `Show all (${options.length})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Filters({ params, update, options, counts, collections }) {
  const section = params.get("section") || "";
  const category = params.get("category") || "";
  return (
    <div>
      <div className="border-b border-line pb-5">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink">Range</p>
        <ul className="mt-4 space-y-1">
          <li>
            <button type="button" onClick={() => update({ section: "", category: "" })} className={`flex w-full justify-between py-1.5 text-sm ${!section && !category ? "font-medium text-accent" : "text-body hover:text-ink"}`}>
              All products <span className="text-xs text-muted">{counts.all}</span>
            </button>
          </li>
          {SECTIONS.filter((s) => counts[s.key] || s.key !== "accessories").map((s) => (
            <li key={s.key}>
              <button type="button" onClick={() => update({ section: s.key, category: "" })} className={`flex w-full justify-between py-1.5 text-sm ${section === s.key ? "font-medium text-accent" : "text-body hover:text-ink"}`}>
                {s.label} <span className="text-xs text-muted">{counts[s.key] || 0}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-b border-line py-5">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink">Category</p>
        <ul className="mt-4 space-y-1">
          {collections.map((c) => (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => update({ category: category === c.slug ? "" : c.slug, section: "" })}
                className={`flex w-full justify-between py-1.5 text-left text-sm ${category === c.slug ? "font-medium text-accent" : "text-body hover:text-ink"}`}
              >
                {c.name} <span className="text-xs text-muted">{c.count}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {GROUPS.filter((g) => options[g.key].length > 0).map((g) => (
        <FilterGroup
          key={g.key}
          title={g.title}
          options={options[g.key]}
          selected={list(params, g.key)}
          onToggle={(value) => {
            const cur = list(params, g.key);
            const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
            update({ [g.key]: next.join(",") });
          }}
        />
      ))}
    </div>
  );
}

function Pagination({ page, pages, onPage }) {
  if (pages <= 1) return null;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav className="mt-16 flex items-center justify-center gap-1" aria-label="Pagination">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="flex h-10 w-10 items-center justify-center border border-line disabled:opacity-40" aria-label="Previous page">
        <ChevronLeft size={16} />
      </button>
      {nums.map((n, i) => (
        <span key={n} className="flex items-center gap-1">
          {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
          <button
            type="button"
            onClick={() => onPage(n)}
            className={`h-10 min-w-10 px-3 text-sm transition ${n === page ? "bg-ink text-white" : "border border-line hover:border-ink"}`}
            aria-current={n === page ? "page" : undefined}
          >
            {n}
          </button>
        </span>
      ))}
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="flex h-10 w-10 items-center justify-center border border-line disabled:opacity-40" aria-label="Next page">
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}

export default function ProductsPage() {
  const { products, loading, error, reload } = useProducts();
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState(params.get("q") || "");

  const section = params.get("section") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "featured";
  const page = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
  const urlQ = params.get("q") || "";

  // keep the search box in step with the URL (e.g. search from the header)
  const [lastUrlQ, setLastUrlQ] = useState(urlQ);
  if (urlQ !== lastUrlQ) {
    setLastUrlQ(urlQ);
    setQ(urlQ);
  }

  const update = (changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!keepPage) next.delete("page");
    setParams(next);
  };

  // debounce typing into the URL
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (q.trim()) next.set("q", q.trim());
      else next.delete("q");
      next.delete("page");
      setParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(t);
  }, [q, urlQ, params, setParams]);

  const counts = useMemo(() => {
    const c = { all: products.length };
    for (const p of products) c[p.section] = (c[p.section] || 0) + 1;
    return c;
  }, [products]);
  const collections = useMemo(() => buildCollections(products), [products]);

  // products in the chosen range/category/search, before checkbox filters
  const base = useMemo(() => {
    const words = urlQ.toLowerCase().split(/\s+/).filter(Boolean);
    return products.filter(
      (p) => (!section || p.section === section) && matchesCollection(p, category) && words.every((w) => haystack(p).includes(w))
    );
  }, [products, section, category, urlQ]);

  const options = useMemo(() => {
    const out = {};
    for (const g of GROUPS) {
      const m = new Map();
      for (const p of base) for (const v of g.values(p)) m.set(v, (m.get(v) || 0) + 1);
      for (const v of list(params, g.key)) if (!m.has(v)) m.set(v, 0); // keep selected values visible
      out[g.key] = [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([value, count]) => ({ value, count }));
    }
    return out;
  }, [base, params]);

  const filtered = useMemo(() => {
    const active = GROUPS.map((g) => [g, list(params, g.key)]).filter(([, vals]) => vals.length);
    const items = base.filter((p) => active.every(([g, vals]) => g.values(p).some((v) => vals.includes(v))));
    return sortProducts(items, sort);
  }, [base, params, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const chips = [
    section && { key: "section", label: sectionLabel(section) },
    category && { key: "category", label: collectionName(category, products) || category },
    urlQ && { key: "q", label: `“${urlQ}”` },
    ...GROUPS.flatMap((g) => list(params, g.key).map((v) => ({ key: g.key, value: v, label: v }))),
  ].filter(Boolean);

  const removeChip = (chip) => {
    if (chip.key === "q") setQ("");
    if (chip.value) update({ [chip.key]: list(params, chip.key).filter((v) => v !== chip.value).join(",") });
    else update({ [chip.key]: "" });
  };

  const collection = findCollection(category);
  const sectionInfo = SECTIONS.find((s) => s.key === section);
  const title = collection?.name || (category && collectionName(category, products)) || sectionInfo?.label || (urlQ ? `Results for “${urlQ}”` : "Explore our products");
  const intro =
    collection?.description ||
    sectionInfo?.blurb ||
    "Browse tiles, marble, granite and sanitary ware available at our showroom. Filter by size, colour, finish and room.";
  const banner = collection?.image || sectionInfo?.image || IMAGES.productsBanner;
  usePageTitle(collection?.name || sectionInfo?.label || "Products");

  useEffect(() => {
    if (!drawer) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawer]);

  const goPage = (n) => {
    update({ page: n > 1 ? String(n) : "" }, { keepPage: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const filterProps = { params, update, options, counts, collections };

  return (
    <>
      <PageHero
        image={banner}
        height="min-h-[46vh]"
        eyebrow={collection || sectionInfo ? "Collection" : "Catalogue"}
        title={title}
        intro={intro}
        crumbs={[{ label: "Home", to: "/" }, { label: "Products", to: section || category || urlQ ? "/products" : undefined }, ...(collection || sectionInfo ? [{ label: title }] : [])]}
      />

      <section className="bg-paper">
        <div className="container-site py-10 lg:py-14">
          {/* toolbar */}
          <div className="flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setDrawer(true)} className="btn btn-outline btn-sm lg:hidden">
                <SlidersHorizontal size={15} /> Filters{chips.length ? ` (${chips.length})` : ""}
              </button>
              <p className="text-sm text-muted">
                {loading ? "Loading products…" : `${filtered.length} product${filtered.length === 1 ? "" : "s"}`}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" className="field !py-2.5 pl-10 sm:w-64" aria-label="Search products" />
              </label>
              <label className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-muted">
                Sort
                <select value={sort} onChange={(e) => update({ sort: e.target.value === "featured" ? "" : e.target.value })} className="field !w-auto !py-2.5 text-sm normal-case tracking-normal">
                  {SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {chips.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button key={c.key + (c.value || "")} type="button" onClick={() => removeChip(c)} className="flex items-center gap-2 bg-beige px-3 py-1.5 text-xs text-ink transition hover:bg-ink hover:text-white">
                  {c.label} <X size={12} />
                </button>
              ))}
              <Link to="/products" onClick={() => setQ("")} className="ml-2 text-xs uppercase tracking-[0.14em] text-accent hover:underline">
                Clear all
              </Link>
            </div>
          )}

          <div className="mt-8 grid gap-10 lg:grid-cols-[260px_1fr] lg:gap-12">
            <aside className="hidden lg:block">
              <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2 scrollbar-hide">
                <Filters {...filterProps} />
              </div>
            </aside>

            <div>
              {loading ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <ProductCardSkeleton key={i} />
                  ))}
                </div>
              ) : error ? (
                <EmptyState title="Could not load products" text={error}>
                  <button type="button" onClick={reload} className="btn btn-primary">
                    Try again
                  </button>
                </EmptyState>
              ) : shown.length === 0 ? (
                products.length === 0 ? (
                  <EmptyState title="Our online catalogue is being updated" text="New designs will appear here soon. Meanwhile, message us for photos and prices of what is in the showroom today.">
                    <a href={waLink("Hello Hanuman Tiles, please share your latest designs and prices.")} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
                      <FaWhatsapp size={17} /> Ask on WhatsApp
                    </a>
                    <Link to="/gallery" className="btn btn-outline">
                      Showroom photos
                    </Link>
                  </EmptyState>
                ) : (
                  <EmptyState title="No products match" text="Try removing a filter or searching for a different colour, size or finish. We may also have it in the showroom.">
                    <Link to="/products" onClick={() => setQ("")} className="btn btn-primary">
                      Clear filters
                    </Link>
                    <a href={waLink(`Hello Hanuman Tiles, I am looking for: ${chips.map((c) => c.label).join(", ")}`)} target="_blank" rel="noreferrer" className="btn btn-outline">
                      Ask us
                    </a>
                  </EmptyState>
                )
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3 xl:grid-cols-4 xl:gap-x-6">
                    {shown.map((p, i) => (
                      <ProductCard key={p.id} product={p} priority={i < 4} />
                    ))}
                  </div>
                  <Pagination page={current} pages={pages} onPage={goPage} />
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {drawer && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="animate-fade-in absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="animate-drawer absolute right-0 top-0 flex h-full w-[88%] max-w-sm flex-col bg-paper">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <p className="font-display text-xl">Filters</p>
              <button type="button" onClick={() => setDrawer(false)} className="p-2" aria-label="Close filters">
                <X size={22} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <Filters {...filterProps} />
            </div>
            <div className="border-t border-line p-5">
              <button type="button" onClick={() => setDrawer(false)} className="btn btn-primary w-full">
                Show {filtered.length} product{filtered.length === 1 ? "" : "s"}
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
import { useProducts } from "../../context/ProductsContext";
import { COLLECTIONS, sectionLabel } from "../../config/catalog";
import { specLine } from "../../services/products";

const haystack = (p) => `${p.name} ${p.sku} ${p.brand} ${p.material} ${p.color} ${p.finish} ${p.size} ${p.section}`.toLowerCase();

export default function SearchOverlay({ open, onClose }) {
  const { products, loading } = useProducts();
  const [q, setQ] = useState("");
  const inputRef = useRef(null);
  const navigate = useNavigate();

  // start empty each time it opens
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setQ("");
  }

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e) => e.key === "Escape" && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return products.filter((p) => words.every((w) => haystack(p).includes(w))).slice(0, 6);
  }, [products, q]);

  if (!open) return null;

  const submit = (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    navigate(`/products?q=${encodeURIComponent(q.trim())}`);
    onClose();
  };

  return (
    <div className="animate-fade-in fixed inset-0 z-[70] overflow-y-auto bg-paper" role="dialog" aria-modal="true" aria-label="Search">
      <div className="container-site py-6 sm:py-10">
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="flex items-center gap-2 p-2 text-xs uppercase tracking-[0.16em] text-muted hover:text-ink">
            Close <X size={20} />
          </button>
        </div>
        <form onSubmit={submit} className="mx-auto mt-6 max-w-3xl">
          <p className="eyebrow">Search the collection</p>
          <div className="mt-4 flex items-center gap-3 border-b-2 border-ink pb-3">
            <Search size={26} strokeWidth={1.4} className="shrink-0 text-muted" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Marble look, 600x1200, wooden, basin…"
              className="w-full bg-transparent font-display text-2xl text-ink outline-none placeholder:text-muted/60 sm:text-4xl"
            />
          </div>
        </form>

        <div className="mx-auto mt-10 max-w-3xl">
          {q.trim() ? (
            <>
              {loading && <p className="text-sm text-muted">Loading products…</p>}
              {!loading && results.length === 0 && <p className="text-sm text-muted">No products match “{q}”. Try a colour, size or finish.</p>}
              <ul className="divide-y divide-line">
                {results.map((p) => (
                  <li key={p.id}>
                    <Link to={`/products/${p.id}`} onClick={onClose} className="group flex items-center gap-4 py-4">
                      <img src={p.img} alt="" className="h-16 w-16 shrink-0 object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg text-ink">{p.name}</p>
                        <p className="text-xs uppercase tracking-[0.14em] text-muted">
                          {[sectionLabel(p.section), specLine(p)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <ArrowRight size={18} className="text-muted transition group-hover:translate-x-1 group-hover:text-accent" />
                    </Link>
                  </li>
                ))}
              </ul>
              {results.length > 0 && (
                <button type="button" onClick={submit} className="link-line mt-6 text-ink">
                  See all results <ArrowRight size={14} />
                </button>
              )}
            </>
          ) : (
            <>
              <p className="text-xs uppercase tracking-[0.16em] text-muted">Popular collections</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {COLLECTIONS.filter((c) => !c.optional).map((c) => (
                  <Link
                    key={c.slug}
                    to={`/products?category=${c.slug}`}
                    onClick={onClose}
                    className="border border-line bg-white px-4 py-2 text-sm text-body transition hover:border-ink hover:text-ink"
                  >
                    {c.name}
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

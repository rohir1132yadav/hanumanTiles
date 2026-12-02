import { Link } from "react-router-dom";
import { Scale } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { inStock, priceText, specLine } from "../../services/products";
import { sectionLabel } from "../../config/catalog";
import { productEnquiryText, waLink } from "../../utils/whatsapp";
import { COMPARE_LIMIT, useCompare } from "../../context/CompareContext";
import { useToast } from "../../context/ToastContext";

/** One product in a grid. All data comes from the admin panel. */
export default function ProductCard({ product: p, priority = false }) {
  const compare = useCompare();
  const { toast } = useToast();
  const comparing = compare.has(p.id);

  const toggleCompare = () => {
    const result = compare.toggle(p.id);
    if (result === "full") toast(`You can compare up to ${COMPARE_LIMIT} products.`, { type: "info" });
    else if (result === "added") toast(`${p.name} added to compare`);
  };

  return (
    <article className="group flex flex-col">
      <div className="relative overflow-hidden bg-beige-soft">
        <Link to={`/products/${p.id}`} className="block aspect-[4/5]" aria-label={p.name}>
          <img src={p.img} alt={p.name} loading={priority ? "eager" : "lazy"} className="zoom-img h-full w-full object-cover" />
          {p.hoverImg && p.hoverImg !== p.img && (
            <img src={p.hoverImg} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100" />
          )}
        </Link>
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1.5">
          {p.featured && <span className="bg-ink px-2.5 py-1 text-[0.62rem] font-medium uppercase tracking-[0.16em] text-white">Trending</span>}
          {!inStock(p) && <span className="bg-white/90 px-2.5 py-1 text-[0.62rem] font-medium uppercase tracking-[0.16em] text-ink">Ask availability</span>}
        </div>
        <button
          type="button"
          onClick={toggleCompare}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center transition ${
            comparing ? "bg-accent text-white" : "bg-white/90 text-ink opacity-100 hover:bg-ink hover:text-white lg:opacity-0 lg:group-hover:opacity-100"
          }`}
          aria-pressed={comparing}
          aria-label={comparing ? "Remove from compare" : "Add to compare"}
          title={comparing ? "Remove from compare" : "Compare"}
        >
          <Scale size={15} />
        </button>
      </div>

      <div className="flex flex-1 flex-col pt-4">
        <p className="text-[0.66rem] uppercase tracking-[0.18em] text-muted">{[p.material || sectionLabel(p.section), p.brand].filter(Boolean).join(" · ")}</p>
        <h3 className="mt-1.5 font-display text-lg leading-snug">
          <Link to={`/products/${p.id}`} className="transition hover:text-accent">
            {p.name}
          </Link>
        </h3>
        {specLine(p) && <p className="mt-1 text-sm text-muted">{specLine(p)}</p>}
        <p className="mt-2 text-sm font-medium text-ink">{priceText(p) || <span className="font-normal text-muted">Contact for price</span>}</p>

        <div className="mt-auto flex gap-2 pt-4">
          <Link to={`/products/${p.id}`} className="btn btn-outline btn-sm min-w-0 flex-1 !px-2">
            View Details
          </Link>
          <a
            href={waLink(productEnquiryText(p))}
            target="_blank"
            rel="noreferrer"
            className="btn btn-whatsapp btn-sm w-[2.4rem] shrink-0 !px-0"
            aria-label={`Enquire about ${p.name} on WhatsApp`}
            title="Enquire on WhatsApp"
          >
            <FaWhatsapp size={18} />
          </a>
        </div>
      </div>
    </article>
  );
}

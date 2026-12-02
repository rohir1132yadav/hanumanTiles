import { Link } from "react-router-dom";
import { Plus, Scale, X } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { Breadcrumb, EmptyState } from "../components/ui/Basics";
import { useProducts } from "../context/ProductsContext";
import { COMPARE_LIMIT, useCompare } from "../context/CompareContext";
import { inStock, priceText, unitLabel } from "../services/products";
import { sectionLabel } from "../config/catalog";
import { SITE } from "../config/site";
import { waLink } from "../utils/whatsapp";
import { usePageTitle } from "../utils/usePageTitle";

const ROWS = [
  ["Price", (p) => priceText(p) || "Contact for price"],
  ["Range", (p) => sectionLabel(p.section)],
  ["Material", (p) => p.material],
  ["Size", (p) => p.size],
  ["Finish", (p) => p.finish],
  ["Colour", (p) => p.color],
  ["Brand", (p) => p.brand],
  ["Rooms", (p) => (p.rooms || []).join(", ")],
  ["Wall / Floor", (p) => p.application],
  ["Sold per", (p) => unitLabel(p.priceUnit)],
  ["Availability", (p) => (inStock(p) ? "Available" : "Ask for availability")],
];

export default function ComparePage() {
  usePageTitle("Compare Products");
  const { getProduct, loading } = useProducts();
  const { ids, remove, clear } = useCompare();
  const items = ids.map((id) => getProduct(id)).filter(Boolean);

  const ask = () =>
    waLink(
      `Hello ${SITE.name}, please help me choose between:\n${items.map((p) => `• ${p.name}${p.size ? ` (${p.size})` : ""}`).join("\n")}\nPlease share prices and availability.`
    );

  return (
    <section className="bg-paper">
      <div className="container-site py-10 lg:py-14">
        <Breadcrumb items={[{ label: "Home", to: "/" }, { label: "Products", to: "/products" }, { label: "Compare" }]} />
        <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl">Compare products</h1>
            <p className="mt-3 text-sm text-muted">Compare up to {COMPARE_LIMIT} designs side by side.</p>
          </div>
          {items.length > 0 && (
            <div className="flex flex-wrap gap-3">
              <a href={ask()} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
                <FaWhatsapp size={17} /> Ask which is best
              </a>
              <button type="button" onClick={clear} className="btn btn-outline">
                Clear all
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="skeleton mt-10 h-96 w-full" />
        ) : items.length === 0 ? (
          <EmptyState icon={Scale} className="mt-10" title="Nothing to compare yet" text="Tap the compare icon on any product to add it here.">
            <Link to="/products" className="btn btn-primary">
              Browse products
            </Link>
          </EmptyState>
        ) : (
          <div className="mt-10 overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  <th className="w-36 p-0 sm:w-44" />
                  {items.map((p) => (
                    <th key={p.id} className="p-0 pb-6 pr-4 text-left align-top font-normal">
                      <div className="relative">
                        <Link to={`/products/${p.id}`} className="group block aspect-square overflow-hidden bg-beige">
                          <img src={p.img} alt={p.name} className="zoom-img h-full w-full object-cover" />
                        </Link>
                        <button type="button" onClick={() => remove(p.id)} className="absolute right-2 top-2 bg-white/90 p-1.5 hover:bg-ink hover:text-white" aria-label={`Remove ${p.name}`}>
                          <X size={14} />
                        </button>
                      </div>
                      <Link to={`/products/${p.id}`} className="mt-3 block font-display text-lg text-ink hover:text-accent">
                        {p.name}
                      </Link>
                    </th>
                  ))}
                  {items.length < COMPARE_LIMIT && (
                    <th className="p-0 pb-6 align-top">
                      <Link to="/products" className="flex aspect-square flex-col items-center justify-center gap-2 border border-dashed border-line text-xs uppercase tracking-[0.14em] text-muted hover:border-ink hover:text-ink">
                        <Plus size={20} /> Add product
                      </Link>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([label, get]) => (
                  <tr key={label} className="border-t border-line">
                    <th className="py-4 pr-4 text-left text-xs font-medium uppercase tracking-[0.14em] text-muted">{label}</th>
                    {items.map((p) => (
                      <td key={p.id} className="py-4 pr-4 text-ink">
                        {get(p) || "—"}
                      </td>
                    ))}
                    {items.length < COMPARE_LIMIT && <td />}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

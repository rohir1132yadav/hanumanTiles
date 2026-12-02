import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Reveal from "../components/ui/Reveal";
import { PageHero, SectionHeading } from "../components/ui/Basics";
import { useProducts } from "../context/ProductsContext";
import { SECTIONS, buildCollections } from "../config/catalog";
import { IMAGES } from "../config/site";
import { usePageTitle } from "../utils/usePageTitle";

export default function CategoriesPage() {
  usePageTitle("Categories");
  const { products, loading } = useProducts();
  const collections = useMemo(() => buildCollections(products), [products]);
  const sectionCount = (key) => products.filter((p) => p.section === key).length;

  return (
    <>
      <PageHero
        image={IMAGES.categoriesBanner}
        eyebrow="Categories"
        title="Explore our tile collections"
        intro="Choose a category to see every design we currently show online — new products from our showroom appear here automatically."
        crumbs={[{ label: "Home", to: "/" }, { label: "Categories" }]}
      />

      <section className="bg-paper">
        <div className="container-site py-20 lg:py-24">
          <div className="grid gap-x-6 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c, i) => (
              <Reveal key={c.slug} delay={(i % 3) * 90}>
                <Link to={`/products?category=${c.slug}`} className="group block">
                  <div className="relative aspect-[4/3] overflow-hidden bg-beige">
                    <img src={c.cover} alt={c.name} loading="lazy" className="zoom-img h-full w-full object-cover" />
                    <span className="absolute left-4 top-4 bg-paper/95 px-3 py-1 text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">
                      {loading ? "…" : c.count > 0 ? `${c.count} design${c.count === 1 ? "" : "s"}` : "In showroom"}
                    </span>
                  </div>
                  <h2 className="mt-5 font-display text-2xl transition group-hover:text-accent">{c.name}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{c.description}</p>
                  <span className="link-line mt-4 text-ink">
                    Explore <ArrowRight size={13} />
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-ink">
        <div className="container-site py-20 lg:py-24">
          <SectionHeading eyebrow="Shop by range" title="Our product ranges" light />
          <div className="grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
            {SECTIONS.filter((s) => s.key !== "accessories" || sectionCount(s.key)).map((s) => (
              <Link key={s.key} to={`/products?section=${s.key}`} className="group bg-ink p-8 transition hover:bg-ink-soft">
                <div className="aspect-square overflow-hidden">
                  <img src={s.image} alt="" loading="lazy" className="zoom-img h-full w-full object-cover" />
                </div>
                <h3 className="mt-6 font-display text-2xl !text-white">{s.label}</h3>
                <p className="mt-2 text-sm text-white/60">{s.blurb}</p>
                <p className="mt-4 text-[0.65rem] uppercase tracking-[0.2em] text-beige">
                  {sectionCount(s.key)} product{sectionCount(s.key) === 1 ? "" : "s"} online
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

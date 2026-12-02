import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Reveal from "../components/ui/Reveal";
import Lightbox from "../components/ui/Lightbox";
import { EmptyState, ProductCardSkeleton, SectionHeading } from "../components/ui/Basics";
import ProductCard from "../components/product/ProductCard";
import { ProjectsSection, ShowroomGallery, SocialStrip, Testimonials, VisitShowroom, WhyChooseUs } from "../components/sections/Sections";
import { useProducts } from "../context/ProductsContext";
import { FINISHES, IMAGES, INSPIRATION, ROOMS, SITE } from "../config/site";
import { COLLECTIONS, SECTIONS } from "../config/catalog";
import { usePageTitle } from "../utils/usePageTitle";
import { waLink } from "../utils/whatsapp";

const toQuery = (params) => new URLSearchParams(params).toString();

function Hero({ productCount }) {
  return (
    <section className="relative overflow-hidden bg-paper">
      <div className="container-site grid items-center gap-10 pb-16 pt-10 lg:min-h-[calc(100vh-108px)] lg:grid-cols-[0.95fr_1.15fr] lg:gap-16 lg:py-12">
        <div className="relative z-10 order-2 lg:order-1">
          <p className="eyebrow animate-fade-up">Premium tiles collection</p>
          <h1 className="animate-fade-up mt-5 font-display text-[2.6rem] leading-[1.04] sm:text-6xl xl:text-[4.6rem]" style={{ animationDelay: "80ms" }}>
            Transform your space with <em className="text-accent">timeless</em> elegance
          </h1>
          <p className="animate-fade-up mt-6 max-w-lg text-[15px] leading-relaxed text-muted sm:text-base" style={{ animationDelay: "160ms" }}>
            Vitrified, ceramic and porcelain tiles, natural marble and granite, and sanitary ware — chosen for homes, shops and projects across Bhadohi and beyond.
          </p>
          <div className="animate-fade-up mt-9 flex flex-wrap gap-3" style={{ animationDelay: "240ms" }}>
            <Link to="/categories" className="btn btn-primary">
              Explore Collections <ArrowRight size={16} />
            </Link>
            <Link to="/contact" className="btn btn-outline">
              Contact Us
            </Link>
          </div>
          <dl className="animate-fade-up mt-12 grid max-w-md grid-cols-3 border-t border-line pt-6" style={{ animationDelay: "320ms" }}>
            <div>
              <dt className="text-[0.62rem] uppercase tracking-[0.18em] text-muted">Designs online</dt>
              <dd className="mt-1 font-display text-2xl text-ink">{productCount > 0 ? productCount : "New"}</dd>
            </div>
            <div className="border-x border-line px-4">
              <dt className="text-[0.62rem] uppercase tracking-[0.18em] text-muted">Ranges</dt>
              <dd className="mt-1 font-display text-2xl text-ink">4</dd>
            </div>
            <div className="pl-4">
              <dt className="text-[0.62rem] uppercase tracking-[0.18em] text-muted">Sales</dt>
              <dd className="mt-1 font-display text-lg leading-8 text-ink">Retail & bulk</dd>
            </div>
          </dl>
        </div>

        <div className="relative order-1 lg:order-2">
          <div className="relative aspect-[4/3] overflow-hidden sm:aspect-[16/11] lg:aspect-auto lg:h-[min(78vh,760px)]">
            <img src={IMAGES.hero} alt="Living room with light stone floor and feature wall" className="animate-fade-in h-full w-full object-cover" fetchpriority="high" />
          </div>
          <div className="absolute -bottom-8 left-4 hidden w-40 border-[6px] border-paper shadow-xl sm:block lg:-left-14 lg:bottom-14 lg:w-52">
            <img src={IMAGES.heroDetail} alt="Close-up of a gold-veined marble-look tile" className="aspect-square w-full object-cover" />
            <p className="bg-paper px-1 pt-2 text-[0.6rem] uppercase tracking-[0.18em] text-muted">In store · marble look</p>
          </div>
          <span className="absolute right-0 top-1/2 hidden origin-right -translate-y-1/2 translate-x-1/2 rotate-90 text-[0.62rem] uppercase tracking-[0.4em] text-muted xl:block" style={{ right: "-1.2rem" }}>
            {SITE.address.city} · {SITE.address.state}
          </span>
        </div>
      </div>
    </section>
  );
}

const HOME_COLLECTIONS = ["vitrified-tiles", "ceramic-tiles", "porcelain-tiles", "wall-tiles", "floor-tiles", "marble-granite", "sanitary-ware"];
// editorial grid spans for the 7 tiles (lg screens)
const COLLECTION_SPANS = [
  "lg:col-span-5 lg:row-span-2",
  "lg:col-span-4",
  "lg:col-span-3",
  "lg:col-span-3",
  "lg:col-span-4",
  "lg:col-span-6",
  "lg:col-span-6",
];

function Collections({ products, loading }) {
  const items = HOME_COLLECTIONS.map((slug) => COLLECTIONS.find((c) => c.slug === slug));
  return (
    <section className="bg-paper">
      <div className="container-site py-20 lg:py-28">
        <SectionHeading
          eyebrow="Shop by category"
          title="Explore our collections"
          intro="From everyday vitrified floors to statement porcelain slabs and natural stone."
          action={
            <Link to="/categories" className="link-line text-ink">
              All categories <ArrowRight size={14} />
            </Link>
          }
        />
        <div className="grid auto-rows-[240px] grid-cols-1 gap-4 sm:grid-cols-2 lg:auto-rows-[260px] lg:grid-cols-12">
          {items.map((c, i) => {
            const count = products.filter(c.match).length;
            return (
              <Reveal key={c.slug} delay={(i % 3) * 90} className={`${COLLECTION_SPANS[i]} ${i === 0 ? "sm:row-span-2" : ""}`}>
                <Link to={`/products?category=${c.slug}`} className="group relative block h-full overflow-hidden bg-beige">
                  <img src={c.image} alt={c.name} loading="lazy" className="zoom-img h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6">
                    <div>
                      <p className="text-[0.62rem] uppercase tracking-[0.2em] text-beige">{loading ? " " : count > 0 ? `${count} design${count === 1 ? "" : "s"}` : "See in showroom"}</p>
                      <h3 className={`mt-1 font-display !text-white ${i === 0 ? "text-3xl" : "text-2xl"}`}>{c.name}</h3>
                    </div>
                    <span className="link-line shrink-0 text-white">
                      Explore <ArrowRight size={13} />
                    </span>
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Trending({ products, loading, error, reload }) {
  const list = useMemo(() => {
    // featured products first, topped up with the newest ones
    return [...products.filter((p) => p.featured), ...products.filter((p) => !p.featured)].slice(0, 5);
  }, [products]);

  return (
    <section className="bg-beige-soft">
      <div className="container-site py-20 lg:py-24">
        <SectionHeading
          eyebrow="Trending now"
          title="Trending tile collections"
          intro="The designs customers are asking about this season."
          action={
            <Link to="/products" className="link-line text-ink">
              View all products <ArrowRight size={14} />
            </Link>
          }
        />
        {loading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <EmptyState title="Products are taking a moment" text={error}>
            <button type="button" onClick={reload} className="btn btn-primary">
              Try again
            </button>
          </EmptyState>
        ) : list.length === 0 ? (
          <EmptyState title="New designs are on their way" text="Our online catalogue is being updated. Visit the showroom or message us on WhatsApp for the latest designs and prices.">
            <a href={waLink("Hello Hanuman Tiles, please share your latest designs.")} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
              Ask on WhatsApp
            </a>
            <Link to="/gallery" className="btn btn-outline">
              See showroom photos
            </Link>
          </EmptyState>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 sm:overflow-visible sm:px-0 md:grid-cols-3 xl:grid-cols-5">
            {list.map((p, i) => (
              <div key={p.id} className="w-[72%] shrink-0 snap-start sm:w-auto">
                <ProductCard product={p} priority={i < 2} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Rooms({ products }) {
  const count = (room) => products.filter((p) => (p.rooms || []).includes(room)).length;
  return (
    <section className="bg-paper">
      <div className="container-site py-20 lg:py-28">
        <SectionHeading eyebrow="Explore by room" title="Find the perfect tiles for every space" align="center" />
        <div className="grid gap-4 md:grid-cols-6">
          {ROOMS.map((r, i) => {
            const n = count(r.room);
            return (
              <Reveal key={r.room} delay={(i % 3) * 90} className={i < 2 ? "md:col-span-3" : "md:col-span-2"}>
                <Link to={`/products?${toQuery({ room: r.room })}`} className={`group relative block overflow-hidden ${i < 2 ? "aspect-[16/10]" : "aspect-[4/5] md:aspect-[4/4.6]"}`}>
                  <img src={r.image} alt={`${r.title} interior`} loading="lazy" className="zoom-img h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-black/25 transition duration-500 group-hover:bg-black/40" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white">
                    <h3 className="font-display text-3xl !text-white lg:text-4xl">{r.title}</h3>
                    <span className="link-line mt-4 text-white">
                      {n > 0 ? `${n} design${n === 1 ? "" : "s"}` : "Explore"} <ArrowRight size={13} />
                    </span>
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Finishes() {
  return (
    <section className="bg-ink">
      <div className="container-site py-20 lg:py-24">
        <SectionHeading eyebrow="Surfaces" title="Discover different tile finishes" light intro="Every finish changes how light, colour and texture feel in a room." />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {FINISHES.map((f, i) => (
            <Reveal key={f.title} delay={i * 70}>
              <Link to={`/products?${toQuery(f.params)}`} className="group block">
                <div className={`overflow-hidden ${i % 2 ? "aspect-[3/4] lg:mt-10" : "aspect-[3/4]"}`}>
                  <img src={f.image} alt={`${f.title} finish texture`} loading="lazy" className="zoom-img h-full w-full object-cover" />
                </div>
                <h3 className="mt-4 font-display text-xl !text-white">{f.title} Finish</h3>
                <p className="mt-1 text-xs leading-relaxed text-white/55">{f.note}</p>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Inspiration() {
  const items = INSPIRATION.slice(0, 6);
  const [open, setOpen] = useState(null);
  return (
    <section className="bg-paper">
      <div className="container-site py-20 lg:py-28">
        <SectionHeading
          eyebrow="Room inspiration"
          title="Inspiration for your dream home"
          action={
            <Link to="/inspiration" className="link-line text-ink">
              More inspiration <ArrowRight size={14} />
            </Link>
          }
        />
        <div className="masonry">
          {items.map((it, i) => (
            <button key={it.src} type="button" onClick={() => setOpen(i)} className="group relative block w-full overflow-hidden text-left" aria-label={`Open: ${it.title}`}>
              <img src={it.src} alt={it.title} loading="lazy" className={`zoom-img w-full object-cover ${["aspect-[4/5]", "aspect-[4/3]", "aspect-square", "aspect-[3/4]"][i % 4]}`} />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 opacity-0 transition duration-500 group-hover:opacity-100">
                <span className="block text-[0.62rem] uppercase tracking-[0.2em] text-beige">{it.room}</span>
                <span className="font-display text-lg text-white">{it.title}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <Lightbox items={items.map((x) => ({ src: x.src, title: x.title, caption: x.room }))} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </section>
  );
}

function AboutTeaser() {
  return (
    <section className="bg-paper">
      <div className="container-site grid items-center gap-12 pb-20 lg:grid-cols-2 lg:gap-20 lg:pb-28">
        <Reveal className="relative">
          <img src={IMAGES.about} alt="Designer tile panels at the Hanuman Tiles showroom" loading="lazy" className="aspect-[4/5] w-full object-cover" />
          <div className="absolute -bottom-6 -right-2 hidden bg-accent px-8 py-6 text-white sm:block lg:-right-8">
            <p className="font-display text-3xl">{SECTIONS.length - 1}</p>
            <p className="text-[0.62rem] uppercase tracking-[0.2em] text-white/80">product ranges</p>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <p className="eyebrow">About Hanuman Tiles</p>
          <h2 className="mt-3 font-display text-3xl leading-tight sm:text-4xl lg:text-5xl">Your destination for beautiful spaces</h2>
          <p className="mt-6 text-[15px] leading-relaxed text-muted">
            {SITE.name} is a showroom on Gyanpur Road in Saraiya, Bhadohi, bringing tiles, marble, granite and sanitary ware together under one roof — so you can plan a
            whole home, from the parking to the bathroom, in one visit.
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">
            We serve home owners, builders and contractors, retail and wholesale. Every design online is one you can see in person, and we help work out sizes, shades and
            quantities before you order.
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-4 border-t border-line pt-8 text-sm">
            {SECTIONS.slice(0, 4).map((s) => (
              <li key={s.key} className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 bg-accent" /> {s.label}
              </li>
            ))}
          </ul>
          <Link to="/about" className="btn btn-primary mt-10">
            Learn More <ArrowRight size={16} />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

export default function HomePage() {
  usePageTitle("");
  const { products, loading, error, reload } = useProducts();

  return (
    <>
      <Hero productCount={products.length} />
      <Collections products={products} loading={loading} />
      <Trending products={products} loading={loading} error={error} reload={reload} />
      <Rooms products={products} />
      <WhyChooseUs />
      <Finishes />
      <Inspiration />
      <AboutTeaser />
      <ShowroomGallery />
      <ProjectsSection />
      <Testimonials />
      <SocialStrip />
      <VisitShowroom />
      <div className="bg-paper">
        <div className="container-site flex flex-col items-start justify-between gap-6 border-t border-line py-12 sm:flex-row sm:items-center">
          <p className="font-display text-2xl text-ink sm:text-3xl">Planning a large project?</p>
          <Link to="/contact#bulk" className="link-line text-ink">
            Request a bulk quote <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </>
  );
}

import { useMemo, useState } from "react";
import { Expand, Camera } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { EmptyState, PageHero } from "../components/ui/Basics";
import Lightbox from "../components/ui/Lightbox";
import { useProducts } from "../context/ProductsContext";
import { GALLERY, IMAGES, PROJECTS } from "../config/site";
import { sectionLabel } from "../config/catalog";
import { usePageTitle } from "../utils/usePageTitle";
import { waLink } from "../utils/whatsapp";

const TABS = ["All Images", "Showroom", "Products", "Marble & Granite", "Sanitary Ware", "Customer Projects"];
const RATIOS = ["aspect-[4/5]", "aspect-square", "aspect-[3/4]", "aspect-[4/3]"];

export default function GalleryPage() {
  usePageTitle("Gallery");
  const { products } = useProducts();
  const [tab, setTab] = useState("All Images");
  const [open, setOpen] = useState(null);

  // showroom photos + live product photos from the admin panel + customer projects
  const all = useMemo(() => {
    const live = products.slice(0, 24).map((p) => ({
      src: p.img,
      title: p.name,
      tag: p.section === "marble" || p.section === "granite" ? "Marble & Granite" : p.section === "sanitary" ? "Sanitary Ware" : "Products",
      caption: sectionLabel(p.section),
    }));
    const projects = PROJECTS.map((p) => ({ src: p.image, title: p.title, tag: "Customer Projects", caption: `${p.room} · ${p.category}` }));
    const seen = new Set();
    return [...GALLERY.map((g) => ({ ...g, caption: g.tag })), ...live, ...projects].filter((x) => x.src && !seen.has(x.src) && seen.add(x.src));
  }, [products]);

  const items = tab === "All Images" ? all : all.filter((x) => x.tag === tab);

  return (
    <>
      <PageHero
        image={IMAGES.showroomAlt}
        eyebrow="Gallery"
        title="A glimpse of Hanuman Tiles"
        intro="Our showroom, the designs on display, natural stone in stock and sanitary ware — photographed in Bhadohi."
        crumbs={[{ label: "Home", to: "/" }, { label: "Gallery" }]}
      />

      <section className="bg-paper">
        <div className="container-site py-14 lg:py-20">
          <div className="-mx-4 mb-10 flex gap-2 overflow-x-auto px-4 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0" role="tablist">
            {TABS.map((t) => {
              const n = t === "All Images" ? all.length : all.filter((x) => x.tag === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => {
                    setTab(t);
                    setOpen(null);
                  }}
                  className={`shrink-0 border px-5 py-2.5 text-xs font-medium uppercase tracking-[0.14em] transition ${tab === t ? "border-ink bg-ink text-white" : "border-line text-body hover:border-ink"}`}
                >
                  {t} <span className="ml-1 opacity-60">{n}</span>
                </button>
              );
            })}
          </div>

          {items.length === 0 ? (
            <EmptyState icon={Camera} title={tab === "Customer Projects" ? "Customer projects coming soon" : "No photos yet"} text="Tiled your home or shop with us? Send us photos and we will feature your project here (with your permission).">
              <a href={waLink("Hello Hanuman Tiles, I would like to share photos of my finished project.")} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
                <FaWhatsapp size={17} /> Share your photos
              </a>
            </EmptyState>
          ) : (
            <div className="masonry" key={tab}>
              {items.map((it, i) => (
                <button key={it.src} type="button" onClick={() => setOpen(i)} className="animate-fade-in group relative block w-full overflow-hidden bg-beige text-left" aria-label={`Open: ${it.title}`}>
                  <img src={it.src} alt={it.title} loading="lazy" className={`zoom-img w-full object-cover ${RATIOS[i % RATIOS.length]}`} />
                  <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-transparent to-transparent p-5 opacity-0 transition duration-500 group-hover:opacity-100">
                    <span className="text-[0.62rem] uppercase tracking-[0.2em] text-beige">{it.caption}</span>
                    <span className="mt-1 font-display text-lg text-white">{it.title}</span>
                  </span>
                  <Expand size={16} className="absolute right-4 top-4 text-white opacity-0 transition group-hover:opacity-100" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
      <Lightbox items={items} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </>
  );
}

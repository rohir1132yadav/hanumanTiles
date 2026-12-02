import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Expand } from "lucide-react";
import { PageHero } from "../components/ui/Basics";
import Lightbox from "../components/ui/Lightbox";
import { IMAGES, INSPIRATION } from "../config/site";
import { usePageTitle } from "../utils/usePageTitle";

const TABS = ["All", "Living Room", "Bedroom", "Kitchen", "Bathroom", "Outdoor"];
const RATIOS = ["aspect-[4/5]", "aspect-[4/3]", "aspect-[3/4]", "aspect-square", "aspect-[5/6]"];

export default function InspirationPage() {
  usePageTitle("Room Inspiration");
  const [tab, setTab] = useState("All");
  const [open, setOpen] = useState(null);
  const items = useMemo(() => (tab === "All" ? INSPIRATION : INSPIRATION.filter((x) => x.room === tab)), [tab]);

  return (
    <>
      <PageHero
        image={IMAGES.inspirationBanner}
        eyebrow="Room inspiration"
        title="Find inspiration for your dream home"
        intro="Ideas for living rooms, bedrooms, kitchens, bathrooms and outdoor spaces. Like a look? Ask us for tiles that create it."
        crumbs={[{ label: "Home", to: "/" }, { label: "Room Inspiration" }]}
      />

      <section className="bg-paper">
        <div className="container-site py-14 lg:py-20">
          <div className="-mx-4 mb-10 flex gap-2 overflow-x-auto px-4 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0" role="tablist">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`shrink-0 border px-5 py-2.5 text-xs font-medium uppercase tracking-[0.14em] transition ${tab === t ? "border-ink bg-ink text-white" : "border-line text-body hover:border-ink"}`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="masonry" key={tab}>
            {items.map((it, i) => (
              <button key={it.src} type="button" onClick={() => setOpen(i)} className="animate-fade-in group relative block w-full overflow-hidden text-left" aria-label={`Open: ${it.title}`}>
                <img src={it.src} alt={it.title} loading="lazy" className={`zoom-img w-full object-cover ${RATIOS[i % RATIOS.length]}`} />
                <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-transparent to-transparent p-5 opacity-0 transition duration-500 group-hover:opacity-100">
                  <span className="text-[0.62rem] uppercase tracking-[0.2em] text-beige">{it.room}</span>
                  <span className="mt-1 font-display text-lg text-white">{it.title}</span>
                </span>
                <Expand size={16} className="absolute right-4 top-4 text-white opacity-0 transition group-hover:opacity-100" />
              </button>
            ))}
          </div>

          <div className="mt-16 flex flex-col items-center gap-4 border-t border-line pt-12 text-center">
            <p className="font-display text-2xl sm:text-3xl">Found a look you love?</p>
            <p className="max-w-md text-sm text-muted">Show us the photo in the showroom or on WhatsApp and we will suggest tiles and stone to recreate it.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              <Link to={tab === "All" ? "/products" : `/products?room=${encodeURIComponent(tab)}`} className="btn btn-primary">
                Shop {tab === "All" ? "all products" : `${tab.toLowerCase()} tiles`} <ArrowRight size={15} />
              </Link>
              <Link to="/contact" className="btn btn-outline">
                Book a showroom visit
              </Link>
            </div>
          </div>
        </div>
      </section>
      <Lightbox items={items.map((x) => ({ src: x.src, title: x.title, caption: x.room }))} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </>
  );
}

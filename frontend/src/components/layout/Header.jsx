import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, Mail, MapPin, Menu, Phone, Search, ShoppingBag, User, X, ArrowRight } from "lucide-react";
import { FaFacebookF, FaInstagram, FaWhatsapp } from "react-icons/fa";
import Logo from "./Logo";
import SearchOverlay from "./SearchOverlay";
import { SITE } from "../../config/site";
import { SECTIONS, buildCollections } from "../../config/catalog";
import { useProducts } from "../../context/ProductsContext";
import { useCart } from "../../context/useCart";
import { waLink } from "../../utils/whatsapp";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/products", label: "Products", menu: "products" },
  { to: "/categories", label: "Categories", menu: "categories" },
  { to: "/inspiration", label: "Room Inspiration" },
  { to: "/gallery", label: "Gallery" },
  { to: "/about", label: "About Us" },
  { to: "/contact", label: "Contact Us" },
];

function AnnouncementBar() {
  return (
    <div className="bg-ink text-[0.72rem] text-white/75">
      <div className="container-site flex h-9 items-center justify-between gap-4">
        <p className="truncate tracking-[0.08em]">
          <span className="hidden sm:inline">Welcome to {SITE.name} · </span>
          <MapPin size={12} className="-mt-0.5 mr-1 inline" />
          {SITE.address.city}, {SITE.address.state}
        </p>
        <div className="flex shrink-0 items-center gap-5">
          <a href={SITE.phoneHref} className="flex items-center gap-1.5 transition hover:text-white">
            <Phone size={12} /> {SITE.phone}
          </a>
          <a href={waLink()} target="_blank" rel="noreferrer" className="hidden items-center gap-1.5 transition hover:text-white sm:flex">
            <FaWhatsapp size={13} /> WhatsApp
          </a>
          <a href={`mailto:${SITE.email}`} className="hidden items-center gap-1.5 transition hover:text-white lg:flex">
            <Mail size={12} /> {SITE.email}
          </a>
          {SITE.social.instagram && (
            <a href={SITE.social.instagram} target="_blank" rel="noreferrer" aria-label="Instagram" className="hidden transition hover:text-white md:block">
              <FaInstagram size={13} />
            </a>
          )}
          {SITE.social.facebook && (
            <a href={SITE.social.facebook} target="_blank" rel="noreferrer" aria-label="Facebook" className="hidden transition hover:text-white md:block">
              <FaFacebookF size={12} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function ProductsMenu({ counts }) {
  return (
    <div className="grid grid-cols-[1fr_1.1fr] gap-8 p-8">
      <ul className="space-y-1">
        <li>
          <Link to="/products" className="group flex items-center justify-between py-2 font-display text-lg text-ink">
            All Products <ArrowRight size={16} className="text-muted transition group-hover:translate-x-1 group-hover:text-accent" />
          </Link>
        </li>
        {SECTIONS.filter((s) => s.key !== "accessories" || counts[s.key]).map((s) => (
          <li key={s.key}>
            <Link to={`/products?section=${s.key}`} className="group flex items-center justify-between py-2 text-[15px] text-body transition hover:text-accent">
              {s.label}
              <span className="text-xs text-muted">{counts[s.key] || 0}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/products?sort=featured" className="group relative block overflow-hidden">
        <img src={SECTIONS[0].image} alt="" className="zoom-img h-full min-h-56 w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
        <div className="absolute bottom-0 p-5 text-white">
          <p className="text-[0.65rem] uppercase tracking-[0.2em] text-beige">New in store</p>
          <p className="mt-1 font-display text-xl">Featured designs</p>
        </div>
      </Link>
    </div>
  );
}

function CategoriesMenu({ collections }) {
  const shown = collections.slice(0, 10);
  return (
    <div className="grid grid-cols-[1.3fr_1fr] gap-8 p-8">
      <ul className="grid grid-cols-2 gap-x-8 gap-y-1">
        {shown.map((c) => (
          <li key={c.slug}>
            <Link to={`/products?category=${c.slug}`} className="flex items-center justify-between py-2 text-[15px] text-body transition hover:text-accent">
              {c.name}
              <span className="text-xs text-muted">{c.count}</span>
            </Link>
          </li>
        ))}
        <li className="col-span-2 mt-3 border-t border-line pt-4">
          <Link to="/categories" className="link-line text-ink">
            View all categories <ArrowRight size={14} />
          </Link>
        </li>
      </ul>
      <div className="grid grid-cols-2 gap-3">
        {collections.slice(0, 4).map((c) => (
          <Link key={c.slug} to={`/products?category=${c.slug}`} className="group relative block aspect-square overflow-hidden">
            <img src={c.cover} alt="" className="zoom-img h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/25 transition group-hover:bg-black/40" />
            <span className="absolute bottom-2 left-3 font-display text-sm text-white">{c.name}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function MobileDrawer({ open, onClose, counts, collections, onSearch }) {
  const [expanded, setExpanded] = useState(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] xl:hidden" role="dialog" aria-modal="true">
      <div className="animate-fade-in absolute inset-0 bg-black/50" onClick={onClose} />
      <aside className="animate-drawer absolute right-0 top-0 flex h-full w-[88%] max-w-sm flex-col bg-paper">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <Logo />
          <button type="button" onClick={onClose} className="p-2" aria-label="Close menu">
            <X size={22} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            onSearch();
          }}
          className="mx-5 mt-5 flex items-center gap-3 border border-line bg-white px-4 py-3 text-left text-sm text-muted"
        >
          <Search size={16} /> Search tiles, marble, basins…
        </button>
        <nav className="flex-1 overflow-y-auto px-5 py-4">
          {LINKS.map((l) =>
            l.menu ? (
              <div key={l.to} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === l.menu ? null : l.menu)}
                  className="flex w-full items-center justify-between py-4 font-display text-xl text-ink"
                  aria-expanded={expanded === l.menu}
                >
                  {l.label}
                  <ChevronDown size={18} className={`transition ${expanded === l.menu ? "rotate-180" : ""}`} />
                </button>
                {expanded === l.menu && (
                  <ul className="animate-drop pb-4">
                    <li>
                      <Link to={l.to} className="block py-2 text-sm font-medium text-ink">
                        {l.menu === "products" ? "All Products" : "All Categories"}
                      </Link>
                    </li>
                    {(l.menu === "products"
                      ? SECTIONS.filter((s) => s.key !== "accessories" || counts[s.key]).map((s) => ({ to: `/products?section=${s.key}`, label: s.label, n: counts[s.key] || 0 }))
                      : collections.map((c) => ({ to: `/products?category=${c.slug}`, label: c.name, n: c.count }))
                    ).map((x) => (
                      <li key={x.to}>
                        <Link to={x.to} className="flex justify-between py-2 text-sm text-body">
                          {x.label} <span className="text-muted">{x.n}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `block border-b border-line py-4 font-display text-xl ${isActive ? "text-accent" : "text-ink"}`}>
                {l.label}
              </NavLink>
            )
          )}
        </nav>
        <div className="space-y-3 border-t border-line p-5">
          <a href={waLink("Hello Hanuman Tiles, I have an enquiry.")} target="_blank" rel="noreferrer" className="btn btn-whatsapp w-full">
            <FaWhatsapp size={18} /> Chat on WhatsApp
          </a>
          <a href={SITE.phoneHref} className="btn btn-outline w-full">
            <Phone size={16} /> {SITE.phone}
          </a>
        </div>
      </aside>
    </div>
  );
}

export default function Header() {
  const { products } = useProducts();
  const { totalItems } = useCart();
  const location = useLocation();
  const [menu, setMenu] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const closeSearch = useCallback(() => setSearch(false), []);

  const counts = useMemo(() => {
    const c = {};
    for (const p of products) c[p.section] = (c[p.section] || 0) + 1;
    return c;
  }, [products]);
  const collections = useMemo(() => buildCollections(products), [products]);

  // close menus when the page changes
  const pageKey = location.pathname + location.search;
  const [lastPage, setLastPage] = useState(pageKey);
  if (pageKey !== lastPage) {
    setLastPage(pageKey);
    setMenu(null);
    setDrawer(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Ctrl/⌘ + K opens search
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <AnnouncementBar />
      <header className={`sticky top-0 z-50 border-b bg-paper/95 backdrop-blur transition-shadow ${scrolled ? "border-line shadow-[0_6px_24px_-18px_rgba(0,0,0,0.35)]" : "border-transparent"}`} onMouseLeave={() => setMenu(null)}>
        <div className="container-site flex h-[72px] items-center justify-between gap-6">
          <Logo />

          <nav className="hidden h-full items-center gap-6 xl:flex 2xl:gap-8" aria-label="Main">
            {LINKS.map((l) => (
              <div key={l.to} className="relative flex h-full items-center" onMouseEnter={() => setMenu(l.menu || null)}>
                <NavLink
                  to={l.to}
                  end={l.end}
                  onFocus={() => setMenu(l.menu || null)}
                  className={({ isActive }) =>
                    `relative flex items-center gap-1 whitespace-nowrap py-2 text-[0.76rem] font-medium uppercase tracking-[0.1em] transition hover:text-accent ${isActive ? "text-accent" : "text-ink"}`
                  }
                >
                  {l.label}
                  {l.menu && <ChevronDown size={14} className={`transition ${menu === l.menu ? "rotate-180" : ""}`} />}
                </NavLink>
              </div>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            <button type="button" onClick={() => setSearch(true)} className="p-2.5 text-ink transition hover:text-accent" aria-label="Search">
              <Search size={20} strokeWidth={1.6} />
            </button>
            <Link to="/cart" className="relative p-2.5 text-ink transition hover:text-accent" aria-label={`Enquiry cart, ${totalItems} items`}>
              <ShoppingBag size={20} strokeWidth={1.6} />
              {totalItems > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
                  {totalItems > 99 ? "99+" : totalItems}
                </span>
              )}
            </Link>
            <Link to="/login" className="hidden p-2.5 text-ink transition hover:text-accent sm:block" aria-label="Account">
              <User size={20} strokeWidth={1.6} />
            </Link>
            <a href={waLink("Hello Hanuman Tiles, I have an enquiry.")} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm ml-2 hidden 2xl:inline-flex">
              <FaWhatsapp size={16} /> WhatsApp
            </a>
            <button type="button" onClick={() => setDrawer(true)} className="p-2.5 text-ink xl:hidden" aria-label="Open menu">
              <Menu size={24} strokeWidth={1.6} />
            </button>
          </div>
        </div>

        {menu && (
          <div className="animate-drop absolute inset-x-0 top-full hidden border-t border-line bg-paper shadow-[0_24px_40px_-24px_rgba(0,0,0,0.35)] xl:block">
            <div className="container-site">{menu === "products" ? <ProductsMenu counts={counts} /> : <CategoriesMenu collections={collections} />}</div>
          </div>
        )}
      </header>

      <MobileDrawer open={drawer} onClose={() => setDrawer(false)} counts={counts} collections={collections} onSearch={() => setSearch(true)} />
      <SearchOverlay open={search} onClose={closeSearch} />
    </>
  );
}

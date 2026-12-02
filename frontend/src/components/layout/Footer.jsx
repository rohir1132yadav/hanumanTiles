import { Link } from "react-router-dom";
import { Mail, MapPin, Phone, ArrowUpRight, Star } from "lucide-react";
import { FaFacebookF, FaInstagram, FaWhatsapp, FaYoutube } from "react-icons/fa";
import Logo from "./Logo";
import { SITE, fullAddress } from "../../config/site";
import { COLLECTIONS } from "../../config/catalog";
import { waLink } from "../../utils/whatsapp";

const QUICK = [
  { to: "/products", label: "All Products" },
  { to: "/categories", label: "Categories" },
  { to: "/inspiration", label: "Room Inspiration" },
  { to: "/gallery", label: "Gallery" },
  { to: "/about", label: "About Us" },
  { to: "/contact", label: "Contact Us" },
  { to: "/tile-calculator", label: "Tile Calculator" },
  { to: "/compare", label: "Compare Products" },
];

export default function Footer() {
  const socials = [
    { href: waLink(), icon: FaWhatsapp, label: "WhatsApp" },
    { href: SITE.social.instagram, icon: FaInstagram, label: "Instagram" },
    { href: SITE.social.facebook, icon: FaFacebookF, label: "Facebook" },
    { href: SITE.social.youtube, icon: FaYoutube, label: "YouTube" },
    { href: SITE.reviewsUrl, icon: Star, label: "Google review" },
    { href: `mailto:${SITE.email}`, icon: Mail, label: "E-mail" },
  ].filter((s) => s.href);

  return (
    <footer className="bg-ink text-white/70">
      <div className="container-site grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr] lg:gap-10 lg:py-20">
        <div>
          <Logo light />
          <p className="mt-6 max-w-xs text-sm leading-relaxed">{SITE.description}</p>
          <p className="mt-4 font-display text-lg italic text-beige">“{SITE.tagline}”</p>
          <div className="mt-6 flex gap-2">
            {socials.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className="flex h-10 w-10 items-center justify-center border border-white/15 transition hover:border-white hover:text-white">
                <s.icon size={15} />
              </a>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.2em] !text-white">Quick Links</h3>
          <ul className="mt-6 space-y-3 text-sm">
            {QUICK.map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="transition hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.2em] !text-white">Product Categories</h3>
          <ul className="mt-6 space-y-3 text-sm">
            {COLLECTIONS.filter((c) => !c.optional).map((c) => (
              <li key={c.slug}>
                <Link to={`/products?category=${c.slug}`} className="transition hover:text-white">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.2em] !text-white">Visit the Showroom</h3>
          <ul className="mt-6 space-y-4 text-sm">
            <li className="flex gap-3">
              <MapPin size={16} className="mt-0.5 shrink-0 text-beige" />
              <a href={SITE.directions} target="_blank" rel="noreferrer" className="transition hover:text-white">
                {fullAddress()}
              </a>
            </li>
            <li className="flex gap-3">
              <Phone size={16} className="mt-0.5 shrink-0 text-beige" />
              <a href={SITE.phoneHref} className="transition hover:text-white">
                {SITE.phone}
              </a>
            </li>
            <li className="flex gap-3">
              <FaWhatsapp size={16} className="mt-0.5 shrink-0 text-beige" />
              <a href={waLink()} target="_blank" rel="noreferrer" className="transition hover:text-white">
                Chat on WhatsApp
              </a>
            </li>
            <li className="flex gap-3">
              <Mail size={16} className="mt-0.5 shrink-0 text-beige" />
              <a href={`mailto:${SITE.email}`} className="break-all transition hover:text-white">
                {SITE.email}
              </a>
            </li>
          </ul>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            <a href={SITE.directions} target="_blank" rel="noreferrer" className="link-line text-white">
              Get directions <ArrowUpRight size={14} />
            </a>
            <a href={SITE.reviewsUrl} target="_blank" rel="noreferrer" className="link-line text-white">
              <Star size={14} className="fill-current text-beige" /> Rate us on Google
            </a>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="container-site flex flex-col gap-3 py-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {SITE.name}, {SITE.address.city}. All rights reserved.</p>
          <p className="tracking-[0.14em] uppercase text-white/45">Tiles · Marble · Granite · Sanitary Ware</p>
        </div>
      </div>
    </footer>
  );
}

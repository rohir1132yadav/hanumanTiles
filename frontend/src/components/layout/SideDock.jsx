import { Link } from "react-router-dom";
import { CalendarDays, Mail, Phone, Star } from "lucide-react";
import { FaFacebookF, FaInstagram, FaWhatsapp } from "react-icons/fa";
import { SITE } from "../../config/site";
import { waLink } from "../../utils/whatsapp";

/**
 * White strip stuck to the right edge of the screen with quick contact links.
 * Each icon shows its label on hover (desktop). Empty links are hidden.
 */
export default function SideDock() {
  const items = [
    { to: "/contact#visit", icon: CalendarDays, label: "Book a showroom visit" },
    { href: waLink(`Hello ${SITE.name}, I have an enquiry.`), icon: FaWhatsapp, label: "WhatsApp us", external: true },
    { href: SITE.phoneHref, icon: Phone, label: `Call ${SITE.phone}`, fill: true },
    { href: SITE.social.instagram, icon: FaInstagram, label: "Instagram", external: true },
    { href: SITE.social.facebook, icon: FaFacebookF, label: "Facebook", external: true },
    { href: SITE.reviewsUrl, icon: Star, label: "Rate us on Google", external: true },
    { href: `mailto:${SITE.email}`, icon: Mail, label: SITE.email },
  ].filter((i) => i.to || i.href);

  const cls =
    "group relative flex h-10 w-10 items-center justify-center text-ink transition hover:bg-ink hover:text-white sm:h-12 sm:w-12";

  return (
    <nav
      aria-label="Quick contact"
      className="fixed right-0 top-1/2 z-30 flex -translate-y-1/2 flex-col bg-white py-1 shadow-[0_4px_24px_rgba(0,0,0,0.12)]"
    >
      {items.map((i) => {
        const Icon = i.icon;
        const inner = (
          <>
            <Icon size={19} className={i.fill ? "fill-current" : undefined} strokeWidth={1.8} />
            <span className="pointer-events-none absolute right-full mr-2 hidden whitespace-nowrap bg-ink px-3 py-1.5 text-xs text-white opacity-0 shadow-md transition group-hover:opacity-100 sm:block">
              {i.label}
            </span>
          </>
        );
        return i.to ? (
          <Link key={i.label} to={i.to} className={cls} aria-label={i.label}>
            {inner}
          </Link>
        ) : (
          <a key={i.label} href={i.href} target={i.external ? "_blank" : undefined} rel="noreferrer" className={cls} aria-label={i.label}>
            {inner}
          </a>
        );
      })}
    </nav>
  );
}

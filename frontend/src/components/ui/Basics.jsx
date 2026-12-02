import { Link } from "react-router-dom";
import { ChevronRight, Gem, Handshake, Layers, Sparkles, PackageOpen } from "lucide-react";

/** Heading block used at the top of most sections. */
export function SectionHeading({ eyebrow, title, intro, align = "left", action, light = false }) {
  const center = align === "center";
  return (
    <div className={`mb-10 flex flex-col gap-5 md:mb-14 ${center ? "items-center text-center" : "md:flex-row md:items-end md:justify-between"}`}>
      <div className={center ? "max-w-2xl" : "max-w-2xl"}>
        {eyebrow && <p className={`eyebrow mb-3 ${light ? "!text-beige" : ""}`}>{eyebrow}</p>}
        <h2 className={`font-display text-3xl leading-tight sm:text-4xl lg:text-[2.75rem] ${light ? "!text-white" : ""}`}>{title}</h2>
        {intro && <p className={`mt-4 text-[15px] leading-relaxed ${light ? "text-white/70" : "text-muted"}`}>{intro}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Home › Products › Item */
export function Breadcrumb({ items, light = false }) {
  return (
    <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-1.5 text-xs uppercase tracking-[0.16em] ${light ? "text-white/70" : "text-muted"}`}>
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <ChevronRight size={12} className="opacity-60" />}
          {item.to ? (
            <Link to={item.to} className={`transition ${light ? "hover:text-white" : "hover:text-ink"}`}>
              {item.label}
            </Link>
          ) : (
            <span className={light ? "text-white" : "text-ink"}>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

/** Large image banner at the top of inner pages. */
export function PageHero({ image, eyebrow, title, intro, crumbs, children, height = "min-h-[52vh]" }) {
  return (
    <section className={`relative flex ${height} items-end overflow-hidden bg-ink`}>
      {image && <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/10" />
      <div className="container-site relative pb-12 pt-32 sm:pb-16">
        {crumbs && <Breadcrumb items={crumbs} light />}
        {eyebrow && <p className="eyebrow animate-fade-up mt-6 !text-beige">{eyebrow}</p>}
        <h1 className="animate-fade-up mt-3 max-w-3xl font-display text-4xl leading-[1.08] !text-white sm:text-5xl lg:text-6xl">{title}</h1>
        {intro && <p className="animate-fade-up mt-5 max-w-xl text-[15px] leading-relaxed text-white/80 sm:text-base">{intro}</p>}
        {children}
      </div>
    </section>
  );
}

export function EmptyState({ icon = PackageOpen, title, text, children, className = "" }) {
  const Icon = icon;
  return (
    <div className={`flex flex-col items-center justify-center border border-dashed border-line bg-white px-6 py-16 text-center ${className}`}>
      <Icon size={36} strokeWidth={1.2} className="text-muted" />
      <h3 className="mt-5 font-display text-2xl">{title}</h3>
      {text && <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">{text}</p>}
      {children && <div className="mt-7 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-[4/5] w-full" />
      <div className="skeleton mt-4 h-4 w-3/4" />
      <div className="skeleton mt-2 h-3 w-1/2" />
      <div className="skeleton mt-4 h-10 w-full" />
    </div>
  );
}

const ICONS = { gem: Gem, layers: Layers, handshake: Handshake, sparkles: Sparkles };
/** Line icon by name (used by the "Why choose us" lists). */
export function FeatureIcon({ name, ...props }) {
  const Icon = ICONS[name] || Sparkles;
  return <Icon {...props} />;
}

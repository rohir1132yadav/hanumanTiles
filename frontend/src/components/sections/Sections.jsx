import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Clock, Mail, MapPin, Phone, Quote, Star, Camera } from "lucide-react";
import { FaInstagram, FaWhatsapp } from "react-icons/fa";
import Reveal from "../ui/Reveal";
import Lightbox from "../ui/Lightbox";
import { FeatureIcon, SectionHeading } from "../ui/Basics";
import { GALLERY, PROJECTS, SITE, SOCIAL_STRIP, TESTIMONIALS, WHY_US, fullAddress } from "../../config/site";
import { waLink } from "../../utils/whatsapp";

export function WhyChooseUs({ dark = false }) {
  return (
    <section className={dark ? "bg-ink" : "bg-paper"}>
      <div className="container-site py-20 lg:py-24">
        <SectionHeading eyebrow="Why Hanuman Tiles" title="Why choose Hanuman Tiles?" align="center" light={dark} />
        <div className={`grid gap-px sm:grid-cols-2 lg:grid-cols-4 ${dark ? "bg-white/10" : "bg-line"}`}>
          {WHY_US.map((f, i) => (
            <Reveal key={f.title} delay={i * 90} className={`p-8 lg:p-10 ${dark ? "bg-ink" : "bg-paper"}`}>
              <FeatureIcon name={f.icon} size={30} strokeWidth={1.1} className={dark ? "text-beige" : "text-accent"} />
              <h3 className={`mt-6 font-display text-xl ${dark ? "!text-white" : ""}`}>{f.title}</h3>
              <p className={`mt-3 text-sm leading-relaxed ${dark ? "text-white/65" : "text-muted"}`}>{f.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Showroom photo grid with lightbox. */
export function ShowroomGallery({ limit = 8, title = "Our Showroom Gallery", eyebrow = "Inside the showroom" }) {
  const items = GALLERY.slice(0, limit);
  const [open, setOpen] = useState(null);
  // first image spans two rows on large screens for an editorial rhythm
  const span = (i) => (i === 0 ? "col-span-2 row-span-2" : i === 5 ? "col-span-2" : "");
  return (
    <section className="bg-beige-soft">
      <div className="container-site py-20 lg:py-24">
        <SectionHeading
          eyebrow={eyebrow}
          title={title}
          intro="Displays of tiles, marble, granite and sanitary ware at our Bhadohi showroom."
          action={
            <Link to="/gallery" className="link-line text-ink">
              Full gallery <ArrowRight size={14} />
            </Link>
          }
        />
        <div className="grid auto-rows-[160px] grid-cols-2 gap-3 sm:auto-rows-[200px] md:grid-cols-4 lg:auto-rows-[240px] lg:gap-4">
          {items.map((g, i) => (
            <button key={g.src} type="button" onClick={() => setOpen(i)} className={`group relative overflow-hidden bg-beige ${span(i)}`} aria-label={`Open photo: ${g.title}`}>
              <img src={g.src} alt={g.title} loading="lazy" className="zoom-img h-full w-full object-cover" />
              <span className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 via-transparent to-transparent p-4 text-left opacity-0 transition group-hover:opacity-100">
                <span>
                  <span className="block text-[0.62rem] uppercase tracking-[0.18em] text-beige">{g.tag}</span>
                  <span className="font-display text-base text-white">{g.title}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <Lightbox items={items.map((g) => ({ src: g.src, title: g.title, caption: g.tag }))} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />
    </section>
  );
}

export function ProjectsSection() {
  return (
    <section className="bg-paper">
      <div className="container-site py-20 lg:py-24">
        <SectionHeading eyebrow="Customer projects" title="Beautiful spaces, beautiful results" />
        {PROJECTS.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {PROJECTS.map((p, i) => (
              <Reveal key={p.title + i} delay={i * 80} className="group">
                <div className="aspect-[4/3] overflow-hidden">
                  <img src={p.image} alt={p.title} loading="lazy" className="zoom-img h-full w-full object-cover" />
                </div>
                <p className="mt-4 text-[0.66rem] uppercase tracking-[0.18em] text-muted">
                  {p.room} · {p.category}
                </p>
                <h3 className="mt-1 font-display text-xl">{p.title}</h3>
              </Reveal>
            ))}
          </div>
        ) : (
          <div className="grid items-center gap-10 border border-line bg-white p-8 md:grid-cols-[1fr_1.2fr] lg:p-12">
            <div className="grid grid-cols-2 gap-3">
              {GALLERY.filter((g) => g.tag === "Products")
                .slice(0, 4)
                .map((g) => (
                  <img key={g.src} src={g.src} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                ))}
            </div>
            <div>
              <Camera size={30} strokeWidth={1.2} className="text-accent" />
              <h3 className="mt-5 font-display text-2xl sm:text-3xl">Tiled your home with us?</h3>
              <p className="mt-4 text-sm leading-relaxed text-muted">
                We are collecting photos of finished homes, shops and offices that used our tiles and stone. Send us pictures of your space and we will feature it here with
                your permission.
              </p>
              <a href={waLink("Hello Hanuman Tiles, I would like to share photos of my finished project.")} target="_blank" rel="noreferrer" className="btn btn-primary mt-7">
                <FaWhatsapp size={17} /> Share your project
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Stars({ n }) {
  return (
    <div className="flex gap-0.5" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={14} className={i <= n ? "fill-accent text-accent" : "text-line"} />
      ))}
    </div>
  );
}

export function Testimonials() {
  const [i, setI] = useState(0);
  const count = TESTIMONIALS.length;
  useEffect(() => {
    if (count < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % count), 7000);
    return () => clearInterval(t);
  }, [count]);

  return (
    <section className="bg-ink text-white">
      <div className="container-site py-20 lg:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow !text-beige">Testimonials</p>
          <h2 className="mt-3 font-display text-3xl !text-white sm:text-4xl">What our customers say</h2>
          <Quote size={40} strokeWidth={1} className="mx-auto mt-10 text-beige/60" />

          {count > 0 ? (
            <>
              <div key={i} className="animate-fade-in">
                <p className="mt-6 font-display text-xl leading-relaxed text-white/90 sm:text-2xl">“{TESTIMONIALS[i].text}”</p>
                <div className="mt-8 flex items-center justify-center gap-4">
                  {TESTIMONIALS[i].photo && <img src={TESTIMONIALS[i].photo} alt="" className="h-12 w-12 rounded-full object-cover" />}
                  <div className="text-left">
                    <p className="font-medium">{TESTIMONIALS[i].name}</p>
                    <p className="text-xs text-white/55">{TESTIMONIALS[i].place}</p>
                  </div>
                  <Stars n={TESTIMONIALS[i].rating || 5} />
                </div>
              </div>
              {count > 1 && (
                <div className="mt-10 flex items-center justify-center gap-4">
                  <button type="button" onClick={() => setI((i - 1 + count) % count)} className="border border-white/20 p-2.5 hover:border-white" aria-label="Previous review">
                    <ChevronLeft size={18} />
                  </button>
                  <div className="flex gap-2">
                    {TESTIMONIALS.map((_, k) => (
                      <button key={k} type="button" onClick={() => setI(k)} className={`h-1.5 transition-all ${k === i ? "w-8 bg-beige" : "w-3 bg-white/25"}`} aria-label={`Review ${k + 1}`} />
                    ))}
                  </div>
                  <button type="button" onClick={() => setI((i + 1) % count)} className="border border-white/20 p-2.5 hover:border-white" aria-label="Next review">
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="mt-6 font-display text-xl leading-relaxed text-white/85 sm:text-2xl">
                Bought tiles, marble or sanitary ware from us? We would love to hear how your space turned out.
              </p>
              <div className="mt-10 flex flex-wrap justify-center gap-3">
                <a href={SITE.reviewsUrl} target="_blank" rel="noreferrer" className="btn btn-light">
                  <Star size={15} className="fill-current" /> Write a Google review
                </a>
                <a href={waLink("Hello Hanuman Tiles, I would like to share feedback:")} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
                  <FaWhatsapp size={17} /> Send feedback
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function SocialStrip() {
  const ig = SITE.social.instagram;
  return (
    <section className="bg-paper">
      <div className="container-site py-20 lg:py-24">
        <SectionHeading
          eyebrow={ig ? "Instagram" : "Latest designs"}
          title="Follow our latest collections"
          align="center"
          intro="Fresh arrivals photographed at the showroom."
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
          {SOCIAL_STRIP.map((src, i) => (
            <a key={src} href={ig || "/gallery"} target={ig ? "_blank" : undefined} rel="noreferrer" className="group relative block aspect-square overflow-hidden">
              <img src={src} alt="" loading="lazy" className="zoom-img h-full w-full object-cover" />
              <span className="absolute inset-0 flex items-center justify-center bg-ink/0 text-white opacity-0 transition group-hover:bg-ink/40 group-hover:opacity-100">
                {ig ? <FaInstagram size={24} /> : <ArrowUpRight size={24} />}
              </span>
              <span className="sr-only">Photo {i + 1}</span>
            </a>
          ))}
        </div>
        <div className="mt-10 text-center">
          {ig ? (
            <a href={ig} target="_blank" rel="noreferrer" className="btn btn-outline">
              <FaInstagram size={16} /> Follow us on Instagram
            </a>
          ) : (
            <Link to="/gallery" className="btn btn-outline">
              View gallery <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function OpeningHours({ light = false }) {
  if (!SITE.hours.length) {
    return <p className={`text-sm ${light ? "text-white/70" : "text-muted"}`}>Please call before visiting to confirm today’s timings.</p>;
  }
  return (
    <ul className="space-y-2 text-sm">
      {SITE.hours.map((h) => (
        <li key={h.days} className="flex justify-between gap-6">
          <span>{h.days}</span>
          <span className={light ? "text-white" : "text-ink"}>{h.time}</span>
        </li>
      ))}
    </ul>
  );
}

export function MapEmbed({ className = "" }) {
  return (
    <div className={`relative overflow-hidden bg-beige ${className}`}>
      <iframe title={`${SITE.name} on Google Maps`} src={SITE.mapEmbed} className="absolute inset-0 h-full w-full border-0 grayscale-[35%]" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
    </div>
  );
}

export function VisitShowroom() {
  return (
    <section className="bg-beige-soft">
      <div className="container-site grid gap-10 py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-16 lg:py-24">
        <Reveal>
          <p className="eyebrow">Contact & location</p>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl lg:text-5xl">Visit our showroom</h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-muted">See the real shade, texture and finish before you decide — bring your room sizes and we will help you plan the quantity.</p>
          <ul className="mt-10 space-y-6 text-[15px]">
            <li className="flex gap-4">
              <MapPin size={20} strokeWidth={1.4} className="mt-0.5 shrink-0 text-accent" />
              <span>{fullAddress()}</span>
            </li>
            <li className="flex gap-4">
              <Phone size={20} strokeWidth={1.4} className="mt-0.5 shrink-0 text-accent" />
              <a href={SITE.phoneHref} className="hover:text-accent">
                {SITE.phone}
              </a>
            </li>
            <li className="flex gap-4">
              <FaWhatsapp size={20} className="mt-0.5 shrink-0 text-accent" />
              <a href={waLink()} target="_blank" rel="noreferrer" className="hover:text-accent">
                WhatsApp {SITE.phone}
              </a>
            </li>
            <li className="flex gap-4">
              <Mail size={20} strokeWidth={1.4} className="mt-0.5 shrink-0 text-accent" />
              <a href={`mailto:${SITE.email}`} className="break-all hover:text-accent">
                {SITE.email}
              </a>
            </li>
            <li className="flex gap-4">
              <Clock size={20} strokeWidth={1.4} className="mt-0.5 shrink-0 text-accent" />
              <div className="flex-1">
                <OpeningHours />
              </div>
            </li>
          </ul>
          <div className="mt-10 flex flex-wrap gap-3">
            <a href={SITE.directions} target="_blank" rel="noreferrer" className="btn btn-primary">
              Get Directions <ArrowUpRight size={15} />
            </a>
            <a href={SITE.phoneHref} className="btn btn-outline">
              <Phone size={15} /> Call now
            </a>
            <a href={SITE.reviewsUrl} target="_blank" rel="noreferrer" className="btn btn-outline">
              <Star size={15} /> Rate us on Google
            </a>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <MapEmbed className="h-[380px] w-full lg:h-full lg:min-h-[520px]" />
        </Reveal>
      </div>
    </section>
  );
}

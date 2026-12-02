import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowUpRight, Clock, Mail, MapPin, Phone, Star } from "lucide-react";
import { FaFacebookF, FaInstagram, FaWhatsapp } from "react-icons/fa";
import Reveal from "../components/ui/Reveal";
import { PageHero } from "../components/ui/Basics";
import { MapEmbed, OpeningHours } from "../components/sections/Sections";
import { BookingForm, BulkOrderForm, EnquiryForm } from "../components/forms/Forms";
import { IMAGES, SITE, fullAddress } from "../config/site";
import { usePageTitle } from "../utils/usePageTitle";
import { waLink } from "../utils/whatsapp";

const FORMS = [
  { key: "enquiry", label: "General enquiry", title: "Send us an enquiry" },
  { key: "visit", label: "Book a showroom visit", title: "Book a showroom visit" },
  { key: "bulk", label: "Bulk / project order", title: "Bulk order enquiry" },
];

export default function ContactPage() {
  usePageTitle("Contact Us");
  const { hash } = useLocation();
  const fromHash = FORMS.find((f) => `#${f.key}` === hash)?.key;
  const [form, setForm] = useState(fromHash || "enquiry");

  // links like /contact#bulk open that form
  const [lastHash, setLastHash] = useState(hash);
  if (hash !== lastHash) {
    setLastHash(hash);
    if (fromHash) setForm(fromHash);
  }

  useEffect(() => {
    if (!fromHash) return;
    const t = setTimeout(() => document.getElementById("forms")?.scrollIntoView({ behavior: "smooth" }), 150);
    return () => clearTimeout(t);
  }, [fromHash]);

  const cards = [
    { icon: Phone, title: "Call us", value: SITE.phone, href: SITE.phoneHref },
    { icon: FaWhatsapp, title: "WhatsApp", value: "Chat with the showroom", href: waLink(), external: true },
    { icon: Mail, title: "E-mail", value: SITE.email, href: `mailto:${SITE.email}` },
    { icon: MapPin, title: "Showroom", value: fullAddress(), href: SITE.directions, external: true },
  ];

  return (
    <>
      <PageHero
        image={IMAGES.contactBanner}
        eyebrow="Contact"
        title="Let’s plan your space together"
        intro="Call, WhatsApp or visit the showroom. Tell us about your rooms and we will help with designs, quantity and price."
        crumbs={[{ label: "Home", to: "/" }, { label: "Contact Us" }]}
      />

      <section className="bg-paper">
        <div className="container-site -mt-10 grid gap-px bg-line sm:grid-cols-2 lg:-mt-14 lg:grid-cols-4">
          {cards.map((c, i) => (
            <Reveal key={c.title} delay={i * 70} className="bg-white">
              <a href={c.href} target={c.external ? "_blank" : undefined} rel="noreferrer" className="group flex h-full flex-col p-7 transition hover:bg-beige-soft">
                <c.icon size={22} className="text-accent" />
                <p className="mt-5 text-[0.65rem] uppercase tracking-[0.2em] text-muted">{c.title}</p>
                <p className="mt-1 break-words text-[15px] text-ink">{c.value}</p>
                <ArrowUpRight size={16} className="mt-auto self-end pt-4 text-muted transition group-hover:text-accent" />
              </a>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="forms" className="scroll-mt-24 bg-paper">
        <div className="container-site grid gap-12 py-20 lg:grid-cols-[1.35fr_1fr] lg:gap-16 lg:py-24">
          <div>
            <p className="eyebrow">Write to us</p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl">{FORMS.find((f) => f.key === form).title}</h2>
            <div className="mt-8 flex flex-wrap gap-2" role="tablist">
              {FORMS.map((f) => (
                <button
                  key={f.key}
                  id={f.key}
                  type="button"
                  role="tab"
                  aria-selected={form === f.key}
                  onClick={() => setForm(f.key)}
                  className={`border px-4 py-2.5 text-xs font-medium uppercase tracking-[0.12em] transition ${form === f.key ? "border-ink bg-ink text-white" : "border-line text-body hover:border-ink"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="mt-8" key={form}>
              {form === "enquiry" && <EnquiryForm />}
              {form === "visit" && <BookingForm />}
              {form === "bulk" && <BulkOrderForm />}
            </div>
          </div>

          <aside className="space-y-6">
            <div className="bg-ink p-8 text-white/75">
              <Clock size={22} className="text-beige" />
              <h3 className="mt-5 font-display text-2xl !text-white">Showroom hours</h3>
              <div className="mt-5">
                <OpeningHours light />
              </div>
              <a href={SITE.phoneHref} className="btn btn-light mt-8 w-full">
                <Phone size={15} /> {SITE.phone}
              </a>
            </div>
            <div className="bg-whatsapp p-8 text-white">
              <FaWhatsapp size={28} />
              <h3 className="mt-5 font-display text-2xl !text-white">Quickest on WhatsApp</h3>
              <p className="mt-3 text-sm text-white/85">Send photos of your room or a design you like, and we will reply with matching options and prices.</p>
              <a href={waLink("Hello Hanuman Tiles, I need help choosing tiles.")} target="_blank" rel="noreferrer" className="btn mt-7 w-full bg-white text-whatsapp hover:bg-paper">
                Start a chat
              </a>
            </div>
            <div className="border border-line bg-white p-8">
              <div className="flex gap-1 text-accent">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} size={18} className="fill-current" />
                ))}
              </div>
              <h3 className="mt-5 font-display text-2xl">Visited us? Leave a Google review</h3>
              <p className="mt-3 text-sm text-muted">It takes a minute and helps other families in Bhadohi find the right tiles.</p>
              <a href={SITE.reviewsUrl} target="_blank" rel="noreferrer" className="btn btn-primary mt-7 w-full">
                Write a review <ArrowUpRight size={15} />
              </a>
              {(SITE.social.instagram || SITE.social.facebook) && (
                <div className="mt-6 flex items-center gap-3 border-t border-line pt-6 text-sm text-muted">
                  Follow us
                  {SITE.social.instagram && (
                    <a href={SITE.social.instagram} target="_blank" rel="noreferrer" aria-label="Instagram" className="flex h-10 w-10 items-center justify-center border border-line text-ink transition hover:bg-ink hover:text-white">
                      <FaInstagram size={16} />
                    </a>
                  )}
                  {SITE.social.facebook && (
                    <a href={SITE.social.facebook} target="_blank" rel="noreferrer" aria-label="Facebook" className="flex h-10 w-10 items-center justify-center border border-line text-ink transition hover:bg-ink hover:text-white">
                      <FaFacebookF size={15} />
                    </a>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>

      <section className="bg-beige-soft">
        <div className="container-site py-20 lg:py-24">
          <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow">Find us</p>
              <h2 className="mt-3 font-display text-3xl sm:text-4xl">{fullAddress()}</h2>
            </div>
            <a href={SITE.directions} target="_blank" rel="noreferrer" className="btn btn-primary">
              Get Directions <ArrowUpRight size={15} />
            </a>
          </div>
          <MapEmbed className="h-[420px] w-full lg:h-[520px]" />
        </div>
      </section>
    </>
  );
}

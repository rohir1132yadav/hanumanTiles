import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import Reveal from "../components/ui/Reveal";
import { PageHero, SectionHeading } from "../components/ui/Basics";
import { ShowroomGallery, WhyChooseUs } from "../components/sections/Sections";
import { NewsletterBand } from "../components/forms/Forms";
import { useProducts } from "../context/ProductsContext";
import { SECTIONS } from "../config/catalog";
import { IMAGES, SITE, fullAddress } from "../config/site";
import { usePageTitle } from "../utils/usePageTitle";
import { waLink } from "../utils/whatsapp";

function Split({ image, eyebrow, title, children, reverse = false, tone = "bg-paper" }) {
  return (
    <section className={tone}>
      <div className="container-site grid items-center gap-10 py-20 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <Reveal className={reverse ? "lg:order-2" : ""}>
          <img src={image} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover sm:aspect-[5/4] lg:aspect-[4/5]" />
        </Reveal>
        <Reveal delay={120} className={reverse ? "lg:order-1" : ""}>
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl leading-tight sm:text-4xl">{title}</h2>
          <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-muted">{children}</div>
        </Reveal>
      </div>
    </section>
  );
}

export default function AboutPage() {
  usePageTitle("About Us");
  const { products } = useProducts();
  const counts = useMemo(() => {
    const c = {};
    for (const p of products) c[p.section] = (c[p.section] || 0) + 1;
    return c;
  }, [products]);

  return (
    <>
      <PageHero
        image={IMAGES.about}
        height="min-h-[64vh]"
        eyebrow="About us"
        title="About Hanuman Tiles"
        intro={`${SITE.tagline}. Tiles, marble, granite and sanitary ware in ${SITE.address.city}, ${SITE.address.state}.`}
        crumbs={[{ label: "Home", to: "/" }, { label: "About Us" }]}
      />

      <Split image={IMAGES.showroom} eyebrow="Our story" title="A showroom built around how people choose surfaces">
        <p>
          {SITE.name} sits on Gyanpur Road in Saraiya, {SITE.address.city}. We bring the materials a building needs — floor and wall tiles, natural marble and granite,
          and sanitary ware — together in one place, so a family or a builder can plan a whole project in a single visit.
        </p>
        <p>
          Tiles are bought with the eyes and the hands. That is why we display large panels under real lighting, keep stone slabs on hand to inspect, and talk through
          sizes, shades and quantities before anything is billed.
        </p>
      </Split>

      <section className="bg-beige-soft">
        <div className="container-site">
        <div className="grid gap-px bg-line md:grid-cols-2">
          <Reveal className="bg-beige-soft py-16 md:pr-10 lg:py-20">
            <p className="eyebrow">Our vision</p>
            <h2 className="mt-3 font-display text-3xl">Beautiful, lasting spaces for every budget</h2>
            <p className="mt-5 text-[15px] leading-relaxed text-muted">
              To be the first place people in and around {SITE.address.city} think of when they build or renovate — a showroom where premium design is approachable and
              honest advice comes with every purchase.
            </p>
          </Reveal>
          <Reveal delay={120} className="bg-beige-soft py-16 md:pl-10 lg:py-20">
            <p className="eyebrow">Our mission</p>
            <h2 className="mt-3 font-display text-3xl">Help you choose right, the first time</h2>
            <p className="mt-5 text-[15px] leading-relaxed text-muted">
              Show every product as it really looks, explain the difference between finishes and grades, calculate quantities carefully, and stay reachable on the phone
              and WhatsApp after the sale.
            </p>
          </Reveal>
        </div>
        </div>
      </section>

      <WhyChooseUs dark />

      <section className="bg-paper">
        <div className="container-site py-20 lg:py-24">
          <SectionHeading eyebrow="What we offer" title="Our product collections" intro="Everything below is in our showroom; the online catalogue grows as we photograph new arrivals." />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {SECTIONS.filter((s) => s.key !== "accessories" || counts[s.key]).map((s, i) => (
              <Reveal key={s.key} delay={i * 80}>
                <Link to={`/products?section=${s.key}`} className="group block">
                  <div className="aspect-[3/4] overflow-hidden">
                    <img src={s.image} alt={s.label} loading="lazy" className="zoom-img h-full w-full object-cover" />
                  </div>
                  <h3 className="mt-5 font-display text-2xl group-hover:text-accent">{s.label}</h3>
                  <p className="mt-2 text-sm text-muted">{s.blurb}</p>
                  <span className="link-line mt-4 text-ink">
                    {counts[s.key] ? `${counts[s.key]} online` : "View range"} <ArrowRight size={13} />
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <ShowroomGallery limit={8} />

      <section className="relative overflow-hidden bg-ink">
        <img src={IMAGES.showroomAlt} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="container-site relative py-24 text-center lg:py-32">
          <p className="eyebrow !text-beige">Visit us</p>
          <h2 className="mx-auto mt-4 max-w-2xl font-display text-4xl !text-white sm:text-5xl">See it in person at our {SITE.address.city} showroom</h2>
          <p className="mx-auto mt-5 max-w-lg text-white/70">{fullAddress()}</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link to="/contact" className="btn btn-accent">
              Contact Us <ArrowRight size={15} />
            </Link>
            <a href={SITE.phoneHref} className="btn btn-light">
              <Phone size={15} /> {SITE.phone}
            </a>
            <a href={waLink()} target="_blank" rel="noreferrer" className="btn btn-whatsapp">
              <FaWhatsapp size={17} /> WhatsApp
            </a>
          </div>
        </div>
      </section>

      <NewsletterBand />
    </>
  );
}

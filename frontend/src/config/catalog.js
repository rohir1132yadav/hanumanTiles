// How live products (from the admin panel) are grouped on the website.
// Counts, filters and "Explore" links are all computed from the products the
// API returns, so a product added in the admin appears in the right places.

const own = (name) => `/images/web/${name}.jpg`;

/** Website sections — the `section` value the API gives each product. */
export const SECTIONS = [
  { key: "tiles", label: "Tiles", image: own("t5"), blurb: "Vitrified, ceramic and porcelain tiles for floors and walls." },
  { key: "marble", label: "Marble", image: own("m1"), blurb: "Indian and imported marble for floors, walls and counters." },
  { key: "granite", label: "Granite", image: own("g2"), blurb: "Hard-wearing natural granite for kitchens, stairs and floors." },
  { key: "sanitary", label: "Sanitary Ware", image: own("s3"), blurb: "Basins, closets and bathroom fittings." },
  { key: "accessories", label: "Accessories", image: own("ts22"), blurb: "Adhesives, grout, strips and other essentials." },
];

export const sectionLabel = (key) => SECTIONS.find((s) => s.key === key)?.label || key;

const has = (text, word) => String(text || "").toLowerCase().includes(word);
const app = (p, word) => has(p.application, word) || has(p.name, `${word} tile`);
const inRoom = (p, room) => (p.rooms || []).some((r) => r.toLowerCase() === room.toLowerCase());

/**
 * Curated collections. `match` decides which live products belong to each.
 * Products can belong to several collections (a vitrified bathroom wall tile is in three).
 */
export const COLLECTIONS = [
  {
    slug: "vitrified-tiles",
    name: "Vitrified Tiles",
    image: own("t5"),
    description: "Dense, low-porosity tiles with a lasting shine — the everyday choice for living spaces.",
    match: (p) => p.section === "tiles" && (has(p.material, "vitrified") || has(p.name, "vitrified")),
  },
  {
    slug: "ceramic-tiles",
    name: "Ceramic Tiles",
    image: own("2t14"),
    description: "Versatile, budget-friendly tiles in patterns and colours for walls and light-traffic floors.",
    match: (p) => p.section === "tiles" && (has(p.material, "ceramic") || has(p.name, "ceramic")),
  },
  {
    slug: "porcelain-tiles",
    name: "Porcelain Tiles",
    image: own("t12"),
    description: "Strong, large-format porcelain slabs with deep, dramatic surfaces.",
    match: (p) => p.section === "tiles" && (has(p.material, "porcelain") || has(p.name, "porcelain") || has(p.material, "gvt") || has(p.material, "pgvt")),
  },
  {
    slug: "wall-tiles",
    name: "Wall Tiles",
    image: own("ts1"),
    description: "Feature walls, elevations and highlighters that set the tone of a room.",
    match: (p) => p.section === "tiles" && (app(p, "wall") || has(p.material, "wall")),
  },
  {
    slug: "floor-tiles",
    name: "Floor Tiles",
    image: own("2t13"),
    description: "Hard-wearing floors in marble, wood and stone looks for every room.",
    match: (p) => p.section === "tiles" && (app(p, "floor") || has(p.material, "floor")),
  },
  {
    slug: "bathroom-tiles",
    name: "Bathroom Tiles",
    image: own("2t8"),
    description: "Wall and anti-skid floor tiles made for wet areas.",
    match: (p) => p.section === "tiles" && (inRoom(p, "Bathroom") || has(p.material, "bathroom")),
  },
  {
    slug: "kitchen-tiles",
    name: "Kitchen Tiles",
    image: own("2t3"),
    description: "Easy-clean backsplashes and floors for busy kitchens.",
    match: (p) => p.section === "tiles" && (inRoom(p, "Kitchen") || has(p.material, "kitchen")),
  },
  {
    slug: "parking-tiles",
    name: "Parking & Outdoor Tiles",
    image: own("pt1"),
    description: "Heavy-duty textured tiles for parking, terraces and outdoor paths.",
    match: (p) => p.section === "tiles" && (inRoom(p, "Parking") || inRoom(p, "Outdoor") || inRoom(p, "Terrace") || has(p.material, "parking")),
    optional: true, // shown only when such products exist
  },
  {
    slug: "marble-granite",
    name: "Marble & Granite",
    image: own("g10"),
    description: "Natural stone slabs — polished, honed and leather finishes.",
    match: (p) => p.section === "marble" || p.section === "granite",
  },
  {
    slug: "sanitary-ware",
    name: "Sanitary Ware",
    image: own("s3"),
    description: "Wash basins, closets and fittings to complete the bathroom.",
    match: (p) => p.section === "sanitary",
  },
];

export const findCollection = (slug) => COLLECTIONS.find((c) => c.slug === slug) || null;

export const slugify = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Every collection with its live product count, plus one extra collection for
 * each admin category (material) that none of the curated ones covers.
 */
export function buildCollections(products) {
  const curated = COLLECTIONS.map((c) => {
    const items = products.filter(c.match);
    return { ...c, count: items.length, cover: c.image };
  }).filter((c) => !c.optional || c.count > 0);

  const covered = new Set();
  for (const p of products) if (COLLECTIONS.some((c) => c.match(p))) covered.add(p.id);

  const extra = new Map();
  for (const p of products) {
    if (covered.has(p.id) || !p.material) continue;
    const slug = `type-${slugify(p.material)}`;
    if (!extra.has(slug)) {
      extra.set(slug, {
        slug,
        name: p.material,
        description: `${p.material} from our ${sectionLabel(p.section).toLowerCase()} range.`,
        image: p.img,
        cover: p.img,
        count: 0,
        material: p.material,
        dynamic: true,
      });
    }
    extra.get(slug).count += 1;
  }
  return [...curated, ...extra.values()];
}

/** Does a product belong to a collection slug (curated or admin category)? */
export function matchesCollection(product, slug) {
  if (!slug) return true;
  const curated = findCollection(slug);
  if (curated) return curated.match(product);
  if (slug.startsWith("type-")) return slugify(product.material) === slug.slice(5);
  return false;
}

export function collectionName(slug, products = []) {
  const curated = findCollection(slug);
  if (curated) return curated.name;
  const p = products.find((x) => slug === `type-${slugify(x.material)}`);
  return p?.material || "";
}

// ─────────────────────────────────────────────────────────────────────────────
// Website content that the API does not provide (business details, photos,
// testimonials…). Products, prices, stock, categories counts and filters all
// come live from the admin panel through GET /api/products.
//
// Edit this file to change contact details or photos. Empty lists hide their
// section's items and show an invitation instead — never put made-up reviews here.
// ─────────────────────────────────────────────────────────────────────────────

/** Stock interior photo (Unsplash). Replace with your own photos when you have them. */
const stock = (id, w = 1600) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;
/** One of the showroom's own photos, resized in public/images/web. */
const own = (name) => `/images/web/${name}.jpg`;

export const SITE = {
  name: "Hanuman Tiles",
  tagline: "Your Foundation For Beautiful Spaces",
  description:
    "A tiles, marble, granite and sanitary ware showroom on Gyanpur Road, Saraiya, Bhadohi — wholesale and retail.",
  phone: "+91 92199 75438",
  phoneHref: "tel:+919219975438",
  whatsapp: "919219975438", // country code + number, digits only
  email: "hanumantiles1@gmail.com",
  address: {
    line1: "Gyanpur Road, Saraiya",
    city: "Bhadohi",
    state: "Uttar Pradesh",
    country: "India",
  },
  mapEmbed:
    "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d871779.0630170222!2d81.70536675!3d26.11022130000001!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x398fe100340fe28f%3A0x888f01ff14d712ff!2sHanuman%20Tiles!5e1!3m2!1sen!2sin!4v1769061356568!5m2!1sen!2sin",
  directions: "https://www.google.com/maps/search/?api=1&query=Hanuman+Tiles+Gyanpur+Road+Saraiya+Bhadohi",
  // Google Business Profile: opens the "write a review" box directly.
  reviewsUrl: "https://g.page/r/Cf8S1xT_AY-IEBM/review",

  // Opening hours, e.g. [{ days: "Monday – Saturday", time: "9:30 AM – 8:00 PM" }].
  // Left empty until confirmed — the site then asks visitors to call before visiting.
  hours: [],

  // Social profile links. Empty ones are not shown.
  social: {
    instagram: "https://www.instagram.com/hanuman_tiles_bhadohi/",
    facebook: "https://www.facebook.com/profile.php?id=61588215315837",
    youtube: "",
  },
};

export const fullAddress = () => {
  const a = SITE.address;
  return `${a.line1}, ${a.city}, ${a.state}`;
};

// ── Images ────────────────────────────────────────────────────────────────────
export const IMAGES = {
  hero: stock("photo-1613545325278-f24b0cae1224", 1800),
  heroDetail: own("t15"),
  showroom: own("tile1"),
  showroomAlt: own("tile4"),
  about: own("tile3"),
  productsBanner: own("tile2"),
  contactBanner: own("tile4"),
  categoriesBanner: stock("photo-1600607687939-ce8a6c25118c", 1800),
  inspirationBanner: stock("photo-1604014237800-1c9102c219da", 1800),
};

// Rooms: `room` must match the "Website rooms" values used in the admin product form.
export const ROOMS = [
  { room: "Living Room", title: "Living Room", image: stock("photo-1600607687939-ce8a6c25118c", 1200) },
  { room: "Bedroom", title: "Bedroom", image: stock("photo-1600607687644-c7171b42498f", 1200) },
  { room: "Kitchen", title: "Kitchen", image: stock("photo-1507089947368-19c1da9775ae", 1200) },
  { room: "Bathroom", title: "Bathroom", image: stock("photo-1564540583246-934409427776", 1200) },
  { room: "Outdoor", title: "Outdoor Spaces", image: stock("photo-1600573472550-8090b5e0745e", 1200) },
];

// Finishes: each opens the product catalogue with a finish filter or a search word.
export const FINISHES = [
  { title: "High Glossy", note: "Mirror shine that brightens a room", image: own("t3"), params: { finish: "High Gloss,Glossy,Polished" } },
  { title: "Matte", note: "Soft, slip-aware and calm", image: own("2t4"), params: { finish: "Matt,Satin,Honed" } },
  { title: "Wooden", note: "Warmth of timber, ease of tile", image: own("2t5"), params: { q: "wood" } },
  { title: "Marble", note: "Veined elegance for every budget", image: own("t15"), params: { q: "marble" } },
  { title: "Stone", note: "Natural textures with depth", image: own("pt3"), params: { q: "stone" } },
  { title: "Rustic", note: "Earthy, textured and durable", image: own("pt22"), params: { finish: "Rustic,Sugar,Carving,Leather" } },
];

// Room inspiration (stock interiors, tagged by room).
export const INSPIRATION = [
  { src: stock("photo-1613545325278-f24b0cae1224", 1200), room: "Living Room", title: "Stone feature wall with light floors" },
  { src: stock("photo-1564540583246-934409427776", 1000), room: "Bathroom", title: "Marble-look walls and twin vanity" },
  { src: stock("photo-1507089947368-19c1da9775ae", 1200), room: "Kitchen", title: "White kitchen with textured backsplash" },
  { src: stock("photo-1600607687644-c7171b42498f", 1000), room: "Bedroom", title: "Calm grey bedroom flooring" },
  { src: stock("photo-1600573472550-8090b5e0745e", 1200), room: "Outdoor", title: "Poolside deck and open living" },
  { src: stock("photo-1600566752355-35792bedcfea", 1000), room: "Bathroom", title: "Dark large-format bathroom tiles" },
  { src: stock("photo-1604014237800-1c9102c219da", 1200), room: "Living Room", title: "Open living and dining" },
  { src: stock("photo-1616594039964-ae9021a400a0", 1000), room: "Bedroom", title: "Statement bedroom" },
  { src: stock("photo-1584622650111-993a426fbf0a", 1000), room: "Bathroom", title: "Walk-in shower with wood-look floor" },
  { src: stock("photo-1600566753190-17f0baa2a6c3", 1200), room: "Outdoor", title: "Modern façade and driveway" },
  { src: stock("photo-1600210492486-724fe5c67fb0", 1200), room: "Living Room", title: "Sunlit lounge" },
  { src: stock("photo-1620626011761-996317b8d101", 1000), room: "Bathroom", title: "Minimal white bathroom" },
  { src: stock("photo-1615874959474-d609969a20ed", 1000), room: "Bedroom", title: "Soft-toned bedroom" },
  { src: stock("photo-1600566753086-00f18fb6b3ea", 1200), room: "Living Room", title: "Family living room" },
  { src: stock("photo-1600585154340-be6161a56a0c", 1200), room: "Outdoor", title: "Garden-facing exterior" },
  { src: stock("photo-1552321554-5fefe8c9ef14", 1000), room: "Bathroom", title: "Compact bright bathroom" },
];

// The showroom's own photos. Tags drive the Gallery page tabs.
export const GALLERY = [
  { src: own("tile1"), tag: "Showroom", title: "Tile display wall" },
  { src: own("tile2"), tag: "Showroom", title: "Large-format slabs on display" },
  { src: own("tile3"), tag: "Showroom", title: "Designer panels" },
  { src: own("tile4"), tag: "Showroom", title: "Showroom aisle" },
  { src: own("t21"), tag: "Products", title: "Onyx-effect porcelain" },
  { src: own("t15"), tag: "Products", title: "Gold-vein marble look" },
  { src: own("2t14"), tag: "Products", title: "Patterned floor tile" },
  { src: own("ts44"), tag: "Products", title: "Black marble look with inlay strips" },
  { src: own("2t13"), tag: "Products", title: "Wood-look planks" },
  { src: own("pt1"), tag: "Products", title: "Parking tiles" },
  { src: own("t23"), tag: "Products", title: "Nero gold glossy" },
  { src: own("m1"), tag: "Marble & Granite", title: "Marble slabs in stock" },
  { src: own("g2"), tag: "Marble & Granite", title: "Granite slab" },
  { src: own("g10"), tag: "Marble & Granite", title: "Granite slab" },
  { src: own("g1"), tag: "Marble & Granite", title: "Granite colours" },
  { src: own("g6"), tag: "Marble & Granite", title: "Granite slab" },
  { src: own("s3"), tag: "Sanitary Ware", title: "Wash basins" },
  { src: own("s5"), tag: "Sanitary Ware", title: "Sanitary ware display" },
  { src: own("s7"), tag: "Sanitary Ware", title: "Counter-top basins" },
  { src: own("s2"), tag: "Sanitary Ware", title: "Pedestal basins" },
];

// Photos for the "Follow our latest collections" strip.
export const SOCIAL_STRIP = [own("t21"), own("t15"), own("2t6"), own("ts44"), own("t12"), own("2t13")];

// Customer projects: { image, title, room, category }. Only add real, installed projects.
export const PROJECTS = [];

// Testimonials: { name, place, rating (1–5), text, photo? }. Only add real customer reviews.
export const TESTIMONIALS = [];

export const WHY_US = [
  { icon: "gem", title: "Premium Quality", text: "Tiles, stone and fittings you can see and touch in our showroom before you buy." },
  { icon: "layers", title: "Wide Collection", text: "For floors, walls, bathrooms, kitchens and outdoors — from small formats to large slabs." },
  { icon: "handshake", title: "Trusted Service", text: "Help with quantity, shade and budget for homeowners, builders and contractors." },
  { icon: "sparkles", title: "Beautiful Designs", text: "Marble looks, wood looks, patterns and solid tones for every style of home." },
];

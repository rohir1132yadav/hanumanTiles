import API from "./api";

// Products come from the admin panel (ERP → Products, "Show on website").
// Nothing is hard-coded here: add, edit, hide or delete a product in the admin
// panel and the website shows it on the next page load.

const UNIT_LABEL = { box: "Box", piece: "Piece", sqft: "Sq.ft", sqm: "Sq.m", slab: "Slab", set: "Set", carton: "Carton", kg: "Kg", bag: "Bag", tonne: "Tonne" };

export const unitLabel = (unit) => UNIT_LABEL[unit] || unit || "Piece";

/** API product → the shape every page and card uses. */
export function toCard(p) {
  const images = (p.images?.length ? p.images : [p.imageUrl]).filter(Boolean);
  return {
    id: String(p._id),
    name: p.name || "",
    sku: p.sku || "",
    brand: p.brand || "",
    type: p.type || "",
    price: Number(p.price ?? p.pricePerPiece) || 0,
    mrp: p.mrp ?? null,
    priceUnit: p.priceUnit || "piece",
    size: p.size || "",
    images,
    img: images[0] || "",
    hoverImg: images[1] || "",
    color: p.color || "",
    finish: p.finish || "",
    material: p.material || p.type || "",
    rooms: p.rooms || [],
    application: p.application || "",
    description: p.description || "",
    availableQuantity: p.availableQuantity,
    stockUnit: p.stockUnit || p.priceUnit,
    featured: Boolean(p.featured),
    section: p.section || "tiles",
  };
}

/** Every product shown on the website (all sections). Products without a photo are left out. */
export async function fetchWebsiteProducts() {
  const res = await API.get("/products");
  return (Array.isArray(res.data) ? res.data : []).map(toCard).filter((p) => p.img);
}

export const inStock = (p) => !Number.isFinite(Number(p.availableQuantity)) || Number(p.availableQuantity) > 0;

export const priceText = (p) =>
  p.price > 0 ? `₹${p.price.toLocaleString("en-IN")} / ${unitLabel(p.priceUnit)}` : "";

/** "600 x 1200 mm · Glossy" */
export const specLine = (p) => [p.size, p.finish].filter(Boolean).join(" · ");

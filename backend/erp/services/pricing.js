import { HttpError } from "../utils/http.js";

export const SQFT_PER_SQM = 10.7639;
const r2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * Conversion "families": how many of each unit are in one package.
 *   tiles: one BOX = piecesPerBox pieces = sqftPerBox sq ft = sqmPerBox sq m
 *   stone: one SLAB = slab length × width
 */
function families(product) {
  const t = product.tileSpecs || {};
  const boxSqft = t.sqftPerBox || (t.sqmPerBox ? t.sqmPerBox * SQFT_PER_SQM : null);
  const tile = { box: 1, piece: t.piecesPerBox || null, sqft: boxSqft || null, sqm: boxSqft ? boxSqft / SQFT_PER_SQM : null };

  const s = product.stoneSpecs || {};
  const slabSqm = s.slabLengthMm && s.slabWidthMm ? (s.slabLengthMm * s.slabWidthMm) / 1e6 : null;
  const stone = { slab: 1, sqm: slabSqm, sqft: slabSqm ? slabSqm * SQFT_PER_SQM : null };
  return [tile, stone];
}

/** How many `to` units are in ONE `from` unit (null if it cannot be worked out). */
export function unitsPer(product, from, to) {
  if (from === to) return 1;
  if (from === "sqft" && to === "sqm") return 1 / SQFT_PER_SQM;
  if (from === "sqm" && to === "sqft") return SQFT_PER_SQM;
  if (from === "tonne" && to === "kg") return 1000;
  if (from === "kg" && to === "tonne") return 1 / 1000;
  for (const f of families(product)) {
    if (f[from] && f[to]) return f[to] / f[from];
  }
  return null;
}

/** Default price level for a customer type */
export function priceLevelFor(type) {
  if (["dealer", "distributor"].includes(type)) return "dealer";
  if (["contractor", "builder", "construction_company"].includes(type)) return "wholesale";
  return "retail";
}

/**
 * All prices of a product converted to its STOCK unit.
 * Example: retail ₹50 per sq ft, stock counted in boxes of 15.5 sq ft -> ₹775 per box.
 */
export function stockUnitPricing(product) {
  const p = product.pricing || {};
  const base = product.units?.base || "piece";
  const priceUnit = p.priceUnit || base;
  const factor = unitsPer(product, base, priceUnit); // price units in one stock unit
  const conv = (v) => (v === null || v === undefined || v === "" || factor === null ? null : r2(Number(v) * factor));
  return {
    base,
    priceUnit,
    factor,
    retail: conv(p.retailPrice),
    wholesale: conv(p.wholesalePrice),
    dealer: conv(p.dealerPrice),
    mrp: conv(p.mrp),
    minSelling: conv(p.minSellingPrice),
    maxDiscount: Number(p.discountPercent) || 0,
    taxRate: p.taxRate ?? 18,
  };
}

/** List price per stock unit for a price level (falls back to retail). */
export function listPriceFor(product, level = "retail") {
  const pricing = stockUnitPricing(product);
  if (pricing.factor === null) {
    throw new HttpError(
      400,
      `${product.name}: its price is per ${pricing.priceUnit} but stock is counted per ${pricing.base}. ` +
        "Add the size details (e.g. sq ft per box) to the product so the price can be converted."
    );
  }
  const listPrice = pricing[level] ?? pricing.retail;
  if (!(listPrice > 0)) throw new HttpError(400, `${product.name} has no selling price`);
  return { ...pricing, level: pricing[level] ? level : "retail", listPrice };
}

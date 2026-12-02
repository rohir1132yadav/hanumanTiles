// Fixed choices used by the product form. The admin app loads these
// from GET /api/erp/products/options so both sides always agree.

export const PRODUCT_TYPES = [
  { value: "tile", label: "Tiles" },
  { value: "stone", label: "Marble, granite & stone" },
  { value: "sanitary", label: "Sanitary ware & fittings" },
  { value: "general", label: "General / construction materials" },
];

export const UNITS = [
  { value: "piece", label: "Pieces" },
  { value: "box", label: "Boxes" },
  { value: "sqft", label: "Square feet" },
  { value: "sqm", label: "Square metres" },
  { value: "slab", label: "Slabs" },
  { value: "kg", label: "Kilograms" },
  { value: "tonne", label: "Tonnes" },
  { value: "set", label: "Sets" },
  { value: "carton", label: "Cartons" },
];

export const UNIT_VALUES = UNITS.map((u) => u.value);

export const PRODUCT_STATUSES = [
  "draft", "pending_approval", "changes_requested", "active", "inactive", "rejected", "archived",
];

export const TILE_FINISHES = ["Glossy", "High Gloss", "Matt", "Satin", "Carving", "Sugar", "Rustic", "Lappato"];
export const TILE_SIZES = ["300x300", "300x450", "300x600", "400x400", "600x600", "600x1200", "800x800", "800x1600", "1200x1200", "1200x2400"];
export const TILE_EDGES = ["Rectified", "Non-rectified", "Bevelled"];
// Website filters (Tiles page): where the product is used, and wall / floor
export const WEBSITE_ROOMS = ["Living Room", "Bedroom", "Kitchen", "Bathroom", "Parking", "Stairs", "Terrace", "Outdoor", "Commercial", "Office", "Hospital"];
export const WEBSITE_APPLICATIONS = ["Walls", "Floors", "Walls & Floors"];
export const STONE_FINISHES = ["Polished", "Honed", "Leather", "Flamed", "Brushed", "Sandblasted", "Natural"];
export const GRADES = ["Premium", "Standard", "Commercial", "Economy"];
export const GST_RATES = [0, 5, 12, 18, 28, 40];

export const SQFT_PER_SQM = 10.7639;

// URL-friendly name: "Vitrified Tiles" -> "vitrified-tiles"
export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// "Kajaria Ceramics" -> "KC", "Somany" -> "SOM"
function initials(name) {
  const words = String(name || "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  let code = words.length >= 2 ? words.map((w) => w[0]).join("").slice(0, 4) : (words[0] || "X").slice(0, 3);
  code = code.toUpperCase();
  return code.length < 2 ? `${code}X` : code;
}

export function isValidCode(code) {
  return /^[A-Z0-9]{2,6}$/.test(String(code || ""));
}

/** A short unique code for a model (category, brand). Adds 2, 3... if taken. */
export async function uniqueCode(Model, name, preferred) {
  const base = preferred ? String(preferred).toUpperCase() : initials(name);
  let candidate = base;
  for (let i = 2; await Model.exists({ code: candidate }); i += 1) {
    candidate = `${base.slice(0, 5)}${i}`;
  }
  return candidate;
}

/** A unique slug, adding -2, -3... if taken. */
export async function uniqueSlug(Model, name, excludeId = null) {
  const base = slugify(name) || "item";
  let candidate = base;
  const notMe = excludeId ? { _id: { $ne: excludeId } } : {};
  for (let i = 2; await Model.exists({ slug: candidate, ...notMe }); i += 1) {
    candidate = `${base}-${i}`;
  }
  return candidate;
}

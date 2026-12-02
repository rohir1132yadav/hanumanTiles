const KEY = "hanuman-recent";
const LIMIT = 8;

export function getRecentlyViewed() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export function addRecentlyViewed(id) {
  try {
    const ids = [String(id), ...getRecentlyViewed().filter((x) => x !== String(id))].slice(0, LIMIT);
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* ignore — storage can be blocked */
  }
}

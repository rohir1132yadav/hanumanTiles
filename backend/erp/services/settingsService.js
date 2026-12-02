import { SystemSettingsModel } from "../models/system.models.js";

// System settings are read on almost every login and print, so they are cached
// in memory and refreshed every 30 s (or immediately after a change).
let cache = null;
let loadedAt = 0;

// Values needed synchronously (token expiry, password rule) — updated whenever settings load.
export const live = { sessionHours: 12, passwordMinLength: 8, require2fa: "none" };

function remember(doc) {
  cache = doc;
  loadedAt = Date.now();
  live.sessionHours = doc.security?.sessionHours || 12;
  live.passwordMinLength = doc.security?.passwordMinLength || 8;
  live.require2fa = doc.security?.require2fa || "none";
  return doc;
}

export async function getSystemSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - loadedAt < 30000) return cache;
  const doc = await SystemSettingsModel.findOneAndUpdate({ key: "main" }, { $setOnInsert: { key: "main" } }, { upsert: true, new: true }).lean();
  return remember(doc);
}

export function invalidateSettings() {
  cache = null;
}

/** Is two-factor login compulsory for this user? */
export function twoFactorRequiredFor(user) {
  if (live.require2fa === "all") return true;
  return live.require2fa === "admins" && Boolean(user?.isSuperAdmin);
}

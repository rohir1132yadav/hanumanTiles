import ApprovalRequestModel from "../models/approvalRequest.model.js";
import ProductModel from "../models/product.model.js";
import StockLotModel from "../models/stockLot.model.js";
import { BackupModel, DocumentModel } from "../models/system.models.js";
import { notify, usersWithPermission, approversOf } from "./notificationService.js";
import { getSystemSettings } from "./settingsService.js";
import { fleetAlerts } from "./orderService.js";
import { createBackup, pruneAutoBackups } from "./backupService.js";

// ─────────────────────────────────────────────────────────────
// Background jobs (run inside the web server, every 10 minutes):
//   • reminders: overdue approvals, vehicle/driver papers, documents expiring, low stock
//   • daily automatic backup at the hour set in Settings, keeping the newest N
// Every reminder has a dedupe key, so nobody gets the same reminder twice.
// ─────────────────────────────────────────────────────────────

const TZ = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const hourNow = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export async function runReminders() {
  const settings = await getSystemSettings();
  const day = today();
  let sent = 0;

  // 1. Approvals past their response target (once per request per day)
  const now = Date.now();
  const pending = await ApprovalRequestModel.find({ status: "pending" }).lean();
  for (const a of pending) {
    const sla = a.slaHours ?? 24;
    const waited = (now - new Date(a.levelStartedAt || a.createdAt).getTime()) / 3600000;
    if (!(sla > 0 && waited > sla)) continue;
    sent += await notify(await approversOf(a), {
      type: "reminder.approval", severity: "danger", title: `Overdue: ${a.title}`,
      body: `${a.requestNumber} has waited ${Math.floor(waited)} h (target ${sla} h)`, link: `/approvals/${a._id}`, dedupeKey: `overdue:${a._id}:${day}`,
    });
  }

  // 2. Vehicle insurance / fitness / permit / PUC and driving licences (once when due soon, once when expired)
  const fleet = await fleetAlerts({}, 7);
  if (fleet.length) {
    const managers = await usersWithPermission("deliveries.create");
    for (const a of fleet) {
      sent += await notify(managers, {
        type: "reminder.fleet", severity: a.expired ? "danger" : "warning",
        title: `${a.name}: ${a.document} ${a.expired ? "EXPIRED" : `expires in ${a.daysLeft} day(s)`}`,
        body: `${a.expired ? "Expired on" : "Valid till"} ${fmt(a.expiry)}. ${a.kind === "vehicle" ? "The vehicle cannot be dispatched once it expires." : "The driver cannot be dispatched once it expires."}`,
        link: a.kind === "vehicle" ? "/fleet/vehicles" : "/fleet/drivers", dedupeKey: `fleet:${a.id}:${a.document}:${a.expired ? "expired" : "soon"}`,
      });
    }
  }

  // 3. Documents with an expiry date (licences, agreements, insurance…)
  const horizon = new Date(now + (settings.notifications?.expiryReminderDays ?? 30) * 86400000);
  const docs = await DocumentModel.find({ status: "active", expiryDate: { $ne: null, $lte: horizon } }).lean();
  for (const d of docs) {
    const expired = new Date(d.expiryDate) < new Date();
    const people = await usersWithPermission("documents.view", { branch: d.branch });
    sent += await notify(people, {
      type: "reminder.document", severity: expired ? "danger" : "warning",
      title: `${d.title} ${expired ? "has expired" : "expires soon"}`, body: `${d.number} · ${expired ? "expired" : "valid till"} ${fmt(d.expiryDate)}. Renew it and upload the new copy.`,
      link: `/documents?focus=${d._id}`, dedupeKey: `docexp:${d._id}:${expired ? "expired" : "soon"}`,
    });
  }

  // 4. Low stock digest (once a day)
  if (settings.notifications?.lowStockDigest !== false) {
    const products = await ProductModel.find({ deletedAt: null, status: "active", "stockSettings.minLevel": { $gt: 0 } }).select("stockSettings.minLevel").lean();
    if (products.length) {
      const avail = new Map((await StockLotModel.aggregate([
        { $match: { condition: "good", product: { $in: products.map((p) => p._id) } } },
        { $group: { _id: "$product", a: { $sum: { $subtract: ["$quantity", "$reserved"] } } } },
      ])).map((r) => [String(r._id), r.a]));
      const low = products.filter((p) => (avail.get(String(p._id)) || 0) <= p.stockSettings.minLevel).length;
      if (low) {
        const people = await usersWithPermission("inventory.view");
        sent += await notify(people, {
          type: "reminder.stock", severity: "warning", title: `${low} product(s) at or below minimum stock`,
          body: "Open the reorder list to raise purchase requests.", link: "/reports/reorder", dedupeKey: `lowstock:${day}`,
        });
      }
    }
  }
  return sent;
}

/** Daily automatic backup at the configured hour (India time). */
export async function runAutoBackup() {
  const settings = await getSystemSettings();
  if (!settings.backup?.enabled || hourNow() < (settings.backup.hour ?? 2)) return null;
  const startOfDay = new Date(`${today()}T00:00:00+05:30`);
  if (await BackupModel.exists({ kind: "auto", status: "ok", createdAt: { $gte: startOfDay } })) return null;
  const backup = await createBackup({ kind: "auto" });
  await pruneAutoBackups(settings.backup.keep ?? 14);
  return backup;
}

let timer = null;
let lastReminders = 0;

/** Starts the scheduler (first run 5 minutes after start-up, then every 10 minutes). */
export function startJobs() {
  if (timer || process.env.ERP_JOBS === "off") return;
  const tick = async () => {
    try {
      if (Date.now() - lastReminders > 55 * 60000) {
        lastReminders = Date.now();
        await runReminders();
      }
      await runAutoBackup();
    } catch (error) {
      console.error("ERP: background job failed:", error?.message || error);
    }
  };
  setTimeout(() => {
    tick();
    timer = setInterval(tick, 10 * 60000);
  }, 5 * 60000);
}

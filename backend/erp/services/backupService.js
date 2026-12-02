import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import readline from "readline";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { BackupModel } from "../models/system.models.js";
import { HttpError } from "../utils/http.js";

// ─────────────────────────────────────────────────────────────
// Database backups.
//
// File format (gzip, one JSON per line, MongoDB Extended JSON so ObjectIds and
// dates survive exactly):
//   {"header":{app, createdAt, collections:[{name,count}]}}
//   {"c":"<collection>","d":{...document...}}
// Files live in BACKUP_DIR (default backend/private/backups), NOT in the public
// uploads folder. Only the Super Admin can create, download or restore them.
// ─────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, "..", "..", "private", "backups");
const { EJSON } = mongoose.mongo.BSON;

// Never restored over: the backup list itself and the permanent audit trail.
const KEEP_ON_RESTORE = new Set(["backups", "auditlogs"]);

const ensureDir = () => fs.mkdirSync(BACKUP_DIR, { recursive: true });
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

export function backupPath(fileName) {
  if (!/^[\w.-]+\.ndjson\.gz$/.test(fileName)) throw new HttpError(400, "Invalid backup file name");
  return path.join(BACKUP_DIR, fileName);
}

async function sha256File(file) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

/** Writes a full backup and records it. kind: manual | auto | pre_restore */
export async function createBackup({ kind = "manual", actor = null } = {}) {
  ensureDir();
  const started = Date.now();
  const fileName = `hanuman-erp-${kind}-${stamp()}.ndjson.gz`;
  const file = path.join(BACKUP_DIR, fileName);
  const db = mongoose.connection.db;
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith("system.")).sort();
  const counts = [];
  try {
    const gzip = zlib.createGzip();
    const out = fs.createWriteStream(file);
    gzip.pipe(out);
    const write = (line) => (gzip.write(`${line}\n`) ? null : new Promise((r) => gzip.once("drain", r)));
    for (const name of names) counts.push({ name, count: await db.collection(name).estimatedDocumentCount() });
    await write(JSON.stringify({ header: { app: "hanuman-tiles-erp", format: 1, createdAt: new Date().toISOString(), collections: counts } }));
    const actual = [];
    for (const name of names) {
      let n = 0;
      for await (const doc of db.collection(name).find({})) {
        const wait = write(JSON.stringify({ c: name, d: EJSON.serialize(doc, { relaxed: false }) }));
        if (wait) await wait;
        n += 1;
      }
      actual.push({ name, count: n });
    }
    gzip.end();
    await new Promise((resolve, reject) => { out.on("finish", resolve); out.on("error", reject); });
    const size = fs.statSync(file).size;
    return BackupModel.create({
      fileName, kind, size, sha256: await sha256File(file), collections: actual, totalDocs: actual.reduce((s, c) => s + c.count, 0),
      durationMs: Date.now() - started, createdBy: actor?._id || null, createdByName: actor?.name || "System (automatic)",
    });
  } catch (error) {
    fs.rmSync(file, { force: true });
    await BackupModel.create({ fileName, kind, status: "failed", error: error.message, durationMs: Date.now() - started, createdBy: actor?._id || null, createdByName: actor?.name || "System" });
    throw error;
  }
}

/** Reads a backup file: returns the header and calls onDoc(collection, doc) for each record. */
async function readBackup(file, onDoc) {
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let header = null;
  for await (const line of rl) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (row.header) header = row.header;
    else if (onDoc) await onDoc(row.c, EJSON.deserialize(row.d, { relaxed: false }));
  }
  if (!header || header.app !== "hanuman-tiles-erp") throw new HttpError(400, "This is not a Hanuman Tiles ERP backup");
  return header;
}

/** Checks an uploaded file and records it so it can be restored. */
export async function registerUploadedBackup(tempFile, originalName, actor) {
  ensureDir();
  const counts = new Map();
  try {
    await readBackup(tempFile, (c) => counts.set(c, (counts.get(c) || 0) + 1));
  } catch (error) {
    fs.rmSync(tempFile, { force: true });
    throw error instanceof HttpError ? error : new HttpError(400, `The file could not be read: ${error.message}`);
  }
  const fileName = `hanuman-erp-uploaded-${stamp()}.ndjson.gz`;
  fs.renameSync(tempFile, path.join(BACKUP_DIR, fileName));
  const collections = [...counts].map(([name, count]) => ({ name, count }));
  return BackupModel.create({
    fileName, kind: "uploaded", size: fs.statSync(path.join(BACKUP_DIR, fileName)).size, sha256: await sha256File(path.join(BACKUP_DIR, fileName)),
    collections, totalDocs: collections.reduce((s, c) => s + c.count, 0), createdBy: actor._id, createdByName: `${actor.name} (uploaded ${originalName})`,
  });
}

/**
 * Replaces the data with a backup. A safety backup of the current data is taken first.
 * Audit logs and the backup list are never overwritten. Everyone is logged out afterwards.
 */
export async function restoreBackup(backup, actor) {
  const file = backupPath(backup.fileName);
  if (!fs.existsSync(file)) throw new HttpError(404, "The backup file is missing on the server (was the server redeployed?). Upload it first.");
  if (backup.sha256 && (await sha256File(file)) !== backup.sha256) throw new HttpError(409, "The backup file is damaged (checksum does not match). It was not restored.");
  await readBackup(file); // validate the whole file before touching anything

  const safety = await createBackup({ kind: "pre_restore", actor });
  const db = mongoose.connection.db;
  const batches = new Map();
  const cleared = new Set();
  const restored = new Map();
  const flush = async (name) => {
    const docs = batches.get(name);
    if (!docs?.length) return;
    await db.collection(name).insertMany(docs, { ordered: false });
    restored.set(name, (restored.get(name) || 0) + docs.length);
    batches.set(name, []);
  };
  await readBackup(file, async (name, doc) => {
    if (KEEP_ON_RESTORE.has(name)) return;
    if (!cleared.has(name)) {
      await db.collection(name).deleteMany({});
      cleared.add(name);
    }
    if (!batches.has(name)) batches.set(name, []);
    batches.get(name).push(doc);
    if (batches.get(name).length >= 500) await flush(name);
  });
  for (const name of batches.keys()) await flush(name);
  // Collections that were empty in the backup are emptied too.
  const header = await readBackup(file);
  for (const c of header.collections) {
    if (!KEEP_ON_RESTORE.has(c.name) && !cleared.has(c.name)) await db.collection(c.name).deleteMany({});
  }
  // Every session ends: tokens from before the restore must not keep working.
  await db.collection("users").updateMany({}, { $inc: { tokenVersion: 1 } });
  await BackupModel.updateOne({ _id: backup._id }, { $set: { restoredAt: new Date(), restoredByName: actor.name } });
  return { safety, restored: [...restored].map(([name, count]) => ({ name, count })) };
}

/** Keeps only the newest `keep` automatic backups. */
export async function pruneAutoBackups(keep) {
  const old = await BackupModel.find({ kind: "auto" }).sort({ createdAt: -1 }).skip(keep).lean();
  for (const b of old) {
    fs.rmSync(path.join(BACKUP_DIR, b.fileName), { force: true });
    await BackupModel.deleteOne({ _id: b._id });
  }
  return old.length;
}

export function deleteBackupFile(fileName) {
  fs.rmSync(backupPath(fileName), { force: true });
}

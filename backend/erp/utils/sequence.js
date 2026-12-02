import CounterModel from "../models/counter.model.js";

// Returns the next number for a key: 1, 2, 3, ...
export async function nextSequence(key, session = null) {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  return counter.seq;
}

// Document numbers like ADJ-2026-00001 (numbering restarts every year).
// Pass the transaction session so a failed save also undoes the number.
export async function nextDocNumber(prefix, session = null) {
  const year = new Date().getFullYear();
  const seq = await nextSequence(`${prefix.toLowerCase()}-${year}`, session);
  return `${prefix}-${year}-${String(seq).padStart(5, "0")}`;
}

/**
 * GST documents are numbered per Indian financial year (April-March):
 * INV/26-27/00001. Numbering restarts every 1 April.
 */
export async function nextFyNumber(prefix, session = null, date = new Date()) {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  const fy = `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
  const seq = await nextSequence(`${prefix.toLowerCase()}-fy-${fy}`, session);
  return `${prefix}/${fy}/${String(seq).padStart(5, "0")}`;
}

// APR-2026-00001
export async function nextApprovalNumber(session = null) {
  return nextDocNumber("APR", session);
}

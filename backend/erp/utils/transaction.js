import mongoose from "mongoose";

let warnedNoTransactions = false;

function transactionsUnsupported(error) {
  return error?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(error?.message || "");
}

/**
 * Runs fn(session) inside a MongoDB transaction: every write inside
 * either all succeed or all roll back. Example: "mark the approval as
 * approved" and "apply the new price" must never happen one without the other.
 *
 * MongoDB Atlas supports transactions. A plain local MongoDB (not a
 * replica set) does not, so we fall back to running without one and
 * print a warning once.
 */
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (transactionsUnsupported(error)) {
      if (!warnedNoTransactions) {
        console.warn("ERP: MongoDB transactions are not available (use a replica set / Atlas). Running without them.");
        warnedNoTransactions = true;
      }
      return fn(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

/**
 * @file MongoDB transaction helper with automatic standalone-instance fallback.
 * Uses ACID sessions on replica sets / Atlas / mongos and gracefully falls back to non-transactional mode otherwise.
 */
import mongoose from 'mongoose';

let cachedTxnSupport = null;

export const isTransactionSupported = async () => {
  if (cachedTxnSupport !== null) return cachedTxnSupport;
  try {
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    cachedTxnSupport = Boolean(info.setName || info.msg === 'isdbgrid');
  } catch {
    cachedTxnSupport = false;
  }
  return cachedTxnSupport;
};

/**
 * Executes `work(session)` inside a MongoDB ACID transaction when supported
 * by the deployment (replica set / Atlas / mongos). Falls back to `work(null)`
 * only on standalone MongoDB instances.
 */
export const withTransaction = async (work) => {
  const supported = await isTransactionSupported();
  if (!supported) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

export const sessionOpt = (session) => (session ? { session } : {});

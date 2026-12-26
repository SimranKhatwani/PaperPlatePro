/**
 * @file MongoDB Atlas / Mongoose connection manager
 * Includes automatic public-DNS fallback for Windows/ISP resolvers blocking SRV lookups.
 * Note: Atlas Network Access allows 0.0.0.0/0 for development/testing;
 * restrict to production server IP(s) before deploying to production.
 */
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

let listenersAttached = false;

const attachListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error('[DB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB disconnected');
  });
};

export const connectDatabase = async (uri = env.MONGODB_URI) => {
  const options = {
    autoIndex: !env.isProduction,
    serverSelectionTimeoutMS: 10000,
  };

  attachListeners();

  try {
    const conn = await mongoose.connect(uri, options);
    console.log(
      `[DB] Connected to MongoDB: ${conn.connection.host}/${conn.connection.name}`
    );
    return conn;
  } catch (error) {
    // Fallback for Windows/ISP DNS resolvers that refuse MongoDB Atlas SRV lookups
    if (
      uri.startsWith('mongodb+srv://') &&
      (error.code === 'ECONNREFUSED' || error.message?.includes('querySrv'))
    ) {
      console.warn(
        '[DB] SRV lookup refused by default DNS; retrying with public DNS servers (8.8.8.8, 1.1.1.1)...'
      );
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      const conn = await mongoose.connect(uri, options);
      console.log(
        `[DB] Connected to MongoDB: ${conn.connection.host}/${conn.connection.name}`
      );
      return conn;
    }

    console.error('[DB] Failed to connect to MongoDB:', error.message);
    throw error;
  }
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log('[DB] MongoDB connection closed gracefully');
  }
};

import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export const connectDatabase = async (uri = env.MONGODB_URI) => {
  try {
    const conn = await mongoose.connect(uri, {
      autoIndex: !env.isProduction,
      serverSelectionTimeoutMS: 10000,
    });

    console.log(
      `[DB] Connected to MongoDB: ${conn.connection.host}/${conn.connection.name}`
    );

    mongoose.connection.on('error', (err) => {
      console.error('[DB] Connection error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[DB] MongoDB disconnected');
    });

    return conn;
  } catch (error) {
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

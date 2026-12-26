/**
 * @file HTTP server entrypoint
 * Connects to MongoDB, starts the Express app, and handles graceful SIGINT/SIGTERM shutdown.
 */
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';

const startServer = async () => {
  await connectDatabase();

  const app = createApp();
  const HOST = '0.0.0.0';
  const server = app.listen(env.PORT, HOST, () => {
    console.log(
      `[SERVER] Paper Plate ERP Backend listening on http://${HOST}:${env.PORT} (${env.NODE_ENV})`
    );
  });

  const shutdown = async (signal) => {
    console.log(`\n[SERVER] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await disconnectDatabase();
        process.exit(0);
      } catch (err) {
        console.error('[SERVER] Error during shutdown:', err.message);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('[SERVER] Forced shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer().catch((err) => {
  console.error('[SERVER] Startup failed:', err.message);
  process.exit(1);
});

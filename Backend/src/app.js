/**
 * @file Express application factory — configures security headers, CORS, rate limiting,
 * body parsing, input sanitization, API v1 routes, 404 handler, and centralized error handler.
 */
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { sanitizeRequestInput } from './middleware/validateRequest.js';
import { generalApiLimiter, writeApiLimiter } from './middleware/rateLimiters.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { ApiError } from './utils/ApiError.js';
import { ApiResponse } from './utils/ApiResponse.js';
import apiRoutes from './routes/index.js';

export const createApp = () => {
  const app = express();
  // Trust first reverse proxy hop in production so client IPs resolve accurately
  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());

  // CORS configured strictly via explicit environment origins (never wildcard with credentials)
  const corsOptions = {
    origin(origin, callback) {
      // Allow non-browser / same-origin requests without an Origin header (e.g. curl, Postman, server-to-server)
      if (!origin) return callback(null, true);
      const normalizedOrigin = origin.trim().replace(/\/+$/, '');
      if (env.allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }
      return callback(
        new ApiError(
          403,
          `Origin '${origin}' is not allowed by CORS policy.`,
          null,
          'CORS_ORIGIN_DENIED'
        )
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'x-branch-id'],
    optionsSuccessStatus: 204,
  };

  app.use(cors(corsOptions));
  // Handle OPTIONS preflight requests explicitly before rate limiting and routes
  app.options('*', cors(corsOptions));

  // Parse cookies before rate limiting so cookie-based JWTs resolve user keys accurately
  app.use(cookieParser());

  // Tenant/user-aware API rate limiters (health & OPTIONS preflight skipped)
  app.use('/api', generalApiLimiter);
  app.use('/api', writeApiLimiter);

  // Parsers (allow up to 15 MB JSON only for GRN supplier invoice attachments; keep global limit at 1 MB)
  app.use((req, res, next) => {
    if (req.method === 'POST' && /^\/api\/v1\/grns\/[^/]+\/attachment$/.test(req.path)) {
      return express.json({ limit: '15mb' })(req, res, next);
    }
    return express.json({ limit: '1mb' })(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // MongoDB operator injection protection
  app.use(sanitizeRequestInput);

  // Health check
  app.get('/api/v1/health', (_req, res) => {
    return ApiResponse.ok(res, 'Paper Plate ERP API is running.', {
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  // API v1 routes
  app.use('/api/v1', apiRoutes);

  // 404 & centralized error handler
  app.use(notFound);
  app.use(errorHandler);

  return app;
};

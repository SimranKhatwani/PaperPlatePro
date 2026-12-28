import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { sanitizeRequestInput } from './middleware/validateRequest.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { ApiError } from './utils/ApiError.js';
import { ApiResponse } from './utils/ApiResponse.js';
import apiRoutes from './routes/index.js';

export const createApp = () => {
  const app = express();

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

  // Global API rate limiter
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      statusCode: 429,
      message: 'Too many requests. Please try again later.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  });
  app.use('/api', apiLimiter);

  // Parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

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

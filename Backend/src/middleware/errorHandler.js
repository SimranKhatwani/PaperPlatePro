import { env } from '../config/env.js';

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, _req, res, _next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error.';
  let errors = err.errors || null;
  let code = err.code || null;

  // Malformed JSON request body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Malformed JSON request body.';
    code = 'INVALID_JSON';
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    statusCode = 409;
    const duplicateFields = Object.keys(err.keyPattern || {});
    message = `Duplicate value for field(s): ${duplicateFields.join(', ') || 'unique field'}.`;
    code = 'DUPLICATE_KEY';
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Database validation failed.';
    errors = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    code = 'VALIDATION_ERROR';
  }

  // Mongoose cast error
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for field '${err.path}'.`;
    code = 'CAST_ERROR';
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
    code = 'INVALID_TOKEN';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
    code = 'TOKEN_EXPIRED';
  }

  // Never expose internal error details or stack traces in production
  if (statusCode === 500 && env.isProduction) {
    message = 'Internal server error.';
    errors = null;
  }

  const responseBody = {
    success: false,
    statusCode,
    message,
    ...(code ? { code } : {}),
    ...(errors ? { errors } : {}),
    ...(!env.isProduction && err.stack ? { stack: err.stack } : {}),
  };

  if (statusCode >= 500) {
    console.error('[ERROR]', err);
  }

  return res.status(statusCode).json(responseBody);
};

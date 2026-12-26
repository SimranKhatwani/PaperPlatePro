/**
 * @file Request input sanitization (MongoDB operator-key guard) & Zod validation middleware.
 */
import { ApiError } from '../utils/ApiError.js';

const hasDangerousMongoKeys = (value) => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousMongoKeys(item));
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (hasDangerousMongoKeys(value[key])) {
      return true;
    }
  }

  return false;
};

export const sanitizeRequestInput = (req, _res, next) => {
  if (
    hasDangerousMongoKeys(req.body) ||
    hasDangerousMongoKeys(req.query) ||
    hasDangerousMongoKeys(req.params)
  ) {
    return next(
      new ApiError(400, 'Invalid request payload: prohibited characters detected.')
    );
  }
  return next();
};

export const validateRequest = (schemas = {}) => {
  return (req, _res, next) => {
    const errors = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            field: issue.path.join('.'),
            message: issue.message,
          });
        }
      } else {
        req[part] = result.data;
      }
    }

    if (errors.length > 0) {
      return next(new ApiError(400, 'Validation failed.', errors, 'VALIDATION_ERROR'));
    }

    return next();
  };
};

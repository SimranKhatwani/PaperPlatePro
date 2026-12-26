/**
 * @file Authentication routes (/api/v1/auth)
 * Public login/logout endpoints plus JWT-protected session & password endpoints.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  changePassword,
  getMe,
  login,
  logout,
} from '../controllers/auth.controller.js';
import {
  changePasswordSchema,
  loginSchema,
} from '../validations/auth.validation.js';

const router = Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many login attempts. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

router.post('/login', loginRateLimiter, validateRequest(loginSchema), login);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);
router.post(
  '/change-password',
  authenticate,
  validateRequest(changePasswordSchema),
  changePassword
);

export default router;

/**
 * @file Authentication routes (/api/v1/auth)
 * Public login/logout endpoints plus JWT-protected session & password endpoints.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { loginLimiter, passwordResetLimiter } from '../middleware/rateLimiters.js';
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

router.post('/login', loginLimiter, validateRequest(loginSchema), login);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);
router.post(
  '/change-password',
  passwordResetLimiter,
  authenticate,
  validateRequest(changePasswordSchema),
  changePassword
);

export default router;

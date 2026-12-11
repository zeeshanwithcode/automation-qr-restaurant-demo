import { Router } from 'express';
import {
  changePassword,
  disableTwoFactor,
  enableTwoFactor,
  forgotPassword,
  getMe,
  listActiveSessions,
  login,
  logout,
  resetPassword,
  revokeOtherSessions,
  setupTwoFactor,
} from '../controllers/adminAuthController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { adminLoginLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validateRequest.js';
import {
  adminLoginSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  totpVerifySchema,
} from '../validators/adminValidator.js';

const router = Router();

// Public auth endpoints (no public signup!)
router.post('/login', adminLoginLimiter, validateBody(adminLoginSchema), login);
router.post('/forgot-password', adminLoginLimiter, validateBody(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', adminLoginLimiter, validateBody(resetPasswordSchema), resetPassword);

// Protected owner auth endpoints
router.get('/me', requireOwnerAuth, getMe);
router.post('/logout', requireOwnerAuth, requireCsrf, logout);
router.post('/change-password', requireOwnerAuth, requireCsrf, validateBody(changePasswordSchema), changePassword);
router.post('/2fa/setup', requireOwnerAuth, requireCsrf, setupTwoFactor);
router.post('/2fa/enable', requireOwnerAuth, requireCsrf, validateBody(totpVerifySchema), enableTwoFactor);
router.post('/2fa/disable', requireOwnerAuth, requireCsrf, validateBody(totpVerifySchema), disableTwoFactor);
router.get('/sessions', requireOwnerAuth, listActiveSessions);
router.post('/sessions/revoke-others', requireOwnerAuth, requireCsrf, revokeOtherSessions);

export default router;

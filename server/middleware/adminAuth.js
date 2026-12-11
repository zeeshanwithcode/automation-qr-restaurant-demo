import crypto from 'crypto';
import { AdminSession } from '../models/AdminSession.js';
import { Owner } from '../models/Owner.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'demo_admin_sid';
export const CSRF_COOKIE_NAME = 'demo_admin_csrf';

export const hashToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

export const generateSecureToken = () => crypto.randomBytes(32).toString('hex');

export const getSessionCookieOptions = (maxAgeMs) => ({
  httpOnly: true,
  sameSite: env.nodeEnv === 'production' ? 'strict' : 'lax',
  secure: env.nodeEnv === 'production',
  path: '/',
  ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
});

export const getCsrfCookieOptions = (maxAgeMs) => ({
  httpOnly: false,
  sameSite: env.nodeEnv === 'production' ? 'strict' : 'lax',
  secure: env.nodeEnv === 'production',
  path: '/',
  ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
});

export const requireOwnerAuth = async (req, _res, next) => {
  try {
    const rawSessionToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawSessionToken) {
      throw new ApiError(401, 'Authentication required.');
    }

    const sessionTokenHash = hashToken(rawSessionToken);
    const session = await AdminSession.findOne({ sessionTokenHash });

    if (!session || session.isRevoked || session.expiresAt <= new Date()) {
      throw new ApiError(401, 'Session expired or invalid. Please log in again.');
    }

    const owner = await Owner.findById(session.owner).select('-passwordHash -twoFactorSecret -twoFactorPendingSecret -resetTokenHash');
    if (!owner || owner.role !== 'owner') {
      throw new ApiError(403, 'Owner authorization required.');
    }

    // Update lastActiveAt if older than 5 minutes
    if (Date.now() - new Date(session.lastActiveAt).getTime() > 5 * 60 * 1000) {
      session.lastActiveAt = new Date();
      await session.save();
    }

    req.owner = owner;
    req.adminSession = session;
    next();
  } catch (err) {
    next(err);
  }
};

export const requireCsrf = (req, _res, next) => {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return next(new ApiError(403, 'CSRF token missing or invalid.'));
  }

  const bufA = Buffer.from(String(cookieToken));
  const bufB = Buffer.from(String(headerToken));

  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return next(new ApiError(403, 'CSRF token mismatch.'));
  }

  return next();
};

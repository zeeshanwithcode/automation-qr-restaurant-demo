import argon2 from 'argon2';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { Owner } from '../models/Owner.js';
import { AdminSession } from '../models/AdminSession.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  generateSecureToken,
  getCsrfCookieOptions,
  getSessionCookieOptions,
  hashToken,
} from '../middleware/adminAuth.js';
import { env } from '../config/env.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const DEFAULT_SESSION_MS = 24 * 60 * 60 * 1000;
const REMEMBER_ME_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

const sanitizeOwner = (owner) => ({
  id: String(owner._id),
  name: owner.name,
  email: owner.email,
  role: owner.role,
  twoFactorEnabled: Boolean(owner.twoFactorEnabled),
  lastLoginAt: owner.lastLoginAt,
});

const issueSessionCookies = async ({ owner, rememberMe, req, res }) => {
  const sessionTtl = rememberMe ? REMEMBER_ME_SESSION_MS : DEFAULT_SESSION_MS;
  const rawSessionToken = generateSecureToken();
  const csrfToken = generateSecureToken();

  await AdminSession.create({
    sessionTokenHash: hashToken(rawSessionToken),
    owner: owner._id,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    ipAddress: String(req.headers['x-forwarded-for'] || req.ip || '').slice(0, 100),
    expiresAt: new Date(Date.now() + sessionTtl),
  });

  res.cookie(SESSION_COOKIE_NAME, rawSessionToken, getSessionCookieOptions(sessionTtl));
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(sessionTtl));

  return csrfToken;
};

export const login = asyncHandler(async (req, res) => {
  const { email, password, rememberMe, totpCode } = req.body;
  const normalizedEmail = email.toLowerCase();

  const owner = await Owner.findOne({ email: normalizedEmail });

  if (!owner) {
    await logAuditEvent({
      action: 'owner.login',
      actorEmail: normalizedEmail,
      status: 'failure',
      details: 'Invalid credentials attempt',
      req,
    });
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (owner.lockUntil && owner.lockUntil > new Date()) {
    const minutesLeft = Math.ceil((owner.lockUntil.getTime() - Date.now()) / 60000);
    await logAuditEvent({
      action: 'owner.login',
      actorEmail: normalizedEmail,
      resourceType: 'Owner',
      resourceId: owner._id,
      status: 'failure',
      details: 'Blocked due to temporary account lockout',
      req,
    });
    throw new ApiError(423, `Account temporarily locked. Try again in ${minutesLeft} minute(s).`);
  }

  const passwordValid = await argon2.verify(owner.passwordHash, password);
  if (!passwordValid) {
    owner.failedLoginAttempts += 1;
    if (owner.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      owner.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    }
    await owner.save();

    await logAuditEvent({
      action: 'owner.login',
      actorEmail: normalizedEmail,
      resourceType: 'Owner',
      resourceId: owner._id,
      status: 'failure',
      details: `Invalid password (attempt ${owner.failedLoginAttempts})`,
      req,
    });
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (owner.twoFactorEnabled) {
    if (!totpCode) {
      return res.status(200).json({
        success: true,
        requiresTwoFactor: true,
        message: 'Two-factor authentication code required.',
      });
    }
    const totpResult = verifySync({
      token: String(totpCode).trim(),
      secret: owner.twoFactorSecret,
    });
    if (!totpResult?.valid) {
      await logAuditEvent({
        action: 'owner.login.2fa',
        actorEmail: normalizedEmail,
        resourceType: 'Owner',
        resourceId: owner._id,
        status: 'failure',
        details: 'Invalid 2FA code',
        req,
      });
      throw new ApiError(401, 'Invalid two-factor authentication code.');
    }
  }

  owner.failedLoginAttempts = 0;
  owner.lockUntil = null;
  owner.lastLoginAt = new Date();
  await owner.save();

  const csrfToken = await issueSessionCookies({ owner, rememberMe, req, res });

  await logAuditEvent({
    action: 'owner.login',
    actorEmail: owner.email,
    resourceType: 'Owner',
    resourceId: owner._id,
    status: 'success',
    details: 'Owner logged in',
    req,
  });

  res.status(200).json({
    success: true,
    requiresTwoFactor: false,
    data: {
      owner: sanitizeOwner(owner),
      csrfToken,
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  if (req.adminSession) {
    req.adminSession.isRevoked = true;
    req.adminSession.revokedAt = new Date();
    await req.adminSession.save();
  }

  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
  res.clearCookie(CSRF_COOKIE_NAME, getCsrfCookieOptions());

  await logAuditEvent({
    action: 'owner.logout',
    actorEmail: req.owner?.email || '',
    resourceType: 'AdminSession',
    resourceId: req.adminSession?._id || '',
    status: 'success',
    details: 'Owner logged out',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
});

export const getMe = asyncHandler(async (req, res) => {
  let csrfToken = req.cookies?.[CSRF_COOKIE_NAME];
  if (!csrfToken) {
    csrfToken = generateSecureToken();
    res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(DEFAULT_SESSION_MS));
  }

  res.status(200).json({
    success: true,
    data: {
      owner: sanitizeOwner(req.owner),
      csrfToken,
    },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const normalizedEmail = req.body.email.toLowerCase();
  const owner = await Owner.findOne({ email: normalizedEmail });

  if (owner) {
    const rawResetToken = generateSecureToken();
    owner.resetTokenHash = hashToken(rawResetToken);
    owner.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await owner.save();

    await logAuditEvent({
      action: 'owner.password_reset_requested',
      actorEmail: owner.email,
      resourceType: 'Owner',
      resourceId: owner._id,
      status: 'success',
      details: 'Password reset token issued (15 min TTL)',
      req,
    });

    if (env.nodeEnv === 'development') {
      console.log(
        `[DEV PASSWORD RESET] ${env.clientUrl}/admin/login?resetToken=${rawResetToken}`
      );
    }
  }

  // Always return generic message to avoid revealing email existence
  res.status(200).json({
    success: true,
    message: 'If that owner email is registered, password reset instructions have been issued.',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  const tokenHash = hashToken(token);

  const owner = await Owner.findOne({
    resetTokenHash: tokenHash,
    resetTokenExpiresAt: { $gt: new Date() },
  });

  if (!owner) {
    throw new ApiError(400, 'Reset token is invalid or has expired.');
  }

  owner.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  owner.resetTokenHash = null;
  owner.resetTokenExpiresAt = null;
  owner.failedLoginAttempts = 0;
  owner.lockUntil = null;
  await owner.save();

  // Revoke all existing sessions for security
  await AdminSession.updateMany(
    { owner: owner._id, isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date() } }
  );

  await logAuditEvent({
    action: 'owner.password_reset_completed',
    actorEmail: owner.email,
    resourceType: 'Owner',
    resourceId: owner._id,
    status: 'success',
    details: 'Password reset completed and active sessions revoked',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Password updated successfully. Please log in with your new password.',
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const owner = await Owner.findById(req.owner._id);

  const valid = await argon2.verify(owner.passwordHash, currentPassword);
  if (!valid) {
    await logAuditEvent({
      action: 'owner.password_change',
      actorEmail: owner.email,
      resourceType: 'Owner',
      resourceId: owner._id,
      status: 'failure',
      details: 'Incorrect current password',
      req,
    });
    throw new ApiError(400, 'Current password is incorrect.');
  }

  owner.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  await owner.save();

  // Revoke all OTHER sessions
  await AdminSession.updateMany(
    { owner: owner._id, _id: { $ne: req.adminSession._id }, isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date() } }
  );

  await logAuditEvent({
    action: 'owner.password_change',
    actorEmail: owner.email,
    resourceType: 'Owner',
    resourceId: owner._id,
    status: 'success',
    details: 'Owner changed password',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Password changed successfully.',
  });
});

export const setupTwoFactor = asyncHandler(async (req, res) => {
  const owner = await Owner.findById(req.owner._id);
  const secret = generateSecret();
  owner.twoFactorPendingSecret = secret;
  await owner.save();

  const otpauthUrl = generateURI({
    issuer: `${env.restaurantName} Admin`,
    label: owner.email,
    secret,
  });
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

  res.status(200).json({
    success: true,
    data: {
      secret,
      qrDataUrl,
    },
  });
});

export const enableTwoFactor = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const owner = await Owner.findById(req.owner._id);

  if (!owner.twoFactorPendingSecret) {
    throw new ApiError(400, 'Initialize 2FA setup first.');
  }

  const totpResult = verifySync({ token: code, secret: owner.twoFactorPendingSecret });
  if (!totpResult?.valid) {
    throw new ApiError(400, 'Invalid authenticator code.');
  }

  owner.twoFactorSecret = owner.twoFactorPendingSecret;
  owner.twoFactorPendingSecret = null;
  owner.twoFactorEnabled = true;
  await owner.save();

  await logAuditEvent({
    action: 'owner.2fa_enabled',
    actorEmail: owner.email,
    resourceType: 'Owner',
    resourceId: owner._id,
    status: 'success',
    details: 'Two-factor authentication enabled',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Two-factor authentication is now enabled.',
  });
});

export const disableTwoFactor = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const owner = await Owner.findById(req.owner._id);

  if (!owner.twoFactorEnabled) {
    throw new ApiError(400, '2FA is not enabled.');
  }

  const totpResult = verifySync({ token: code, secret: owner.twoFactorSecret });
  if (!totpResult?.valid) {
    throw new ApiError(400, 'Invalid authenticator code.');
  }

  owner.twoFactorEnabled = false;
  owner.twoFactorSecret = null;
  owner.twoFactorPendingSecret = null;
  await owner.save();

  await logAuditEvent({
    action: 'owner.2fa_disabled',
    actorEmail: owner.email,
    resourceType: 'Owner',
    resourceId: owner._id,
    status: 'success',
    details: 'Two-factor authentication disabled',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Two-factor authentication disabled.',
  });
});

export const listActiveSessions = asyncHandler(async (req, res) => {
  const sessions = await AdminSession.find({
    owner: req.owner._id,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  })
    .sort({ lastActiveAt: -1 })
    .lean();

  res.status(200).json({
    success: true,
    data: sessions.map((s) => ({
      id: String(s._id),
      isCurrent: String(s._id) === String(req.adminSession._id),
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      lastActiveAt: s.lastActiveAt,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
    })),
  });
});

export const revokeOtherSessions = asyncHandler(async (req, res) => {
  const result = await AdminSession.updateMany(
    { owner: req.owner._id, _id: { $ne: req.adminSession._id }, isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date() } }
  );

  await logAuditEvent({
    action: 'owner.sessions_revoked_others',
    actorEmail: req.owner.email,
    resourceType: 'AdminSession',
    status: 'success',
    details: `Revoked ${result.modifiedCount} other session(s)`,
    req,
  });

  res.status(200).json({
    success: true,
    message: `Logged out ${result.modifiedCount} other session(s).`,
  });
});

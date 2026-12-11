import { AuditLog } from '../models/AuditLog.js';

export const logAuditEvent = async ({
  action,
  actorEmail = '',
  resourceType = '',
  resourceId = '',
  status = 'success',
  details = '',
  req = null,
}) => {
  try {
    const ipAddress = req
      ? String(req.headers['x-forwarded-for'] || req.ip || '').slice(0, 100)
      : '';
    const userAgent = req ? String(req.headers['user-agent'] || '').slice(0, 300) : '';

    await AuditLog.create({
      action,
      actorEmail,
      resourceType,
      resourceId: resourceId ? String(resourceId) : '',
      status,
      details: String(details || '').slice(0, 500),
      ipAddress,
      userAgent,
    });
  } catch (err) {
    console.error('[AUDIT_LOG_ERROR]', err.message);
  }
};

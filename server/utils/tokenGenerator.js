import crypto from 'crypto';

/**
 * Generates a cryptographically secure random token for permanent table QRs.
 */
export const generateTableToken = () => crypto.randomBytes(24).toString('hex');

/**
 * Generates a human-readable, collision-resistant order number: ORD-YYYYMMDD-XXXXXX
 */
export const generateOrderNumber = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${year}${month}${day}-${randomSuffix}`;
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const sanitizeValue = (val) => {
  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(k) || k.startsWith('$') || k.includes('.')) {
        continue;
      }
      clean[k] = sanitizeValue(v);
    }
    return clean;
  }
  return val;
};

/**
 * Strips MongoDB operator keys ($gt, $ne, etc.) and prototype pollution keys
 * from req.body and req.query without mutating Express read-only getters.
 */
export const sanitizeRequest = (req, _res, next) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      if (FORBIDDEN_KEYS.has(key) || key.startsWith('$')) {
        delete req.query[key];
      } else if (typeof req.query[key] === 'object') {
        req.query[key] = sanitizeValue(req.query[key]);
      }
    }
  }
  next();
};

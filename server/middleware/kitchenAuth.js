import { KitchenDevice } from '../models/KitchenDevice.js';
import { AdminSession } from '../models/AdminSession.js';
import { Owner } from '../models/Owner.js';
import { ApiError } from '../utils/ApiError.js';
import { hashToken, SESSION_COOKIE_NAME } from './adminAuth.js';
import { KITCHEN_COOKIE_NAME } from '../services/socketService.js';

export const requireKitchenAuth = async (req, _res, next) => {
  try {
    // 1. Check dedicated kitchen device token (cookie or header)
    const rawKitchenToken =
      req.cookies?.[KITCHEN_COOKIE_NAME] || req.headers['x-kitchen-token'] || '';

    if (rawKitchenToken) {
      const device = await KitchenDevice.findOne({
        deviceTokenHash: hashToken(rawKitchenToken),
        isActive: true,
      });
      if (device) {
        device.lastSeenAt = new Date();
        await device.save();
        req.kitchenDevice = device;
        return next();
      }
    }

    // 2. Also allow an authenticated Owner session to view/operate /kitchen
    const rawAdminSid = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawAdminSid) {
      const adminSession = await AdminSession.findOne({
        sessionTokenHash: hashToken(rawAdminSid),
        isRevoked: false,
        expiresAt: { $gt: new Date() },
      }).lean();

      if (adminSession) {
        const owner = await Owner.findById(adminSession.owner).select('_id email role').lean();
        if (owner?.role === 'owner') {
          req.owner = owner;
          return next();
        }
      }
    }

    throw new ApiError(401, 'Kitchen device authorization required.');
  } catch (err) {
    next(err);
  }
};

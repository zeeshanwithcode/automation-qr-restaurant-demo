import { Restaurant } from '../models/Restaurant.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';

export const getAdminSettings = asyncHandler(async (_req, res) => {
  const [restaurant, auditLogs] = await Promise.all([
    Restaurant.findOne({ isActive: true }).lean(),
    AuditLog.find().sort({ createdAt: -1 }).limit(25).lean(),
  ]);

  if (!restaurant) {
    throw new ApiError(404, 'Restaurant configuration not found.');
  }

  res.status(200).json({
    success: true,
    data: {
      restaurant: {
        id: String(restaurant._id),
        name: restaurant.name,
        tagline: restaurant.tagline,
        logoUrl: restaurant.logoUrl || '',
        phone: restaurant.phone || '',
        address: restaurant.address || '',
        openingHours: restaurant.openingHours || '',
        currency: restaurant.currency,
        currencySymbol: restaurant.currencySymbol,
        timezone: restaurant.timezone || 'Asia/Kolkata',
        isMenuVisible: restaurant.isMenuVisible ?? true,
        isAcceptingOrders: restaurant.isAcceptingOrders ?? true,
      },
      auditLogs: auditLogs.map((log) => ({
        id: String(log._id),
        action: log.action,
        actorEmail: log.actorEmail,
        resourceType: log.resourceType,
        status: log.status,
        details: log.details,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
      })),
    },
  });
});

export const updateAdminSettings = asyncHandler(async (req, res) => {
  const restaurant = await Restaurant.findOne({ isActive: true });
  if (!restaurant) {
    throw new ApiError(404, 'Restaurant configuration not found.');
  }

  const allowedFields = [
    'name',
    'tagline',
    'logoUrl',
    'phone',
    'address',
    'openingHours',
    'currency',
    'currencySymbol',
    'timezone',
    'isMenuVisible',
    'isAcceptingOrders',
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      restaurant[field] = req.body[field];
    }
  }

  await restaurant.save();

  await logAuditEvent({
    action: 'settings.updated',
    actorEmail: req.owner.email,
    resourceType: 'Restaurant',
    resourceId: restaurant._id,
    status: 'success',
    details: 'Updated restaurant settings',
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Settings updated successfully.',
    data: {
      id: String(restaurant._id),
      name: restaurant.name,
      tagline: restaurant.tagline,
      timezone: restaurant.timezone,
      isMenuVisible: restaurant.isMenuVisible,
      isAcceptingOrders: restaurant.isAcceptingOrders,
    },
  });
});

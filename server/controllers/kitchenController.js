import crypto from 'crypto';
import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { KitchenDevice } from '../models/KitchenDevice.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { hashToken } from '../middleware/adminAuth.js';
import { emitOrderStatusUpdated, KITCHEN_COOKIE_NAME } from '../services/socketService.js';
import { recalculateTableSession } from '../services/tableSessionService.js';
import { logAuditEvent } from '../services/auditService.js';

const VALID_KITCHEN_TRANSITIONS = {
  new: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'served',
};

const formatKitchenOrder = (o) => ({
  id: String(o._id),
  orderNumber: o.orderNumber,
  tableNumber: o.tableNumber,
  items: (o.items || []).map((i) => ({
    menuItemId: String(i.menuItem),
    name: i.name,
    dietaryType: i.dietaryType,
    quantity: i.quantity,
    specialInstructions: i.specialInstructions || '',
  })),
  specialInstructions: o.specialInstructions || '',
  orderStatus: o.orderStatus,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

export const getKitchenAuthStatus = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      authorized: true,
      mode: req.owner ? 'owner' : 'kitchen_device',
      deviceName: req.kitchenDevice?.deviceName || 'Owner Session',
    },
  });
});

export const pairKitchenDevice = asyncHandler(async (req, res) => {
  const code = String(req.body?.pairingCode || '').trim().toUpperCase();
  if (!code || code.length < 6) {
    throw new ApiError(400, 'Valid 6-character pairing code is required.');
  }

  const device = await KitchenDevice.findOne({
    pairingCode: code,
    pairingCodeExpiresAt: { $gt: new Date() },
    isActive: true,
  });

  if (!device) {
    throw new ApiError(401, 'Invalid or expired kitchen pairing code.');
  }

  const rawDeviceToken = crypto.randomBytes(24).toString('hex');
  device.deviceTokenHash = hashToken(rawDeviceToken);
  device.pairingCode = null;
  device.pairingCodeExpiresAt = null;
  device.lastSeenAt = new Date();
  await device.save();

  res.cookie(KITCHEN_COOKIE_NAME, rawDeviceToken, {
    httpOnly: true,
    sameSite: env.nodeEnv === 'production' ? 'strict' : 'lax',
    secure: env.nodeEnv === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });

  await logAuditEvent({
    action: 'kitchen.device_paired',
    resourceType: 'KitchenDevice',
    resourceId: device._id,
    status: 'success',
    details: `Kitchen device "${device.deviceName}" paired`,
    req,
  });

  res.status(200).json({
    success: true,
    data: {
      deviceName: device.deviceName,
      kitchenToken: rawDeviceToken,
    },
  });
});

export const listKitchenOrders = asyncHandler(async (_req, res) => {
  const [activeOrders, recentlyServed] = await Promise.all([
    Order.find({
      orderStatus: { $in: ['new', 'accepted', 'preparing', 'ready'] },
    })
      .sort({ createdAt: 1 })
      .lean(),
    Order.find({
      orderStatus: 'served',
    })
      .sort({ updatedAt: -1 })
      .limit(12)
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      activeOrders: activeOrders.map(formatKitchenOrder),
      recentlyServed: recentlyServed.map(formatKitchenOrder),
    },
  });
});

export const advanceKitchenOrderStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const requestedStatus = String(req.body?.orderStatus || '').trim().toLowerCase();

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid order ID.');
  }

  const order = await Order.findById(id);
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }

  if (order.orderStatus === 'cancelled') {
    throw new ApiError(400, 'Cancelled orders cannot be advanced in kitchen.');
  }

  const expectedNext = VALID_KITCHEN_TRANSITIONS[order.orderStatus];
  if (!expectedNext || requestedStatus !== expectedNext) {
    throw new ApiError(
      400,
      `Invalid status transition from "${order.orderStatus}" to "${requestedStatus}". Expected "${expectedNext || 'none'}".`
    );
  }

  order.orderStatus = expectedNext;
  await order.save();

  if (order.tableSessionId) {
    await recalculateTableSession(order.tableSessionId);
  }
  emitOrderStatusUpdated(order);

  res.status(200).json({
    success: true,
    data: formatKitchenOrder(order),
  });
});

// Owner-only endpoints for creating/listing/revoking kitchen devices
export const createKitchenPairingCode = asyncHandler(async (req, res) => {
  const deviceName = String(req.body?.deviceName || 'Main Kitchen Display').trim().slice(0, 60);
  const pairingCode = crypto.randomBytes(3).toString('hex').toUpperCase();

  const device = await KitchenDevice.create({
    deviceName,
    pairingCode,
    pairingCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
    isActive: true,
    authorizedBy: req.owner._id,
  });

  await logAuditEvent({
    action: 'kitchen.pairing_code_created',
    actorEmail: req.owner.email,
    resourceType: 'KitchenDevice',
    resourceId: device._id,
    status: 'success',
    details: `Generated pairing code for "${device.deviceName}"`,
    req,
  });

  res.status(201).json({
    success: true,
    data: {
      id: String(device._id),
      deviceName: device.deviceName,
      pairingCode,
      expiresAt: device.pairingCodeExpiresAt,
    },
  });
});

export const listKitchenDevices = asyncHandler(async (_req, res) => {
  const devices = await KitchenDevice.find().sort({ createdAt: -1 }).lean();
  res.status(200).json({
    success: true,
    data: devices.map((d) => ({
      id: String(d._id),
      deviceName: d.deviceName,
      isActive: d.isActive,
      isPaired: Boolean(d.deviceTokenHash),
      lastSeenAt: d.lastSeenAt,
      createdAt: d.createdAt,
      revokedAt: d.revokedAt,
    })),
  });
});

export const revokeKitchenDevice = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid device ID.');
  }
  const device = await KitchenDevice.findById(id);
  if (!device) {
    throw new ApiError(404, 'Kitchen device not found.');
  }

  device.isActive = false;
  device.revokedAt = new Date();
  await device.save();

  await logAuditEvent({
    action: 'kitchen.device_revoked',
    actorEmail: req.owner.email,
    resourceType: 'KitchenDevice',
    resourceId: device._id,
    status: 'success',
    details: `Revoked kitchen device "${device.deviceName}"`,
    req,
  });

  res.status(200).json({
    success: true,
    message: `Kitchen device "${device.deviceName}" revoked.`,
  });
});

import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';
import { getRestaurantTimezone, resolveDateRange } from '../services/analyticsService.js';
import { emitOrderStatusUpdated } from '../services/socketService.js';
import { recalculateTableSession } from '../services/tableSessionService.js';

export const listAdminOrders = asyncHandler(async (req, res) => {
  const {
    search = '',
    orderStatus = 'all',
    paymentStatus = 'all',
    startDate,
    endDate,
    page = '1',
    limit = '20',
  } = req.query;

  const filter = {};

  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.orderNumber = new RegExp(escaped, 'i');
  }

  if (orderStatus && orderStatus !== 'all') {
    filter.orderStatus = String(orderStatus);
  }

  if (paymentStatus && paymentStatus !== 'all') {
    filter.paymentStatus = String(paymentStatus);
  }

  if (startDate || endDate) {
    const timezone = await getRestaurantTimezone();
    const range = resolveDateRange({
      preset: 'custom',
      startDate: startDate || endDate,
      endDate: endDate || startDate,
      timezone,
    });
    filter.createdAt = { $gte: range.startUtc, $lte: range.endUtc };
  }

  const parsedPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (parsedPage - 1) * parsedLimit;

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsedLimit).lean(),
    Order.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages: Math.ceil(total / parsedLimit),
    },
    data: orders.map((o) => ({
      id: String(o._id),
      orderNumber: o.orderNumber,
      tableNumber: o.tableNumber,
      customerName: o.customerName || '',
      specialInstructions: o.specialInstructions || '',
      items: o.items,
      subtotalPaise: o.subtotalPaise,
      totalPaise: o.totalPaise,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    })),
  });
});

export const getAdminOrderDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid order ID.');
  }
  const order = await Order.findById(id).lean();
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }

  res.status(200).json({
    success: true,
    data: {
      id: String(order._id),
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      customerName: order.customerName || '',
      specialInstructions: order.specialInstructions || '',
      items: order.items,
      subtotalPaise: order.subtotalPaise,
      totalPaise: order.totalPaise,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      paymentReference: order.paymentReference || null,
      paidAt: order.paidAt || null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    },
  });
});

export const updateAdminOrderStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { orderStatus } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid order ID.');
  }

  const order = await Order.findById(id);
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }

  const previousStatus = order.orderStatus;
  order.orderStatus = orderStatus;
  await order.save();

  if (order.tableSessionId) {
    await recalculateTableSession(order.tableSessionId);
  }
  emitOrderStatusUpdated(order);

  await logAuditEvent({
    action: 'order.status_updated',
    actorEmail: req.owner.email,
    resourceType: 'Order',
    resourceId: order._id,
    status: 'success',
    details: `${order.orderNumber}: ${previousStatus} -> ${orderStatus}`,
    req,
  });

  res.status(200).json({
    success: true,
    data: {
      id: String(order._id),
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      updatedAt: order.updatedAt,
    },
  });
});

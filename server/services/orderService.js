import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { Table } from '../models/Table.js';
import { TableSession } from '../models/TableSession.js';
import { MenuItem } from '../models/MenuItem.js';
import { Restaurant } from '../models/Restaurant.js';
import { ApiError } from '../utils/ApiError.js';
import { generateOrderNumber } from '../utils/tokenGenerator.js';
import { emitOrderCreated } from './socketService.js';
import {
  ACTIVE_SESSION_STATUSES,
  recalculateTableSession,
} from './tableSessionService.js';

/**
 * Formats an Order document for public customer responses without exposing unnecessary PII.
 */
export const formatPublicOrder = (orderDoc) => {
  const order = orderDoc.toObject ? orderDoc.toObject({ virtuals: true }) : orderDoc;
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    tableNumber: order.tableNumber,
    items: (order.items || []).map((item) => ({
      menuItemId: String(item.menuItem),
      name: item.name,
      dietaryType: item.dietaryType,
      unitPricePaise: item.unitPricePaise,
      unitPrice: Number((item.unitPricePaise / 100).toFixed(2)),
      quantity: item.quantity,
      subtotalPaise: item.subtotalPaise,
      subtotal: Number((item.subtotalPaise / 100).toFixed(2)),
      specialInstructions: item.specialInstructions || '',
    })),
    subtotalPaise: order.subtotalPaise,
    subtotal: Number((order.subtotalPaise / 100).toFixed(2)),
    totalPaise: order.totalPaise,
    total: Number((order.totalPaise / 100).toFixed(2)),
    specialInstructions: order.specialInstructions || '',
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
};

export const createCustomerOrder = async ({
  tableToken,
  items,
  customerName = '',
  specialInstructions = '',
  clientRequestId,
  sessionToken,
}) => {
  // 1. Validate table token and active status
  const table = await Table.findOne({ qrToken: tableToken });
  if (!table) {
    throw new ApiError(404, 'Invalid table QR token. Please scan a valid table QR code.');
  }
  if (!table.isActive) {
    throw new ApiError(403, `Table ${table.tableNumber} is currently inactive.`);
  }

  // 1b. If sessionToken is provided, verify the session is still active
  if (sessionToken) {
    const session = await TableSession.findOne({ sessionToken });
    if (!session || String(session.table) !== String(table._id)) {
      throw new ApiError(401, 'Invalid table session. Please scan the table QR code again.');
    }
    if (!ACTIVE_SESSION_STATUSES.includes(session.status) || session.expiresAt <= new Date()) {
      throw new ApiError(401, 'Your session has expired after payment. Please scan the table QR code again.');
    }
  }

  // 2. Duplicate submission protection via idempotency key
  if (clientRequestId) {
    const existingOrder = await Order.findOne({ clientRequestId });
    if (existingOrder) {
      return { order: formatPublicOrder(existingOrder), isDuplicate: true };
    }
  }

  // 3. Load restaurant limits
  const restaurant = await Restaurant.findOne({ isActive: true }).lean();
  const maxItemQuantity = restaurant?.settings?.maxItemQuantity ?? 20;
  const maxOrderItems = restaurant?.settings?.maxOrderItems ?? 50;

  if (items.length > maxOrderItems) {
    throw new ApiError(400, `Cannot exceed ${maxOrderItems} line items per order.`);
  }

  // 4. Deduplicate/merge identical menuItemId + specialInstructions or validate each
  const requestedIds = [...new Set(items.map((item) => item.menuItemId))];
  const menuItems = await MenuItem.find({
    _id: { $in: requestedIds },
  }).lean();

  const menuItemMap = new Map(menuItems.map((m) => [String(m._id), m]));

  const orderItems = [];
  let subtotalPaise = 0;

  for (const requestedItem of items) {
    const dbItem = menuItemMap.get(requestedItem.menuItemId);
    if (!dbItem || !dbItem.isActive) {
      throw new ApiError(400, `Menu item (${requestedItem.menuItemId}) does not exist or is no longer on the menu.`);
    }
    if (!dbItem.isAvailable) {
      throw new ApiError(400, `"${dbItem.name}" is currently unavailable.`);
    }
    if (!Number.isInteger(requestedItem.quantity) || requestedItem.quantity < 1 || requestedItem.quantity > maxItemQuantity) {
      throw new ApiError(400, `Quantity for "${dbItem.name}" must be between 1 and ${maxItemQuantity}.`);
    }

    const unitPricePaise = dbItem.pricePaise;
    const itemSubtotalPaise = unitPricePaise * requestedItem.quantity;
    subtotalPaise += itemSubtotalPaise;

    orderItems.push({
      menuItem: dbItem._id,
      name: dbItem.name,
      dietaryType: dbItem.dietaryType,
      unitPricePaise,
      quantity: requestedItem.quantity,
      subtotalPaise: itemSubtotalPaise,
      specialInstructions: requestedItem.specialInstructions || '',
    });
  }

  // Phase 1 billing: no GST or additional charges
  const totalPaise = subtotalPaise;

  // 5. Generate unique order number with collision retry
  let savedOrder = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const orderNumber = generateOrderNumber();
    try {
      savedOrder = await Order.create({
        orderNumber,
        table: table._id,
        tableNumber: table.tableNumber,
        items: orderItems,
        subtotalPaise,
        totalPaise,
        customerName: customerName.trim(),
        specialInstructions: specialInstructions.trim(),
        orderStatus: 'new',
        paymentStatus: 'pending',
        ...(sessionToken ? { tableSessionId: sessionToken } : {}),
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      break;
    } catch (err) {
      if (err.code === 11000 && err.keyPattern?.clientRequestId && clientRequestId) {
        const existingOrder = await Order.findOne({ clientRequestId });
        if (existingOrder) {
          return { order: formatPublicOrder(existingOrder), isDuplicate: true };
        }
      }
      if (err.code === 11000 && err.keyPattern?.orderNumber && attempt < 2) {
        continue;
      }
      throw err;
    }
  }

  if (sessionToken) {
    await recalculateTableSession(sessionToken);
  }
  emitOrderCreated(savedOrder);

  return { order: formatPublicOrder(savedOrder), isDuplicate: false };
};

export const getOrderById = async (orderId) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new ApiError(400, 'Invalid order ID format.');
  }
  const order = await Order.findById(orderId);
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }
  return formatPublicOrder(order);
};

export const getOrderByNumber = async (orderNumber) => {
  const normalized = String(orderNumber || '').trim().toUpperCase();
  if (!normalized) {
    throw new ApiError(400, 'Order number is required.');
  }
  const order = await Order.findOne({ orderNumber: normalized });
  if (!order) {
    throw new ApiError(404, `Order ${normalized} was not found.`);
  }
  return formatPublicOrder(order);
};

import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { AdminSession } from '../models/AdminSession.js';
import { Owner } from '../models/Owner.js';
import { KitchenDevice } from '../models/KitchenDevice.js';
import { Order } from '../models/Order.js';
import { hashToken, SESSION_COOKIE_NAME } from '../middleware/adminAuth.js';

export const KITCHEN_COOKIE_NAME = 'demo_kitchen_device';

let ioInstance = null;

const parseCookies = (cookieHeader = '') => {
  const result = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      result[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return result;
};

const verifyOwnerFromCookie = async (cookies) => {
  const rawSid = cookies[SESSION_COOKIE_NAME];
  if (!rawSid) return null;
  const session = await AdminSession.findOne({
    sessionTokenHash: hashToken(rawSid),
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session) return null;
  const owner = await Owner.findById(session.owner).select('_id email role').lean();
  return owner?.role === 'owner' ? owner : null;
};

const verifyKitchenFromHandshake = async (socket, cookies) => {
  const rawToken =
    socket.handshake.auth?.kitchenToken || cookies[KITCHEN_COOKIE_NAME] || '';
  if (!rawToken) return null;

  const device = await KitchenDevice.findOne({
    deviceTokenHash: hashToken(rawToken),
    isActive: true,
  });
  if (!device) return null;

  device.lastSeenAt = new Date();
  await device.save();
  return device;
};

export const initSocketServer = (httpServer) => {
  const allowedOrigins = (process.env.CLIENT_URL || env.clientUrl)
    .split(',')
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== '*');

  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Socket CORS not allowed'));
      },
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 25000,
  });

  ioInstance.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers?.cookie || '');
      const owner = await verifyOwnerFromCookie(cookies);
      const kitchenDevice = owner ? null : await verifyKitchenFromHandshake(socket, cookies);

      socket.data.owner = owner;
      socket.data.kitchenDevice = kitchenDevice;
      next();
    } catch {
      next();
    }
  });

  ioInstance.on('connection', (socket) => {
    // Auto-join admin room for authenticated owner
    if (socket.data.owner) {
      socket.join('admin');
    }

    socket.on('kitchen:subscribe', (_payload, ack) => {
      if (!socket.data.owner && !socket.data.kitchenDevice) {
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Unauthorized kitchen subscription.' });
        }
        return;
      }
      socket.join('kitchen');
      if (typeof ack === 'function') {
        ack({ success: true });
      }
    });

    socket.on('kitchen:unsubscribe', () => {
      socket.leave('kitchen');
    });

    socket.on('customer:subscribe-order', async (payload = {}, ack) => {
      try {
        const orderNumber = String(payload.orderNumber || '').trim().toUpperCase();
        if (!/^ORD-\d{8}-[A-F0-9]{6}$/.test(orderNumber)) {
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Invalid order number format.' });
          }
          return;
        }
        const order = await Order.findOne({ orderNumber }).select('orderNumber tableSessionId').lean();
        if (!order) {
          if (typeof ack === 'function') {
            ack({ success: false, message: 'Order not found.' });
          }
          return;
        }
        socket.join(`order:${order.orderNumber}`);
        if (order.tableSessionId) {
          socket.join(`session:${order.tableSessionId}`);
        }
        if (typeof ack === 'function') {
          ack({ success: true });
        }
      } catch {
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Subscription failed.' });
        }
      }
    });

    socket.on('customer:subscribe-session', (payload = {}, ack) => {
      const sessionToken = String(payload.sessionToken || '').trim();
      if (!sessionToken || sessionToken.length < 16) {
        if (typeof ack === 'function') {
          ack({ success: false, message: 'Invalid session token.' });
        }
        return;
      }
      socket.join(`session:${sessionToken}`);
      if (typeof ack === 'function') {
        ack({ success: true });
      }
    });
  });

  return ioInstance;
};

export const getIO = () => ioInstance;

const toKitchenSafeOrder = (orderDoc) => {
  const o = orderDoc.toObject ? orderDoc.toObject() : orderDoc;
  return {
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
  };
};

export const emitOrderCreated = (orderDoc) => {
  if (!ioInstance || !orderDoc) return;
  const kitchenPayload = toKitchenSafeOrder(orderDoc);
  const o = orderDoc.toObject ? orderDoc.toObject() : orderDoc;

  ioInstance.to('kitchen').emit('order:new', kitchenPayload);
  ioInstance.to('admin').emit('order:new', {
    ...kitchenPayload,
    totalPaise: o.totalPaise,
    paymentStatus: o.paymentStatus,
    customerName: o.customerName || '',
  });
};

export const emitOrderStatusUpdated = (orderDoc) => {
  if (!ioInstance || !orderDoc) return;
  const o = orderDoc.toObject ? orderDoc.toObject() : orderDoc;
  const kitchenPayload = toKitchenSafeOrder(o);

  ioInstance.to('kitchen').emit('order:updated', kitchenPayload);
  ioInstance.to('admin').emit('order:updated', {
    ...kitchenPayload,
    totalPaise: o.totalPaise,
    paymentStatus: o.paymentStatus,
  });

  const customerPayload = {
    orderNumber: o.orderNumber,
    tableNumber: o.tableNumber,
    orderStatus: o.orderStatus,
    paymentStatus: o.paymentStatus,
    updatedAt: o.updatedAt,
  };
  ioInstance.to(`order:${o.orderNumber}`).emit('order:updated', customerPayload);

  if (['accepted', 'preparing', 'ready', 'served'].includes(o.orderStatus)) {
    ioInstance.to(`order:${o.orderNumber}`).emit(`order:${o.orderStatus}`, customerPayload);
  }
};

export const emitPaymentUpdated = (sessionDoc, paymentDoc) => {
  if (!ioInstance || !paymentDoc) return;
  const payload = {
    paymentId: paymentDoc.paymentId,
    tableNumber: paymentDoc.tableNumber,
    amountPaise: paymentDoc.amountPaise,
    paymentStatus: paymentDoc.paymentStatus,
    paymentMethod: paymentDoc.paymentMethod,
    sessionStatus: sessionDoc?.status || null,
    outstandingBalancePaise: sessionDoc?.outstandingBalancePaise ?? null,
    verifiedAt: paymentDoc.verifiedAt,
  };

  ioInstance.to('admin').emit('payment:updated', payload);
  if (sessionDoc?.sessionToken) {
    ioInstance.to(`session:${sessionDoc.sessionToken}`).emit('payment:updated', payload);
  }
};

export const emitSessionUpdated = (sessionDoc) => {
  if (!ioInstance || !sessionDoc) return;
  const payload = {
    sessionToken: sessionDoc.sessionToken,
    tableNumber: sessionDoc.tableNumber,
    status: sessionDoc.status,
    totalOrderAmountPaise: sessionDoc.totalOrderAmountPaise,
    amountPaidPaise: sessionDoc.amountPaidPaise,
    outstandingBalancePaise: sessionDoc.outstandingBalancePaise,
  };
  ioInstance.to('admin').emit('table:session-updated', payload);
  ioInstance.to(`session:${sessionDoc.sessionToken}`).emit('table:session-updated', payload);
};

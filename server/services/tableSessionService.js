import crypto from 'crypto';
import { TableSession } from '../models/TableSession.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Restaurant } from '../models/Restaurant.js';
import { env } from '../config/env.js';
import { emitSessionUpdated } from './socketService.js';

export const ACTIVE_SESSION_STATUSES = ['ACTIVE', 'PAYMENT_PENDING', 'active'];

export const getSessionTimeoutMs = async () => {
  const restaurant = await Restaurant.findOne({ isActive: true })
    .select('sessionTimeoutMinutes')
    .lean();
  const minutes = restaurant?.sessionTimeoutMinutes || env.sessionTimeoutMinutes || 120;
  return minutes * 60 * 1000;
};

/**
 * Finds or creates an active TableSession for a table when scanning its permanent QR.
 * Never reuses a SETTLED, EXPIRED, EXPIRED_PENDING_PAYMENT, or CLOSED session.
 */
export const getOrCreateActiveSessionForTable = async (table) => {
  const timeoutMs = await getSessionTimeoutMs();

  let session = await TableSession.findOne({
    table: table._id,
    status: { $in: ACTIVE_SESSION_STATUSES },
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  if (!session) {
    // Check if there is an unresolved EXPIRED_PENDING_PAYMENT session on this table
    const unresolvedList = await TableSession.find({
      table: table._id,
      status: 'EXPIRED_PENDING_PAYMENT',
    }).select('_id');

    for (const candidate of unresolvedList) {
      const recalculated = await recalculateTableSession(candidate._id, { emit: false });
      if (recalculated?.status === 'EXPIRED_PENDING_PAYMENT' && recalculated.outstandingBalancePaise > 0) {
        return { session: null, blockedUnresolved: true };
      }
    }

    session = await TableSession.create({
      sessionToken: crypto.randomBytes(24).toString('hex'),
      table: table._id,
      tableNumber: table.tableNumber,
      status: 'ACTIVE',
      startedAt: new Date(),
      lastActivityAt: new Date(),
      expiresAt: new Date(Date.now() + timeoutMs),
    });
  } else {
    session.lastActivityAt = new Date();
    session.expiresAt = new Date(Date.now() + timeoutMs);
    await session.save();
  }

  return { session, blockedUnresolved: false };
};

/**
 * Recalculates combined totals, paid amounts, outstanding balance, and lifecycle state
 * for a TableSession using MongoDB Orders and verified PAID Payment records.
 */
export const recalculateTableSession = async (sessionIdOrToken, { emit = true } = {}) => {
  const query =
    typeof sessionIdOrToken === 'string' && sessionIdOrToken.length === 48
      ? { sessionToken: sessionIdOrToken }
      : { _id: sessionIdOrToken };

  const session = await TableSession.findOne(query);
  if (!session) return null;

  const orders = await Order.find({
    tableSessionId: session.sessionToken,
    orderStatus: { $ne: 'cancelled' },
  })
    .sort({ createdAt: 1 })
    .lean();

  const totalOrderAmountPaise = orders.reduce((sum, o) => sum + o.totalPaise, 0);

  // Sum verified PAID payments for this session
  const paidPayments = await Payment.find({
    tableSession: session._id,
    paymentStatus: 'PAID',
  }).lean();

  const paidFromPaymentsPaise = paidPayments.reduce((sum, p) => sum + p.amountPaise, 0);
  const paidFromOrdersPaise = orders
    .filter((o) => o.paymentStatus === 'paid')
    .reduce((sum, o) => sum + o.totalPaise, 0);

  const amountPaidPaise = Math.max(paidFromPaymentsPaise, paidFromOrdersPaise);
  const outstandingBalancePaise = Math.max(0, totalOrderAmountPaise - amountPaidPaise);

  session.totalOrderAmountPaise = totalOrderAmountPaise;
  session.amountPaidPaise = amountPaidPaise;
  session.outstandingBalancePaise = outstandingBalancePaise;
  session.lastActivityAt = new Date();

  const allOrdersServed =
    orders.length > 0 && orders.every((o) => o.orderStatus === 'served');

  if (session.status === 'EXPIRED_PENDING_PAYMENT' && outstandingBalancePaise === 0) {
    session.status = 'CLOSED';
    session.closedAt = session.closedAt || new Date();
    session.expiredReason = session.expiredReason || 'settled_and_served';
  } else if (totalOrderAmountPaise > 0 && outstandingBalancePaise === 0) {
    if (allOrdersServed) {
      session.status = 'CLOSED';
      session.closedAt = session.closedAt || new Date();
      session.expiredReason = 'settled_and_served';
    } else if (!['EXPIRED', 'CLOSED'].includes(session.status)) {
      session.status = 'SETTLED';
    }
  } else if (outstandingBalancePaise > 0 && session.status === 'SETTLED') {
    session.status = 'ACTIVE';
  }

  await session.save();
  if (emit) {
    emitSessionUpdated(session);
  }
  return session;
};

/**
 * Safely expires inactive sessions without ever erasing unpaid balances.
 */
let isExpiryRunning = false;
let expiryTimer = null;

export const expireInactiveSessions = async () => {
  if (isExpiryRunning) return 0;
  isExpiryRunning = true;

  try {
    const now = new Date();
    const candidates = await TableSession.find({
      status: { $in: ACTIVE_SESSION_STATUSES },
      expiresAt: { $lte: now },
    });

    let processed = 0;
    for (const session of candidates) {
      const updated = await recalculateTableSession(session._id);
      if (!updated || !ACTIVE_SESSION_STATUSES.includes(updated.status)) continue;

      if (updated.outstandingBalancePaise > 0) {
        updated.status = 'EXPIRED_PENDING_PAYMENT';
        updated.expiredAt = now;
        updated.expiredReason = 'timeout_with_unpaid_balance';
      } else {
        updated.status = 'EXPIRED';
        updated.expiredAt = now;
        updated.expiredReason = 'timeout';
      }
      await updated.save();
      emitSessionUpdated(updated);
      processed += 1;
    }
    return processed;
  } finally {
    isExpiryRunning = false;
  }
};

export const startSessionExpiryJob = (intervalMs = 5 * 60 * 1000) => {
  if (expiryTimer) return;
  expiryTimer = setInterval(() => {
    expireInactiveSessions().catch((err) => {
      console.error('[SESSION_EXPIRY_JOB]', err.message);
    });
  }, intervalMs);
  expiryTimer.unref?.();
};

export const stopSessionExpiryJob = () => {
  if (expiryTimer) {
    clearInterval(expiryTimer);
    expiryTimer = null;
  }
};

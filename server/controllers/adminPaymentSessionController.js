import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { TableSession } from '../models/TableSession.js';
import { Order } from '../models/Order.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { getPaymentConfigStatus } from '../config/env.js';
import { getDatabaseStatus } from '../config/db.js';
import { getObservabilityMetrics } from '../middleware/observability.js';
import { getIO } from '../services/socketService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';
import { emitSessionUpdated } from '../services/socketService.js';
import { recalculateTableSession } from '../services/tableSessionService.js';
import { initiatePaymentRefund, reconcilePaymentStatus } from '../services/paymentService.js';

export const listAdminPayments = asyncHandler(async (req, res) => {
  const { status = 'all', mode = 'all', page = '1', limit = '25' } = req.query;
  const filter = {};

  if (status && status !== 'all') {
    filter.paymentStatus = String(status).toUpperCase();
  }
  if (mode && mode !== 'all') {
    filter.mode = String(mode).toLowerCase();
  }

  const parsedPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
  const skip = (parsedPage - 1) * parsedLimit;

  const [payments, total, summaryAgg] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsedLimit).lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      {
        $group: {
          _id: null,
          collectedPaise: {
            $sum: {
              $cond: [
                { $in: ['$paymentStatus', ['PAID', 'CAPTURED', 'PARTIALLY_REFUNDED']] },
                '$amountPaise',
                0,
              ],
            },
          },
          refundedPaise: { $sum: { $ifNull: ['$refundedAmountPaise', 0] } },
          paidCount: {
            $sum: {
              $cond: [
                { $in: ['$paymentStatus', ['PAID', 'CAPTURED', 'PARTIALLY_REFUNDED']] },
                1,
                0,
              ],
            },
          },
          pendingCount: {
            $sum: { $cond: [{ $eq: ['$paymentStatus', 'PENDING'] }, 1, 0] },
          },
          failedCount: {
            $sum: { $cond: [{ $in: ['$paymentStatus', ['FAILED', 'CANCELLED', 'EXPIRED']] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const gatewayConfig = getPaymentConfigStatus();
  const summary = summaryAgg[0] || {
    collectedPaise: 0,
    refundedPaise: 0,
    paidCount: 0,
    pendingCount: 0,
    failedCount: 0,
  };

  res.status(200).json({
    success: true,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages: Math.ceil(total / parsedLimit),
    },
    summary,
    gatewayConfig: {
      mode: gatewayConfig.mode,
      isMock: gatewayConfig.isMock,
      hasApiKeys: gatewayConfig.hasApiKeys,
      hasWebhookSecret: gatewayConfig.hasWebhookSecret,
      qrEnabled: gatewayConfig.qrEnabled,
      autoCapture: gatewayConfig.autoCapture,
      currency: gatewayConfig.currency,
      credentialsValid: gatewayConfig.credentialsValid,
      configError: gatewayConfig.configError,
    },
    data: payments.map((p) => ({
      id: String(p._id),
      paymentId: p.paymentId,
      tableNumber: p.tableNumber,
      provider: p.provider,
      mode: p.mode || 'razorpay',
      isMock: Boolean(p.isMock),
      razorpayOrderId: p.razorpayOrderId || null,
      razorpayPaymentId: p.razorpayPaymentId || null,
      razorpayQrId: p.razorpayQrId || null,
      amountPaise: p.amountPaise,
      refundedAmountPaise: p.refundedAmountPaise || 0,
      refunds: p.refunds || [],
      paymentStatus: p.paymentStatus,
      paymentMethod: p.paymentMethod,
      failureReason: p.failureReason || null,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
    })),
  });
});

export const refundAdminPayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amountPaise, reason } = req.body;
  const result = await initiatePaymentRefund({
    paymentIdOrMongoId: id,
    amountPaise,
    reason,
    ownerEmail: req.owner.email,
    req,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const reconcileAdminPayment = asyncHandler(async (req, res) => {
  const result = await reconcilePaymentStatus(req.params.id);
  res.status(200).json({
    success: true,
    data: result,
  });
});

export const listAdminWebhookEvents = asyncHandler(async (_req, res) => {
  const events = await WebhookEvent.find().sort({ createdAt: -1 }).limit(30).lean();
  res.status(200).json({
    success: true,
    data: events.map((e) => ({
      id: String(e._id),
      eventId: e.eventId,
      event: e.event,
      razorpayOrderId: e.razorpayOrderId,
      razorpayPaymentId: e.razorpayPaymentId,
      signatureVerified: e.signatureVerified,
      processingStatus: e.processingStatus,
      errorMessage: e.errorMessage,
      retryCount: e.retryCount,
      processedAt: e.processedAt,
      createdAt: e.createdAt,
    })),
  });
});

export const listAdminTableSessions = asyncHandler(async (_req, res) => {
  const sessions = await TableSession.find().sort({ createdAt: -1 }).limit(30).lean();

  const sessionTokens = sessions.map((s) => s.sessionToken);
  const orders = await Order.find({ tableSessionId: { $in: sessionTokens } })
    .select('orderNumber tableSessionId totalPaise orderStatus paymentStatus')
    .lean();

  const ordersByToken = new Map();
  for (const o of orders) {
    const arr = ordersByToken.get(o.tableSessionId) || [];
    arr.push(o);
    ordersByToken.set(o.tableSessionId, arr);
  }

  res.status(200).json({
    success: true,
    data: sessions.map((s) => ({
      id: String(s._id),
      sessionToken: s.sessionToken,
      tableNumber: s.tableNumber,
      status: s.status,
      totalOrderAmountPaise: s.totalOrderAmountPaise || 0,
      amountPaidPaise: s.amountPaidPaise || 0,
      outstandingBalancePaise: s.outstandingBalancePaise || 0,
      startedAt: s.startedAt || s.createdAt,
      lastActivityAt: s.lastActivityAt || s.updatedAt,
      expiresAt: s.expiresAt,
      orders: ordersByToken.get(s.sessionToken) || [],
    })),
  });
});

export const closeAdminTableSession = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid session ID.');
  }
  const session = await recalculateTableSession(id);
  if (!session) {
    throw new ApiError(404, 'Table session not found.');
  }

  if (session.outstandingBalancePaise > 0) {
    throw new ApiError(
      400,
      'Cannot close a session with an unpaid balance. Settle payment first.'
    );
  }

  session.status = 'CLOSED';
  session.closedAt = new Date();
  session.expiredReason = 'manual';
  await session.save();
  emitSessionUpdated(session);

  await logAuditEvent({
    action: 'table_session.closed',
    actorEmail: req.owner.email,
    resourceType: 'TableSession',
    resourceId: session._id,
    status: 'success',
    details: `Closed session for table ${session.tableNumber}`,
    req,
  });

  res.status(200).json({
    success: true,
    data: { id: String(session._id), status: session.status },
  });
});

export const getAdminSystemHealth = asyncHandler(async (_req, res) => {
  const [pendingPayments, failedPayments, failedWebhooks] = await Promise.all([
    Payment.countDocuments({ paymentStatus: 'PENDING' }),
    Payment.countDocuments({ paymentStatus: 'FAILED' }),
    WebhookEvent.countDocuments({ processingStatus: 'failed' }),
  ]);

  const io = getIO();
  const socketConnections = io ? io.engine.clientsCount : 0;

  res.status(200).json({
    success: true,
    data: {
      database: getDatabaseStatus(),
      socketConnections,
      paymentGateway: getPaymentConfigStatus().mode,
      alerts: {
        pendingPayments,
        failedPayments,
        failedWebhooks,
      },
      metrics: getObservabilityMetrics(),
    },
  });
});

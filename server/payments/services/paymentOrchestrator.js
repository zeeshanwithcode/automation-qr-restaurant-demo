import crypto from 'crypto';
import { env, getPaymentConfigStatus } from '../../config/env.js';
import { Payment } from '../../models/Payment.js';
import { Order } from '../../models/Order.js';
import { TableSession } from '../../models/TableSession.js';
import { WebhookEvent } from '../../models/WebhookEvent.js';
import { ApiError } from '../../utils/ApiError.js';
import { recalculateTableSession } from '../../services/tableSessionService.js';
import { emitPaymentUpdated } from '../../services/socketService.js';
import { razorpayProvider } from '../providers/razorpayProvider.js';
import { mockPaymentProvider } from '../providers/mockPaymentProvider.js';
import { verifyRazorpayWebhookSignature } from '../utils/webhookSignature.js';
import { assertPaymentTransition, isCollectedPaymentState } from '../utils/paymentStateMachine.js';

const generatePaymentId = () => {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  return `PAY-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const getActiveProvider = () => {
  const cfg = getPaymentConfigStatus();
  if (!cfg.credentialsValid) {
    throw new ApiError(503, cfg.configError || 'Invalid Razorpay configuration.');
  }
  if (cfg.demoMode || cfg.mode === 'mock') {
    return { provider: mockPaymentProvider, cfg };
  }
  return { provider: razorpayProvider, cfg };
};

export const getSessionBillSummary = async (sessionToken) => {
  const session = await TableSession.findOne({ sessionToken });
  if (!session) {
    throw new ApiError(404, 'Table session not found.');
  }

  const updatedSession = await recalculateTableSession(session._id, { emit: false });
  const orders = await Order.find({
    tableSessionId: sessionToken,
    orderStatus: { $ne: 'cancelled' },
  })
    .sort({ createdAt: 1 })
    .lean();

  const payments = await Payment.find({ tableSession: session._id })
    .sort({ createdAt: -1 })
    .lean();

  return {
    session: {
      sessionToken: updatedSession.sessionToken,
      tableNumber: updatedSession.tableNumber,
      status: updatedSession.status,
      totalOrderAmountPaise: updatedSession.totalOrderAmountPaise,
      amountPaidPaise: updatedSession.amountPaidPaise,
      outstandingBalancePaise: updatedSession.outstandingBalancePaise,
      startedAt: updatedSession.startedAt,
      expiresAt: updatedSession.expiresAt,
    },
    orders: orders.map((o) => ({
      id: String(o._id),
      orderNumber: o.orderNumber,
      items: o.items,
      totalPaise: o.totalPaise,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
    payments: payments.map((p) => ({
      paymentId: p.paymentId,
      razorpayOrderId: p.razorpayOrderId || null,
      razorpayPaymentId: p.razorpayPaymentId || null,
      amountPaise: p.amountPaise,
      refundedAmountPaise: p.refundedAmountPaise || 0,
      paymentStatus: p.paymentStatus,
      provider: p.provider,
      mode: p.mode,
      isMock: Boolean(p.isMock),
      paymentMethod: p.paymentMethod,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
    })),
  };
};

export const createPaymentOrderForSession = async ({
  sessionToken,
  requestedAmountPaise,
  clientRequestId,
}) => {
  const session = await TableSession.findOne({ sessionToken });
  if (!session) {
    throw new ApiError(404, 'Table session not found.');
  }

  if (['CLOSED', 'EXPIRED', 'SETTLED'].includes(session.status)) {
    throw new ApiError(400, `Session is already ${session.status.toLowerCase()}.`);
  }

  if (clientRequestId) {
    const existingByReq = await Payment.findOne({ clientRequestId, tableSession: session._id }).lean();
    if (existingByReq) {
      return {
        paymentId: existingByReq.paymentId,
        razorpayOrderId: existingByReq.razorpayOrderId,
        amountPaise: existingByReq.amountPaise,
        currency: existingByReq.currency,
        keyId: existingByReq.isMock ? '' : process.env.RAZORPAY_KEY_ID || '',
        mode: existingByReq.mode,
        isMock: existingByReq.isMock,
        tableNumber: existingByReq.tableNumber,
      };
    }
  }

  const updatedSession = await recalculateTableSession(session._id, { emit: false });
  const outstanding = updatedSession.outstandingBalancePaise;

  if (outstanding <= 0) {
    throw new ApiError(400, 'No outstanding balance remaining on this table session.');
  }

  const chargeAmountPaise =
    requestedAmountPaise !== undefined && requestedAmountPaise !== null
      ? Number(requestedAmountPaise)
      : outstanding;

  if (
    !Number.isInteger(chargeAmountPaise) ||
    chargeAmountPaise <= 0 ||
    chargeAmountPaise > outstanding
  ) {
    throw new ApiError(
      400,
      `Payment amount must be an integer between 1 and ${outstanding} paise.`
    );
  }

  const unpaidOrders = await Order.find({
    tableSessionId: sessionToken,
    orderStatus: { $ne: 'cancelled' },
    paymentStatus: { $ne: 'paid' },
  })
    .sort({ createdAt: 1 })
    .lean();

  const { provider, cfg } = getActiveProvider();
  const paymentId = generatePaymentId();

  const providerOrder = await provider.createOrder({
    amountPaise: chargeAmountPaise,
    currency: cfg.currency,
    receipt: paymentId,
    notes: {
      paymentId,
      tableNumber: updatedSession.tableNumber,
      sessionToken,
    },
  });

  const payment = await Payment.create({
    paymentId,
    tableSession: updatedSession._id,
    tableSessionToken: sessionToken,
    table: updatedSession.table,
    tableNumber: updatedSession.tableNumber,
    provider: provider.name,
    mode: cfg.mode,
    isMock: cfg.isMock,
    razorpayOrderId: providerOrder.providerOrderId,
    amountPaise: chargeAmountPaise,
    currency: cfg.currency,
    paymentStatus: 'PENDING',
    coveredOrderIds: unpaidOrders.map((o) => o._id),
    expiresAt: new Date(Date.now() + (env.paymentTimeoutMinutes || 15) * 60 * 1000),
    ...(clientRequestId ? { clientRequestId } : {}),
  });

  if (updatedSession.status === 'ACTIVE' || updatedSession.status === 'active') {
    updatedSession.status = 'PAYMENT_PENDING';
    await updatedSession.save();
  }

  return {
    paymentId: payment.paymentId,
    razorpayOrderId: providerOrder.providerOrderId,
    amountPaise: chargeAmountPaise,
    currency: cfg.currency,
    keyId: cfg.isMock ? '' : process.env.RAZORPAY_KEY_ID || '',
    mode: cfg.mode,
    isMock: cfg.isMock,
    tableNumber: updatedSession.tableNumber,
  };
};

export const settleVerifiedPayment = async ({
  paymentIdOrRazorpayOrderId,
  razorpayPaymentId,
  paymentMethod = 'razorpay',
  webhookEventId = null,
}) => {
  const filter = paymentIdOrRazorpayOrderId.startsWith('PAY-')
    ? { paymentId: paymentIdOrRazorpayOrderId }
    : { razorpayOrderId: paymentIdOrRazorpayOrderId };

  const existing = await Payment.findOne(filter);
  if (!existing) {
    throw new ApiError(404, 'Payment record not found.');
  }

  if (isCollectedPaymentState(existing.paymentStatus)) {
    if (webhookEventId && !existing.webhookEventIds.includes(webhookEventId)) {
      await Payment.updateOne(
        { _id: existing._id },
        { $addToSet: { webhookEventIds: webhookEventId } }
      );
    }
    const session = await TableSession.findById(existing.tableSession);
    return { payment: existing, session, alreadySettled: true };
  }

  assertPaymentTransition(existing.paymentStatus, 'PAID');

  const settledPayment = await Payment.findOneAndUpdate(
    {
      _id: existing._id,
      paymentStatus: { $in: ['CREATED', 'PENDING', 'AUTHORIZED'] },
    },
    {
      $set: {
        paymentStatus: 'PAID',
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        paymentMethod,
        verifiedAt: new Date(),
        ...(existing.razorpayQrId ? { qrStatus: 'CREDITED' } : {}),
      },
      ...(webhookEventId ? { $addToSet: { webhookEventIds: webhookEventId } } : {}),
    },
    { new: true }
  );

  if (!settledPayment) {
    const latest = await Payment.findById(existing._id);
    const session = await TableSession.findById(existing.tableSession);
    return { payment: latest, session, alreadySettled: true };
  }

  const session = await TableSession.findById(settledPayment.tableSession);
  const allPaidPayments = await Payment.find({
    tableSession: settledPayment.tableSession,
    paymentStatus: { $in: ['PAID', 'CAPTURED', 'PARTIALLY_REFUNDED'] },
  }).lean();
  let totalPaidPool = allPaidPayments.reduce((s, p) => s + p.amountPaise, 0);

  const sessionOrders = await Order.find({
    tableSessionId: session.sessionToken,
    orderStatus: { $ne: 'cancelled' },
  }).sort({ createdAt: 1 });

  for (const ord of sessionOrders) {
    if (ord.paymentStatus === 'paid') {
      totalPaidPool = Math.max(0, totalPaidPool - ord.totalPaise);
    } else if (totalPaidPool >= ord.totalPaise) {
      ord.paymentStatus = 'paid';
      ord.paidAt = new Date();
      ord.paymentReference = settledPayment.razorpayPaymentId || settledPayment.paymentId;
      await ord.save();
      totalPaidPool -= ord.totalPaise;
    }
  }

  const updatedSession = await recalculateTableSession(settledPayment.tableSession);
  emitPaymentUpdated(updatedSession, settledPayment);

  return { payment: settledPayment, session: updatedSession, alreadySettled: false };
};

export const verifyRazorpayCheckoutPayment = async ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) => {
  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) {
    throw new ApiError(404, 'Payment order record not found.');
  }

  if (isCollectedPaymentState(payment.paymentStatus)) {
    const session = await TableSession.findById(payment.tableSession);
    return { payment, session, alreadySettled: true };
  }

  if (payment.isMock || payment.mode === 'mock') {
    throw new ApiError(400, 'Mock payments must use the demo simulation endpoint.');
  }

  const cfg = getPaymentConfigStatus();
  if (!cfg.credentialsValid) {
    throw new ApiError(503, cfg.configError || 'Razorpay secret is not configured.');
  }

  const isValid = razorpayProvider.verifyCheckoutSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  if (!isValid) {
    await Payment.updateOne(
      { _id: payment._id, paymentStatus: { $in: ['CREATED', 'PENDING'] } },
      { $set: { paymentStatus: 'FAILED', failureReason: 'Invalid Razorpay signature' } }
    );
    throw new ApiError(400, 'Payment signature verification failed.');
  }

  return settleVerifiedPayment({
    paymentIdOrRazorpayOrderId: razorpayOrderId,
    razorpayPaymentId,
    paymentMethod: 'razorpay_checkout',
  });
};

export const cancelPaymentAttempt = async ({ sessionToken, paymentId }) => {
  const payment = await Payment.findOne({ paymentId, tableSessionToken: sessionToken });
  if (!payment) {
    throw new ApiError(404, 'Payment attempt not found.');
  }
  if (isCollectedPaymentState(payment.paymentStatus)) {
    throw new ApiError(400, 'Paid payments cannot be cancelled.');
  }
  assertPaymentTransition(payment.paymentStatus, 'CANCELLED');

  payment.paymentStatus = 'CANCELLED';
  payment.failureReason = 'Cancelled by customer';
  await payment.save();

  const session = await recalculateTableSession(payment.tableSession);
  if (session && session.status === 'PAYMENT_PENDING' && session.outstandingBalancePaise > 0) {
    session.status = 'ACTIVE';
    await session.save();
  }

  return { payment, session };
};

export const simulateMockPaymentOutcome = async ({ sessionToken, paymentId, outcome }) => {
  const cfg = getPaymentConfigStatus();
  if (!cfg.mockAllowed) {
    throw new ApiError(403, 'Mock payment simulation is only available in RAZORPAY_MODE=mock (non-production or DEMO_MODE=true).');
  }

  const payment = await Payment.findOne({ paymentId, tableSessionToken: sessionToken });
  if (!payment) {
    throw new ApiError(404, 'Payment attempt not found.');
  }
  if (!payment.isMock) {
    throw new ApiError(403, 'Cannot simulate outcomes for non-mock payments.');
  }

  if (outcome === 'success') {
    const mockPaymentId = `MOCK_PAY_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    return settleVerifiedPayment({
      paymentIdOrRazorpayOrderId: payment.paymentId,
      razorpayPaymentId: mockPaymentId,
      paymentMethod: 'demo_mock',
    });
  }

  if (outcome === 'cancelled') {
    return cancelPaymentAttempt({ sessionToken, paymentId });
  }

  if (outcome === 'failed') {
    assertPaymentTransition(payment.paymentStatus, 'FAILED');
    payment.paymentStatus = 'FAILED';
    payment.failureReason = 'DEMO PAYMENT — Simulated failure';
    await payment.save();
    const session = await recalculateTableSession(payment.tableSession);
    emitPaymentUpdated(session, payment);
    return { payment, session };
  }

  throw new ApiError(400, 'Invalid simulation outcome. Use success, failed, or cancelled.');
};

export const createDynamicQrForSession = async ({ sessionToken, requestedAmountPaise }) => {
  const session = await TableSession.findOne({ sessionToken });
  if (!session) {
    throw new ApiError(404, 'Table session not found.');
  }
  const updatedSession = await recalculateTableSession(session._id, { emit: false });
  const outstanding = updatedSession.outstandingBalancePaise;
  if (outstanding <= 0) {
    throw new ApiError(400, 'No outstanding balance remaining on this table session.');
  }

  const chargeAmountPaise =
    requestedAmountPaise !== undefined && requestedAmountPaise !== null
      ? Number(requestedAmountPaise)
      : outstanding;
  if (
    !Number.isInteger(chargeAmountPaise) ||
    chargeAmountPaise <= 0 ||
    chargeAmountPaise > outstanding
  ) {
    throw new ApiError(400, 'Invalid payment amount.');
  }

  // Prevent duplicate active QR creation for same session & amount
  const existingQr = await Payment.findOne({
    tableSession: updatedSession._id,
    amountPaise: chargeAmountPaise,
    qrStatus: 'ACTIVE',
    paymentStatus: 'PENDING',
    qrExpiresAt: { $gt: new Date() },
  }).lean();

  if (existingQr) {
    return {
      supported: true,
      isMock: Boolean(existingQr.isMock),
      paymentId: existingQr.paymentId,
      razorpayQrId: existingQr.razorpayQrId,
      qrImageUrl: existingQr.razorpayQrImageUrl,
      amountPaise: existingQr.amountPaise,
      label: existingQr.isMock ? 'DEMO PAYMENT — NO REAL MONEY' : undefined,
    };
  }

  const unpaidOrders = await Order.find({
    tableSessionId: sessionToken,
    orderStatus: { $ne: 'cancelled' },
    paymentStatus: { $ne: 'paid' },
  })
    .sort({ createdAt: 1 })
    .lean();

  const { provider, cfg } = getActiveProvider();
  const paymentId = generatePaymentId();
  const qrExpiresAt = new Date(Date.now() + 30 * 60 * 1000);

  const qrResult = await provider.createUpiQr({
    amountPaise: chargeAmountPaise,
    tableNumber: updatedSession.tableNumber,
    paymentId,
    sessionToken,
    closeByUnix: Math.floor(qrExpiresAt.getTime() / 1000),
  });

  if (!qrResult.supported) {
    return qrResult;
  }

  await Payment.create({
    paymentId,
    tableSession: updatedSession._id,
    tableSessionToken: sessionToken,
    table: updatedSession.table,
    tableNumber: updatedSession.tableNumber,
    provider: provider.name,
    mode: cfg.mode,
    isMock: cfg.isMock,
    razorpayQrId: qrResult.providerQrId,
    razorpayQrImageUrl: qrResult.qrImageUrl,
    qrStatus: 'ACTIVE',
    qrExpiresAt,
    amountPaise: chargeAmountPaise,
    currency: cfg.currency,
    paymentStatus: 'PENDING',
    coveredOrderIds: unpaidOrders.map((o) => o._id),
    expiresAt: qrExpiresAt,
  });

  return {
    supported: true,
    isMock: Boolean(qrResult.isMock),
    paymentId,
    razorpayQrId: qrResult.providerQrId,
    qrImageUrl: qrResult.qrImageUrl,
    amountPaise: chargeAmountPaise,
    label: qrResult.label,
  };
};

export const processDurableWebhook = async ({ rawBody, signature, eventId }) => {
  const cfg = getPaymentConfigStatus();
  if (cfg.demoMode || cfg.mode === 'mock') {
    throw new ApiError(403, 'Razorpay webhook processing is disabled in DEMO_MODE / mock mode.');
  }
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || env.razorpayWebhookSecret || '';
  if (!webhookSecret) {
    throw new ApiError(503, 'Razorpay webhook secret is not configured.');
  }
  if (!signature) {
    throw new ApiError(400, 'Missing X-Razorpay-Signature header.');
  }

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const isValid = verifyRazorpayWebhookSignature({
    rawBody: bodyStr,
    signature,
    webhookSecret,
  });
  if (!isValid) {
    throw new ApiError(400, 'Invalid Razorpay webhook signature.');
  }

  let payload;
  try {
    payload = JSON.parse(bodyStr);
  } catch {
    throw new ApiError(400, 'Malformed webhook JSON payload.');
  }

  if (!payload || typeof payload.event !== 'string') {
    throw new ApiError(400, 'Malformed webhook payload: missing event.');
  }

  const event = payload.event;
  const rpPayment = payload?.payload?.payment?.entity;
  const rpOrderId = rpPayment?.order_id || payload?.payload?.order?.entity?.id || null;
  const rpPaymentId = rpPayment?.id || null;
  const rpQrId = payload?.payload?.qr_code?.entity?.id || null;

  const dedupeId =
    eventId || `${event}:${rpPaymentId || rpOrderId || rpQrId || payload.created_at || Date.now()}`;

  // Durable idempotency check (handles concurrent duplicate deliveries via 11000 catch)
  const existingEvent = await WebhookEvent.findOne({ eventId: dedupeId });
  if (existingEvent && existingEvent.processingStatus === 'processed') {
    return { processed: false, duplicate: true, event };
  }

  let webhookRecord = existingEvent;
  if (!webhookRecord) {
    try {
      webhookRecord = await WebhookEvent.create({
        eventId: dedupeId,
        event,
        razorpayOrderId: rpOrderId,
        razorpayPaymentId: rpPaymentId,
        razorpayQrId: rpQrId,
        signatureVerified: true,
        processingStatus: 'received',
      });
    } catch (err) {
      if (err.code === 11000) {
        return { processed: false, duplicate: true, event };
      }
      throw err;
    }
  } else {
    webhookRecord.retryCount += 1;
    await webhookRecord.save();
  }

  try {
    let outcome = { processed: false, event };

    if (event === 'payment.authorized' && rpOrderId) {
      const payment = await Payment.findOne({ razorpayOrderId: rpOrderId });
      if (payment && ['CREATED', 'PENDING'].includes(payment.paymentStatus)) {
        payment.paymentStatus = 'AUTHORIZED';
        payment.razorpayPaymentId = rpPaymentId || payment.razorpayPaymentId;
        await payment.save();
        outcome = { processed: true, event };
      }
    } else if ((event === 'payment.captured' || event === 'order.paid') && rpOrderId) {
      const payment = await Payment.findOne({ razorpayOrderId: rpOrderId });
      if (payment) {
        if (rpPayment?.amount && Number(rpPayment.amount) !== payment.amountPaise) {
          await Payment.updateOne(
            { _id: payment._id, paymentStatus: { $nin: ['PAID', 'CAPTURED'] } },
            { $set: { paymentStatus: 'FAILED', failureReason: 'Webhook amount mismatch' } }
          );
          throw new ApiError(400, 'Payment amount mismatch.');
        }
        await settleVerifiedPayment({
          paymentIdOrRazorpayOrderId: rpOrderId,
          razorpayPaymentId: rpPaymentId,
          paymentMethod: rpPayment?.method || 'razorpay',
          webhookEventId: dedupeId,
        });
        outcome = { processed: true, event };
      }
    } else if (event === 'payment.failed' && rpOrderId) {
      await Payment.updateOne(
        {
          razorpayOrderId: rpOrderId,
          paymentStatus: { $in: ['CREATED', 'PENDING', 'AUTHORIZED'] },
        },
        {
          $set: {
            paymentStatus: 'FAILED',
            failureReason: rpPayment?.error_description || 'Payment failed',
          },
          $addToSet: { webhookEventIds: dedupeId },
        }
      );
      outcome = { processed: true, event };
    } else if (event === 'qr_code.credited' && rpQrId) {
      const payment = await Payment.findOne({ razorpayQrId: rpQrId });
      if (payment) {
        if (rpPayment?.amount && Number(rpPayment.amount) !== payment.amountPaise) {
          throw new ApiError(400, 'QR payment amount mismatch.');
        }
        await settleVerifiedPayment({
          paymentIdOrRazorpayOrderId: payment.paymentId,
          razorpayPaymentId: rpPaymentId,
          paymentMethod: 'upi_qr',
          webhookEventId: dedupeId,
        });
        outcome = { processed: true, event };
      }
    } else if (event === 'qr_code.closed' && rpQrId) {
      await Payment.updateOne(
        { razorpayQrId: rpQrId, qrStatus: 'ACTIVE' },
        { $set: { qrStatus: 'CLOSED' } }
      );
      outcome = { processed: true, event };
    } else if (
      (event === 'refund.processed' || event === 'refund.created' || event === 'refund.failed') &&
      payload?.payload?.refund?.entity
    ) {
      const rfEntity = payload.payload.refund.entity;
      const payment = await Payment.findOne({ razorpayPaymentId: rfEntity.payment_id });
      if (payment) {
        const idx = payment.refunds.findIndex((r) => r.providerRefundId === rfEntity.id);
        if (idx >= 0) {
          payment.refunds[idx].status =
            event === 'refund.failed'
              ? 'FAILED'
              : event === 'refund.processed'
                ? 'PROCESSED'
                : 'PENDING';
          if (event === 'refund.processed') {
            payment.refunds[idx].processedAt = new Date();
          }
          await payment.save();
        }
        outcome = { processed: true, event };
      }
    }

    webhookRecord.processingStatus = outcome.processed ? 'processed' : 'ignored';
    webhookRecord.processedAt = new Date();
    await webhookRecord.save();

    return { ...outcome, duplicate: false };
  } catch (err) {
    webhookRecord.processingStatus = 'failed';
    webhookRecord.errorMessage = err.message;
    await webhookRecord.save().catch(() => {});
    throw err;
  }
};

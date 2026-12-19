import crypto from 'crypto';
import mongoose from 'mongoose';
import { Payment } from '../../models/Payment.js';
import { getPaymentConfigStatus } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { razorpayProvider } from '../providers/razorpayProvider.js';
import { mockPaymentProvider } from '../providers/mockPaymentProvider.js';
import { assertPaymentTransition, isCollectedPaymentState } from '../utils/paymentStateMachine.js';
import { logAuditEvent } from '../../services/auditService.js';

export const initiatePaymentRefund = async ({
  paymentIdOrMongoId,
  amountPaise,
  reason = '',
  ownerEmail = '',
  req = null,
}) => {
  const query = mongoose.Types.ObjectId.isValid(paymentIdOrMongoId)
    ? { _id: paymentIdOrMongoId }
    : { paymentId: paymentIdOrMongoId };

  const payment = await Payment.findOne(query);
  if (!payment) {
    throw new ApiError(404, 'Payment record not found.');
  }

  if (!isCollectedPaymentState(payment.paymentStatus)) {
    throw new ApiError(
      400,
      `Cannot refund a payment with status ${payment.paymentStatus}. Only collected payments can be refunded.`
    );
  }

  const refundablePaise = payment.amountPaise - (payment.refundedAmountPaise || 0);
  if (refundablePaise <= 0) {
    throw new ApiError(400, 'This payment has already been fully refunded.');
  }

  const refundAmount =
    amountPaise !== undefined && amountPaise !== null ? Number(amountPaise) : refundablePaise;

  if (!Number.isInteger(refundAmount) || refundAmount <= 0 || refundAmount > refundablePaise) {
    throw new ApiError(
      400,
      `Refund amount must be an integer between 1 and ${refundablePaise} paise.`
    );
  }

  const cfg = getPaymentConfigStatus();
  let providerResult;

  if (payment.isMock || payment.mode === 'mock') {
    providerResult = await mockPaymentProvider.createRefund({ amountPaise: refundAmount });
  } else {
    if (cfg.demoMode || cfg.mode === 'mock') {
      throw new ApiError(403, 'Real Razorpay refunds are disabled in DEMO_MODE / mock mode.');
    }
    if (!cfg.credentialsValid) {
      throw new ApiError(503, cfg.configError || 'Razorpay credentials not configured for refund.');
    }
    if (!payment.razorpayPaymentId) {
      throw new ApiError(400, 'Missing Razorpay payment ID for refund.');
    }
    providerResult = await razorpayProvider.createRefund({
      razorpayPaymentId: payment.razorpayPaymentId,
      amountPaise: refundAmount,
      notes: { reason: String(reason).slice(0, 120), initiatedBy: ownerEmail },
    });
  }

  const nextRefundedTotal = (payment.refundedAmountPaise || 0) + refundAmount;
  const nextStatus = nextRefundedTotal >= payment.amountPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  assertPaymentTransition(payment.paymentStatus, nextStatus);

  const refundId = `RFND-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  payment.refunds.push({
    refundId,
    providerRefundId: providerResult.providerRefundId,
    amountPaise: refundAmount,
    status: providerResult.status,
    reason: String(reason).trim().slice(0, 200),
    initiatedBy: ownerEmail,
    processedAt: providerResult.status === 'PROCESSED' ? new Date() : null,
  });
  payment.refundedAmountPaise = nextRefundedTotal;
  payment.paymentStatus = nextStatus;
  await payment.save();

  await logAuditEvent({
    action: 'payment.refund_initiated',
    actorEmail: ownerEmail,
    resourceType: 'Payment',
    resourceId: payment._id,
    status: 'success',
    details: `Refunded ${refundAmount} paise on ${payment.paymentId} (${nextStatus})`,
    req,
  });

  return {
    paymentId: payment.paymentId,
    refundId,
    providerRefundId: providerResult.providerRefundId,
    refundAmountPaise: refundAmount,
    refundedAmountPaise: payment.refundedAmountPaise,
    paymentStatus: payment.paymentStatus,
  };
};

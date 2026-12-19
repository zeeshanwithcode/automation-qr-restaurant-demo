import mongoose from 'mongoose';
import { Payment } from '../../models/Payment.js';
import { ApiError } from '../../utils/ApiError.js';
import { razorpayProvider } from '../providers/razorpayProvider.js';
import { settleVerifiedPayment } from './paymentOrchestrator.js';
import { getPaymentConfigStatus } from '../../config/env.js';

export const reconcilePaymentStatus = async (paymentIdOrMongoId) => {
  const query = mongoose.Types.ObjectId.isValid(paymentIdOrMongoId)
    ? { _id: paymentIdOrMongoId }
    : { paymentId: paymentIdOrMongoId };

  const payment = await Payment.findOne(query);
  if (!payment) {
    throw new ApiError(404, 'Payment record not found.');
  }

  if (['PAID', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED', 'FAILED'].includes(payment.paymentStatus)) {
    return { reconciled: false, paymentStatus: payment.paymentStatus, message: 'Payment is already in a terminal/settled state.' };
  }

  if (payment.expiresAt && payment.expiresAt <= new Date() && payment.paymentStatus === 'PENDING') {
    payment.paymentStatus = 'EXPIRED';
    payment.failureReason = 'Payment attempt expired before confirmation';
    if (payment.qrStatus === 'ACTIVE') payment.qrStatus = 'EXPIRED';
    await payment.save();
    return { reconciled: true, paymentStatus: 'EXPIRED', message: 'Expired stale pending payment.' };
  }

  if (payment.isMock || payment.mode === 'mock') {
    return { reconciled: false, paymentStatus: payment.paymentStatus, message: 'Mock payment pending simulation.' };
  }

  const cfg = getPaymentConfigStatus();
  if (cfg.demoMode) {
    return { reconciled: false, paymentStatus: payment.paymentStatus, message: 'Live Razorpay reconciliation is disabled in DEMO_MODE.' };
  }
  if (!cfg.credentialsValid || !payment.razorpayPaymentId) {
    return { reconciled: false, paymentStatus: payment.paymentStatus, message: 'No provider payment ID available to fetch.' };
  }

  const rpPayment = await razorpayProvider.fetchPayment(payment.razorpayPaymentId);
  if (rpPayment?.status === 'captured') {
    await settleVerifiedPayment({
      paymentIdOrRazorpayOrderId: payment.paymentId,
      razorpayPaymentId: rpPayment.id,
      paymentMethod: rpPayment.method || 'razorpay',
    });
    return { reconciled: true, paymentStatus: 'PAID', message: 'Reconciled captured payment from Razorpay.' };
  }

  if (rpPayment?.status === 'failed') {
    payment.paymentStatus = 'FAILED';
    payment.failureReason = rpPayment.error_description || 'Payment failed';
    await payment.save();
    return { reconciled: true, paymentStatus: 'FAILED', message: 'Marked failed from Razorpay status.' };
  }

  return { reconciled: false, paymentStatus: payment.paymentStatus, message: `Provider status: ${rpPayment?.status}` };
};

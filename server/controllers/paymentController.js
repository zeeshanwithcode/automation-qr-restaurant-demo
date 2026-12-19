import { getPaymentConfigStatus } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  cancelPaymentAttempt,
  createDynamicQrForSession,
  createRazorpayOrderForSession,
  getSessionBillSummary,
  processRazorpayWebhook,
  simulateMockPaymentOutcome,
  verifyRazorpayCheckoutPayment,
} from '../services/paymentService.js';

export const getPublicPaymentConfig = asyncHandler(async (_req, res) => {
  const cfg = getPaymentConfigStatus();
  res.status(200).json({
    success: true,
    data: {
      mode: cfg.mode,
      demoMode: cfg.demoMode,
      isMock: cfg.isMock,
      qrEnabled: cfg.isMock ? cfg.mockAllowed : cfg.qrEnabled,
      currency: cfg.currency,
      credentialsValid: cfg.credentialsValid,
      keyId: cfg.isMock ? '' : process.env.RAZORPAY_KEY_ID || '',
    },
  });
});

export const fetchSessionBill = asyncHandler(async (req, res) => {
  const data = await getSessionBillSummary(req.params.sessionToken);
  res.status(200).json({ success: true, data });
});

export const createPaymentOrder = asyncHandler(async (req, res) => {
  const { sessionToken, amountPaise, clientRequestId } = req.body;
  const data = await createRazorpayOrderForSession({
    sessionToken,
    requestedAmountPaise: amountPaise,
    clientRequestId,
  });
  res.status(201).json({ success: true, data });
});

export const verifyPaymentSignature = asyncHandler(async (req, res) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
  const result = await verifyRazorpayCheckoutPayment({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  res.status(200).json({
    success: true,
    data: {
      paymentId: result.payment.paymentId,
      paymentStatus: result.payment.paymentStatus,
      sessionStatus: result.session?.status,
      outstandingBalancePaise: result.session?.outstandingBalancePaise ?? 0,
    },
  });
});

export const cancelPayment = asyncHandler(async (req, res) => {
  const { sessionToken, paymentId } = req.body;
  const result = await cancelPaymentAttempt({ sessionToken, paymentId });
  res.status(200).json({
    success: true,
    data: {
      paymentId: result.payment.paymentId,
      paymentStatus: result.payment.paymentStatus,
    },
  });
});

export const simulateMockPayment = asyncHandler(async (req, res) => {
  const { sessionToken, paymentId, outcome } = req.body;
  const result = await simulateMockPaymentOutcome({ sessionToken, paymentId, outcome });
  res.status(200).json({
    success: true,
    data: {
      paymentId: result.payment.paymentId,
      paymentStatus: result.payment.paymentStatus,
      isMock: true,
      sessionStatus: result.session?.status,
      outstandingBalancePaise: result.session?.outstandingBalancePaise ?? 0,
    },
  });
});

export const createDynamicPaymentQr = asyncHandler(async (req, res) => {
  const { sessionToken, amountPaise } = req.body;
  const result = await createDynamicQrForSession({
    sessionToken,
    requestedAmountPaise: amountPaise,
  });
  res.status(result.supported ? 201 : 200).json({
    success: result.supported,
    data: result,
  });
});

export const handleRazorpayWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const eventId = req.headers['x-razorpay-event-id'];

  const result = await processRazorpayWebhook({
    rawBody: req.body,
    signature,
    eventId,
  });

  res.status(200).json({ success: true, ...result });
});

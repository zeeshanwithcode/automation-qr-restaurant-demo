import Razorpay from 'razorpay';
import { getPaymentConfigStatus } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { verifyRazorpayCheckoutSignature } from '../utils/razorpaySignature.js';

let customClientOverride = null;

export const setRazorpaySdkOverride = (client) => {
  customClientOverride = client;
};

const getClient = () => {
  if (customClientOverride) return customClientOverride;

  const cfg = getPaymentConfigStatus();
  if (cfg.demoMode) {
    throw new ApiError(403, 'Real Razorpay API calls are disabled in DEMO_MODE.');
  }
  if (!cfg.credentialsValid || cfg.mode === 'mock') {
    throw new ApiError(
      503,
      cfg.configError || 'Razorpay API credentials are not configured for this mode.'
    );
  }

  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
};

export const razorpayProvider = {
  name: 'razorpay',

  createOrder: async ({ amountPaise, currency = 'INR', receipt, notes = {} }) => {
    const client = getClient();
    const order = await client.orders.create({
      amount: amountPaise,
      currency,
      receipt,
      notes,
    });
    return {
      providerOrderId: order.id,
      amountPaise: order.amount,
      currency: order.currency,
    };
  },

  verifyCheckoutSignature: ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    return verifyRazorpayCheckoutSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret,
    });
  },

  fetchPayment: async (razorpayPaymentId) => {
    const client = getClient();
    return client.payments.fetch(razorpayPaymentId);
  },

  capturePayment: async ({ razorpayPaymentId, amountPaise, currency = 'INR' }) => {
    const client = getClient();
    return client.payments.capture(razorpayPaymentId, amountPaise, currency);
  },

  createRefund: async ({ razorpayPaymentId, amountPaise, notes = {} }) => {
    const client = getClient();
    const refund = await client.payments.refund(razorpayPaymentId, {
      amount: amountPaise,
      notes,
    });
    return {
      providerRefundId: refund.id,
      amountPaise: refund.amount,
      status: refund.status === 'processed' ? 'PROCESSED' : 'PENDING',
    };
  },

  createUpiQr: async ({ amountPaise, tableNumber, paymentId, sessionToken, closeByUnix }) => {
    const cfg = getPaymentConfigStatus();
    if (!cfg.qrEnabled && !customClientOverride) {
      return {
        supported: false,
        message:
          'Dynamic UPI QR is disabled (RAZORPAY_QR_ENABLED=false). Use Razorpay Checkout instead.',
      };
    }

    const client = getClient();
    try {
      const qr = await client.qrCode.create({
        type: 'upi_qr',
        name: `Demo Cafe ${tableNumber}`,
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountPaise,
        description: `Table ${tableNumber} Bill (${paymentId})`,
        close_by: closeByUnix,
        notes: {
          paymentId,
          sessionToken,
          tableNumber,
        },
      });
      return {
        supported: true,
        providerQrId: qr.id,
        qrImageUrl: qr.image_url,
      };
    } catch (err) {
      return {
        supported: false,
        message:
          err?.error?.description ||
          'Dynamic UPI QR is not enabled on this Razorpay merchant account. Use Razorpay Checkout instead.',
      };
    }
  },

  closeUpiQr: async (razorpayQrId) => {
    const client = getClient();
    if (!client.qrCode?.close) return null;
    return client.qrCode.close(razorpayQrId);
  },
};

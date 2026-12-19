import crypto from 'crypto';
import QRCode from 'qrcode';
import { getPaymentConfigStatus } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const ensureMockAllowed = () => {
  const cfg = getPaymentConfigStatus();
  if (!cfg.mockAllowed) {
    throw new ApiError(403, 'Mock payment provider is disabled in production.');
  }
};

export const mockPaymentProvider = {
  name: 'mock',

  createOrder: async ({ amountPaise, currency = 'INR', receipt }) => {
    ensureMockAllowed();
    const id = `MOCK_ORD_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    return {
      providerOrderId: id,
      amountPaise,
      currency,
      receipt,
      isMock: true,
    };
  },

  verifyCheckoutSignature: () => {
    ensureMockAllowed();
    return true;
  },

  createRefund: async ({ amountPaise }) => {
    ensureMockAllowed();
    return {
      providerRefundId: `MOCK_RFND_${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      amountPaise,
      status: 'PROCESSED',
    };
  },

  createUpiQr: async ({ amountPaise, tableNumber, paymentId }) => {
    ensureMockAllowed();
    const qrId = `MOCK_QR_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const demoPayload = `DEMO_MOCK_QR|${paymentId}|TABLE:${tableNumber}|PAISE:${amountPaise}|NO_REAL_MONEY`;
    const qrImageUrl = await QRCode.toDataURL(demoPayload, {
      width: 320,
      margin: 2,
      color: { dark: '#3E2723', light: '#FFFDF9' },
    });

    return {
      supported: true,
      isMock: true,
      providerQrId: qrId,
      qrImageUrl,
      label: 'DEMO PAYMENT — NO REAL MONEY',
    };
  },
};

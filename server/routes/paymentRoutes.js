import { Router } from 'express';
import { paymentApiLimiter } from '../middleware/rateLimiter.js';
import {
  cancelPayment,
  createDynamicPaymentQr,
  createPaymentOrder,
  fetchSessionBill,
  getPublicPaymentConfig,
  simulateMockPayment,
  verifyPaymentSignature,
} from '../controllers/paymentController.js';

const router = Router();

router.get('/config', getPublicPaymentConfig);
router.get('/session-bill/:sessionToken', fetchSessionBill);
router.post('/create-order', paymentApiLimiter, createPaymentOrder);
router.post('/verify', paymentApiLimiter, verifyPaymentSignature);
router.post('/cancel', paymentApiLimiter, cancelPayment);
router.post('/create-qr', paymentApiLimiter, createDynamicPaymentQr);
router.post('/mock/simulate', paymentApiLimiter, simulateMockPayment);

export default router;

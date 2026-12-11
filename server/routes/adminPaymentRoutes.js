import { Router } from 'express';
import {
  closeAdminTableSession,
  getAdminSystemHealth,
  listAdminPayments,
  listAdminTableSessions,
  listAdminWebhookEvents,
  reconcileAdminPayment,
  refundAdminPayment,
} from '../controllers/adminPaymentSessionController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';

const router = Router();

router.get('/system-health', requireOwnerAuth, getAdminSystemHealth);
router.get('/payments', requireOwnerAuth, listAdminPayments);
router.get('/payments/webhooks', requireOwnerAuth, listAdminWebhookEvents);
router.post('/payments/:id/refund', requireOwnerAuth, requireCsrf, refundAdminPayment);
router.post('/payments/:id/reconcile', requireOwnerAuth, requireCsrf, reconcileAdminPayment);
router.get('/table-sessions', requireOwnerAuth, listAdminTableSessions);
router.post('/table-sessions/:id/close', requireOwnerAuth, requireCsrf, closeAdminTableSession);

export default router;

import { Router } from 'express';
import {
  advanceKitchenOrderStatus,
  getKitchenAuthStatus,
  listKitchenOrders,
  pairKitchenDevice,
} from '../controllers/kitchenController.js';
import { requireKitchenAuth } from '../middleware/kitchenAuth.js';
import { adminLoginLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/pair', adminLoginLimiter, pairKitchenDevice);
router.get('/auth-status', requireKitchenAuth, getKitchenAuthStatus);
router.get('/orders', requireKitchenAuth, listKitchenOrders);
router.patch('/orders/:id/status', requireKitchenAuth, advanceKitchenOrderStatus);

export default router;

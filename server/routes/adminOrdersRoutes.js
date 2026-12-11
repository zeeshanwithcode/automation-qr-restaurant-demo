import { Router } from 'express';
import {
  getAdminOrderDetail,
  listAdminOrders,
  updateAdminOrderStatus,
} from '../controllers/adminOrdersController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { validateBody } from '../middleware/validateRequest.js';
import { updateOrderStatusSchema } from '../validators/adminValidator.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/', listAdminOrders);
router.get('/:id', getAdminOrderDetail);
router.patch('/:id/status', requireCsrf, validateBody(updateOrderStatusSchema), updateAdminOrderStatus);

export default router;

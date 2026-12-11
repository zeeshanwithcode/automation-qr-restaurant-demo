import { Router } from 'express';
import { getDashboardOverview, getRecentOrders } from '../controllers/adminDashboardController.js';
import { requireOwnerAuth } from '../middleware/adminAuth.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/overview', getDashboardOverview);
router.get('/recent-orders', getRecentOrders);

export default router;

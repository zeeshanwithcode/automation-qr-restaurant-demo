import { Router } from 'express';
import {
  fetchAnalyticsOverview,
  fetchCategoryAnalytics,
  fetchComparisonAnalytics,
  fetchDailyAnalytics,
  fetchTopSellingAnalytics,
  fetchWeeklyAnalytics,
} from '../controllers/adminAnalyticsController.js';
import { requireOwnerAuth } from '../middleware/adminAuth.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/overview', fetchAnalyticsOverview);
router.get('/daily', fetchDailyAnalytics);
router.get('/weekly', fetchWeeklyAnalytics);
router.get('/top-selling', fetchTopSellingAnalytics);
router.get('/categories', fetchCategoryAnalytics);
router.get('/comparison', fetchComparisonAnalytics);

export default router;

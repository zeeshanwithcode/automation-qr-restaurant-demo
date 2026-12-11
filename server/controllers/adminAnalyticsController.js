import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getAnalyticsOverview,
  getCategoryAnalytics,
  getDailyHourlyAnalytics,
  getTopSellingAnalytics,
  getWeeklyAnalytics,
  getWeeklyComparisonAnalytics,
} from '../services/analyticsService.js';

export const fetchAnalyticsOverview = asyncHandler(async (req, res) => {
  const { preset = 'today', startDate, endDate } = req.query;
  const data = await getAnalyticsOverview({ preset, startDate, endDate });
  res.status(200).json({ success: true, data });
});

export const fetchDailyAnalytics = asyncHandler(async (req, res) => {
  const { date } = req.query;
  const data = await getDailyHourlyAnalytics({ date });
  res.status(200).json({ success: true, data });
});

export const fetchWeeklyAnalytics = asyncHandler(async (req, res) => {
  const { preset = 'this_week', startDate, endDate } = req.query;
  const data = await getWeeklyAnalytics({ preset, startDate, endDate });
  res.status(200).json({ success: true, data });
});

export const fetchTopSellingAnalytics = asyncHandler(async (req, res) => {
  const { preset = 'last_7_days', startDate, endDate, limit = '10' } = req.query;
  const data = await getTopSellingAnalytics({ preset, startDate, endDate, limit });
  res.status(200).json({ success: true, data });
});

export const fetchCategoryAnalytics = asyncHandler(async (req, res) => {
  const { preset = 'last_7_days', startDate, endDate } = req.query;
  const data = await getCategoryAnalytics({ preset, startDate, endDate });
  res.status(200).json({ success: true, data });
});

export const fetchComparisonAnalytics = asyncHandler(async (_req, res) => {
  const data = await getWeeklyComparisonAnalytics();
  res.status(200).json({ success: true, data });
});

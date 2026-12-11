import { Order } from '../models/Order.js';
import { MenuItem } from '../models/MenuItem.js';
import { Table } from '../models/Table.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  getAnalyticsOverview,
  getTopSellingAnalytics,
} from '../services/analyticsService.js';

export const getDashboardOverview = asyncHandler(async (_req, res) => {
  const [todayStats, pendingOrdersCount, completedTodayCount, totalMenuItems, activeTablesCount, topSelling] =
    await Promise.all([
      getAnalyticsOverview({ preset: 'today' }),
      Order.countDocuments({
        orderStatus: { $in: ['new', 'accepted', 'preparing', 'ready'] },
      }),
      Order.countDocuments({
        orderStatus: 'served',
      }),
      MenuItem.countDocuments({ isActive: true }),
      Table.countDocuments({ isActive: true }),
      getTopSellingAnalytics({ preset: 'last_7_days', limit: 5 }),
    ]);

  res.status(200).json({
    success: true,
    data: {
      date: todayStats.range.startDate,
      timezone: todayStats.range.timezone,
      todaysVerifiedRevenuePaise: todayStats.verifiedRevenuePaise,
      todaysVerifiedRevenue: todayStats.verifiedRevenue,
      todaysGrossOrderValuePaise: todayStats.grossOrderValuePaise,
      todaysOrders: todayStats.totalOrders,
      todaysPaidOrders: todayStats.paidOrders,
      todaysPendingPayments: todayStats.pendingPayments,
      pendingOrders: pendingOrdersCount,
      completedOrders: completedTodayCount,
      totalMenuItems,
      activeTables: activeTablesCount,
      topSellingItems: topSelling.topItems,
    },
  });
});

export const getRecentOrders = asyncHandler(async (_req, res) => {
  const orders = await Order.find()
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  res.status(200).json({
    success: true,
    data: orders.map((o) => ({
      id: String(o._id),
      orderNumber: o.orderNumber,
      tableNumber: o.tableNumber,
      itemsCount: (o.items || []).reduce((sum, i) => sum + i.quantity, 0),
      itemsSummary: (o.items || []).map((i) => `${i.name} × ${i.quantity}`).join(', '),
      totalPaise: o.totalPaise,
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
    })),
  });
});

import { Order } from '../models/Order.js';
import { Restaurant } from '../models/Restaurant.js';
import { ApiError } from '../utils/ApiError.js';

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Returns YYYY-MM-DD in the given IANA timezone for a Date.
 */
const formatYmdInTz = (date, timezone = DEFAULT_TIMEZONE) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
};

/**
 * Computes the timezone UTC offset in milliseconds at a given date.
 */
const getTzOffsetMs = (date, timezone = DEFAULT_TIMEZONE) => {
  const utcStr = date.toLocaleString('en-US', { timeZone: 'UTC' });
  const tzStr = date.toLocaleString('en-US', { timeZone: timezone });
  return new Date(tzStr).getTime() - new Date(utcStr).getTime();
};

/**
 * Converts a YYYY-MM-DD local midnight in `timezone` into a UTC Date.
 */
const tzMidnightToUtc = (ymd, timezone = DEFAULT_TIMEZONE, endOfDay = false) => {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) {
    throw new ApiError(400, `Invalid date format: ${ymd}. Expected YYYY-MM-DD.`);
  }
  const approxUtc = new Date(
    Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0)
  );
  const offset = getTzOffsetMs(approxUtc, timezone);
  return new Date(approxUtc.getTime() - offset);
};

const addDaysToYmd = (ymd, days) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
};

const getMondayYmd = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDaysToYmd(ymd, diffToMonday);
};

export const getRestaurantTimezone = async () => {
  const restaurant = await Restaurant.findOne({ isActive: true }).select('timezone').lean();
  return restaurant?.timezone || DEFAULT_TIMEZONE;
};

export const resolveDateRange = ({
  preset = 'today',
  startDate,
  endDate,
  timezone = DEFAULT_TIMEZONE,
}) => {
  const todayYmd = formatYmdInTz(new Date(), timezone);
  let startYmd = todayYmd;
  let endYmd = todayYmd;

  if (preset === 'custom') {
    if (!startDate || !endDate) {
      throw new ApiError(400, 'startDate and endDate are required for custom date range.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new ApiError(400, 'Dates must be in YYYY-MM-DD format.');
    }
    if (startDate > endDate) {
      throw new ApiError(400, 'startDate cannot be after endDate.');
    }
    startYmd = startDate;
    endYmd = endDate;
  } else if (preset === 'yesterday') {
    startYmd = addDaysToYmd(todayYmd, -1);
    endYmd = startYmd;
  } else if (preset === 'this_week') {
    startYmd = getMondayYmd(todayYmd);
    endYmd = addDaysToYmd(startYmd, 6);
  } else if (preset === 'last_week') {
    const thisMonday = getMondayYmd(todayYmd);
    startYmd = addDaysToYmd(thisMonday, -7);
    endYmd = addDaysToYmd(thisMonday, -1);
  } else if (preset === 'last_7_days') {
    startYmd = addDaysToYmd(todayYmd, -6);
    endYmd = todayYmd;
  } else if (preset === 'last_30_days') {
    startYmd = addDaysToYmd(todayYmd, -29);
    endYmd = todayYmd;
  }

  return {
    preset,
    timezone,
    startYmd,
    endYmd,
    startUtc: tzMidnightToUtc(startYmd, timezone, false),
    endUtc: tzMidnightToUtc(endYmd, timezone, true),
  };
};

const safePctChange = (current, previous) => {
  if (!previous || previous === 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
};

export const getAnalyticsOverview = async ({ preset = 'today', startDate, endDate }) => {
  const timezone = await getRestaurantTimezone();
  const range = resolveDateRange({ preset, startDate, endDate, timezone });

  const [summary] = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: range.startUtc, $lte: range.endUtc },
      },
    },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        cancelledOrders: {
          $sum: { $cond: [{ $eq: ['$orderStatus', 'cancelled'] }, 1, 0] },
        },
        paidOrders: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$paymentStatus', 'paid'] }, { $ne: ['$orderStatus', 'cancelled'] }] },
              1,
              0,
            ],
          },
        },
        pendingPayments: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$paymentStatus', 'pending'] }, { $ne: ['$orderStatus', 'cancelled'] }] },
              1,
              0,
            ],
          },
        },
        verifiedRevenuePaise: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$paymentStatus', 'paid'] }, { $ne: ['$orderStatus', 'cancelled'] }] },
              '$totalPaise',
              0,
            ],
          },
        },
        pendingPaymentsPaise: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$paymentStatus', 'pending'] }, { $ne: ['$orderStatus', 'cancelled'] }] },
              '$totalPaise',
              0,
            ],
          },
        },
        grossOrderValuePaise: {
          $sum: {
            $cond: [{ $ne: ['$orderStatus', 'cancelled'] }, '$totalPaise', 0],
          },
        },
      },
    },
  ]);

  const stats = summary || {
    totalOrders: 0,
    cancelledOrders: 0,
    paidOrders: 0,
    pendingPayments: 0,
    verifiedRevenuePaise: 0,
    pendingPaymentsPaise: 0,
    grossOrderValuePaise: 0,
  };

  const averageOrderValuePaise =
    stats.paidOrders > 0 ? Math.round(stats.verifiedRevenuePaise / stats.paidOrders) : 0;

  return {
    range: {
      preset: range.preset,
      timezone: range.timezone,
      startDate: range.startYmd,
      endDate: range.endYmd,
    },
    totalOrders: stats.totalOrders,
    cancelledOrders: stats.cancelledOrders,
    paidOrders: stats.paidOrders,
    pendingPayments: stats.pendingPayments,
    verifiedRevenuePaise: stats.verifiedRevenuePaise,
    verifiedRevenue: Number((stats.verifiedRevenuePaise / 100).toFixed(2)),
    pendingPaymentsPaise: stats.pendingPaymentsPaise,
    grossOrderValuePaise: stats.grossOrderValuePaise,
    averageOrderValuePaise,
    averageOrderValue: Number((averageOrderValuePaise / 100).toFixed(2)),
  };
};

export const getDailyHourlyAnalytics = async ({ date }) => {
  const timezone = await getRestaurantTimezone();
  const targetYmd = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : formatYmdInTz(new Date(), timezone);
  const startUtc = tzMidnightToUtc(targetYmd, timezone, false);
  const endUtc = tzMidnightToUtc(targetYmd, timezone, true);

  const hourlyRows = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: startUtc, $lte: endUtc },
        orderStatus: { $ne: 'cancelled' },
      },
    },
    {
      $project: {
        hour: {
          $hour: {
            date: { $ifNull: ['$paidAt', '$createdAt'] },
            timezone,
          },
        },
        isPaid: { $eq: ['$paymentStatus', 'paid'] },
        totalPaise: 1,
      },
    },
    {
      $group: {
        _id: '$hour',
        orders: { $sum: 1 },
        paidOrders: { $sum: { $cond: ['$isPaid', 1, 0] } },
        verifiedRevenuePaise: { $sum: { $cond: ['$isPaid', '$totalPaise', 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const byHour = new Map(hourlyRows.map((r) => [r._id, r]));
  const hours = Array.from({ length: 24 }, (_, h) => {
    const row = byHour.get(h);
    const revPaise = row?.verifiedRevenuePaise || 0;
    return {
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      orders: row?.orders || 0,
      paidOrders: row?.paidOrders || 0,
      verifiedRevenuePaise: revPaise,
      verifiedRevenue: Number((revPaise / 100).toFixed(2)),
    };
  });

  return {
    date: targetYmd,
    timezone,
    hours,
  };
};

const aggregateWeekDays = async (mondayYmd, timezone) => {
  const sundayYmd = addDaysToYmd(mondayYmd, 6);
  const startUtc = tzMidnightToUtc(mondayYmd, timezone, false);
  const endUtc = tzMidnightToUtc(sundayYmd, timezone, true);

  const rows = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: startUtc, $lte: endUtc },
        orderStatus: { $ne: 'cancelled' },
      },
    },
    {
      $project: {
        ymd: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone } },
        isPaid: { $eq: ['$paymentStatus', 'paid'] },
        totalPaise: 1,
      },
    },
    {
      $group: {
        _id: '$ymd',
        totalOrders: { $sum: 1 },
        paidOrders: { $sum: { $cond: ['$isPaid', 1, 0] } },
        verifiedRevenuePaise: { $sum: { $cond: ['$isPaid', '$totalPaise', 0] } },
      },
    },
  ]);

  const byYmd = new Map(rows.map((r) => [r._id, r]));
  return WEEKDAY_NAMES.map((dayName, idx) => {
    const ymd = addDaysToYmd(mondayYmd, idx);
    const row = byYmd.get(ymd);
    const revPaise = row?.verifiedRevenuePaise || 0;
    return {
      dayName,
      shortDay: dayName.slice(0, 3),
      date: ymd,
      totalOrders: row?.totalOrders || 0,
      paidOrders: row?.paidOrders || 0,
      verifiedRevenuePaise: revPaise,
      verifiedRevenue: Number((revPaise / 100).toFixed(2)),
    };
  });
};

export const getWeeklyAnalytics = async ({ preset = 'this_week', startDate, endDate }) => {
  const timezone = await getRestaurantTimezone();
  const todayYmd = formatYmdInTz(new Date(), timezone);

  let targetMonday = getMondayYmd(todayYmd);
  if (preset === 'last_week') {
    targetMonday = addDaysToYmd(targetMonday, -7);
  } else if (preset === 'custom' && startDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      throw new ApiError(400, 'Invalid startDate format. Expected YYYY-MM-DD.');
    }
    targetMonday = getMondayYmd(startDate);
  }

  const prevMonday = addDaysToYmd(targetMonday, -7);

  const [days, previousDays] = await Promise.all([
    aggregateWeekDays(targetMonday, timezone),
    aggregateWeekDays(prevMonday, timezone),
  ]);

  const combined = days.map((d, idx) => ({
    ...d,
    previousWeekRevenue: previousDays[idx]?.verifiedRevenue || 0,
    previousWeekOrders: previousDays[idx]?.totalOrders || 0,
  }));

  return {
    timezone,
    weekStart: targetMonday,
    weekEnd: addDaysToYmd(targetMonday, 6),
    days: combined,
  };
};

export const getTopSellingAnalytics = async ({ preset = 'last_7_days', startDate, endDate, limit = 10 }) => {
  const timezone = await getRestaurantTimezone();
  const range = resolveDateRange({ preset, startDate, endDate, timezone });
  const parsedLimit = Math.min(25, Math.max(1, Number.parseInt(limit, 10) || 10));

  const aggregated = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: range.startUtc, $lte: range.endUtc },
        orderStatus: { $ne: 'cancelled' },
      },
    },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.menuItem',
        itemName: { $first: '$items.name' },
        unitsOrdered: { $sum: '$items.quantity' },
        unitsPaid: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$items.quantity', 0] },
        },
        verifiedRevenuePaise: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$items.subtotalPaise', 0] },
        },
        grossValuePaise: { $sum: '$items.subtotalPaise' },
      },
    },
    {
      $lookup: {
        from: 'menuitems',
        localField: '_id',
        foreignField: '_id',
        as: 'menuItemDoc',
      },
    },
    { $unwind: { path: '$menuItemDoc', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'categories',
        localField: 'menuItemDoc.category',
        foreignField: '_id',
        as: 'categoryDoc',
      },
    },
    { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
    { $sort: { unitsOrdered: -1, verifiedRevenuePaise: -1 } },
  ]);

  const totalVerifiedPaise = aggregated.reduce((sum, i) => sum + i.verifiedRevenuePaise, 0);

  const formatted = aggregated.map((row) => ({
    menuItemId: String(row._id),
    name: row.menuItemDoc?.name || row.itemName,
    imageUrl: row.menuItemDoc?.imageUrl || '',
    categoryName: row.categoryDoc?.name || 'Uncategorized',
    unitsOrdered: row.unitsOrdered,
    unitsPaid: row.unitsPaid,
    verifiedRevenuePaise: row.verifiedRevenuePaise,
    verifiedRevenue: Number((row.verifiedRevenuePaise / 100).toFixed(2)),
    grossValuePaise: row.grossValuePaise,
    percentageContribution:
      totalVerifiedPaise > 0
        ? Number(((row.verifiedRevenuePaise / totalVerifiedPaise) * 100).toFixed(1))
        : 0,
  }));

  const topItems = formatted.slice(0, parsedLimit);
  const leastItems =
    formatted.length >= 3 ? [...formatted].reverse().slice(0, Math.min(5, formatted.length)) : [];

  return {
    range: {
      preset: range.preset,
      startDate: range.startYmd,
      endDate: range.endYmd,
    },
    topItems,
    leastItems,
  };
};

export const getCategoryAnalytics = async ({ preset = 'last_7_days', startDate, endDate }) => {
  const timezone = await getRestaurantTimezone();
  const range = resolveDateRange({ preset, startDate, endDate, timezone });

  const rows = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: range.startUtc, $lte: range.endUtc },
        orderStatus: { $ne: 'cancelled' },
      },
    },
    { $unwind: '$items' },
    {
      $lookup: {
        from: 'menuitems',
        localField: 'items.menuItem',
        foreignField: '_id',
        as: 'menuItemDoc',
      },
    },
    { $unwind: { path: '$menuItemDoc', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'categories',
        localField: 'menuItemDoc.category',
        foreignField: '_id',
        as: 'categoryDoc',
      },
    },
    { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { $ifNull: ['$categoryDoc._id', 'uncategorized'] },
        categoryName: { $first: { $ifNull: ['$categoryDoc.name', 'Uncategorized'] } },
        unitsOrdered: { $sum: '$items.quantity' },
        unitsPaid: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$items.quantity', 0] },
        },
        verifiedRevenuePaise: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$items.subtotalPaise', 0] },
        },
        grossValuePaise: { $sum: '$items.subtotalPaise' },
      },
    },
    { $sort: { unitsOrdered: -1 } },
  ]);

  const totalVerifiedPaise = rows.reduce((sum, r) => sum + r.verifiedRevenuePaise, 0);
  const totalUnits = rows.reduce((sum, r) => sum + r.unitsOrdered, 0);

  return {
    range: {
      preset: range.preset,
      startDate: range.startYmd,
      endDate: range.endYmd,
    },
    categories: rows.map((r) => ({
      categoryId: String(r._id),
      categoryName: r.categoryName,
      unitsOrdered: r.unitsOrdered,
      unitsPaid: r.unitsPaid,
      verifiedRevenuePaise: r.verifiedRevenuePaise,
      verifiedRevenue: Number((r.verifiedRevenuePaise / 100).toFixed(2)),
      grossValuePaise: r.grossValuePaise,
      percentageContribution:
        totalVerifiedPaise > 0
          ? Number(((r.verifiedRevenuePaise / totalVerifiedPaise) * 100).toFixed(1))
          : totalUnits > 0
            ? Number(((r.unitsOrdered / totalUnits) * 100).toFixed(1))
            : 0,
    })),
  };
};

export const getWeeklyComparisonAnalytics = async () => {
  const [thisWeek, previousWeek] = await Promise.all([
    getAnalyticsOverview({ preset: 'this_week' }),
    getAnalyticsOverview({ preset: 'last_week' }),
  ]);

  return {
    thisWeek,
    previousWeek,
    changes: {
      revenuePercent: safePctChange(
        thisWeek.verifiedRevenuePaise,
        previousWeek.verifiedRevenuePaise
      ),
      ordersPercent: safePctChange(thisWeek.totalOrders, previousWeek.totalOrders),
      averageOrderValuePercent: safePctChange(
        thisWeek.averageOrderValuePaise,
        previousWeek.averageOrderValuePaise
      ),
    },
  };
};

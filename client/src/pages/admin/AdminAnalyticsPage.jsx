import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Coffee, RefreshCw } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { extractApiErrorMessage } from '../../services/api';
import { formatInrFromPaise } from '../../utils/formatters';

const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'custom', label: 'Custom Range' },
];

const PIE_COLORS = ['#3E2723', '#B45309', '#D97706', '#047857', '#78716C', '#9A3412'];

const formatPercentChange = (pct) => {
  if (pct === null || pct === undefined) return 'No prior baseline';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct}% vs last week`;
};

export const AdminAnalyticsPage = () => {
  const [preset, setPreset] = useState('this_week');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [overview, setOverview] = useState(null);
  const [daily, setDaily] = useState(null);
  const [weekly, setWeekly] = useState(null);
  const [topSelling, setTopSelling] = useState(null);
  const [categories, setCategories] = useState(null);
  const [comparison, setComparison] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    if (preset === 'custom' && (!startDate || !endDate)) return;

    setLoading(true);
    setError('');
    try {
      const params =
        preset === 'custom' ? { preset, startDate, endDate } : { preset };

      const [overviewRes, dailyRes, weeklyRes, topRes, catRes, compRes] = await Promise.all([
        adminApi.getAnalyticsOverview(params),
        adminApi.getDailyAnalytics({ date: preset === 'custom' ? startDate : undefined }),
        adminApi.getWeeklyAnalytics(params),
        adminApi.getTopSellingAnalytics({ ...params, limit: 10 }),
        adminApi.getCategoryAnalytics(params),
        adminApi.getWeeklyComparison(),
      ]);

      setOverview(overviewRes);
      setDaily(dailyRes);
      setWeekly(weeklyRes);
      setTopSelling(topRes);
      setCategories(catRes);
      setComparison(compRes);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load analytics data.'));
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900">
            Analytics &amp; Reports
          </h1>
          <p className="text-sm text-stone-500">
            Verified paid revenue excludes cancelled, pending, and failed orders.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-xs hover:bg-stone-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPreset(p.id)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              preset === p.id
                ? 'bg-[#3E2723] text-white'
                : 'bg-[#FAF8F5] text-stone-700 hover:bg-stone-100'
            }`}
          >
            {p.label}
          </button>
        ))}

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pl-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs"
            />
            <span className="text-xs text-stone-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center rounded-2xl border border-stone-200 bg-white">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-amber-800" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center text-sm text-red-700">
          {error}
        </div>
      ) : (
        <>
          {/* Summary KPI Cards */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Verified Revenue
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatInrFromPaise(overview?.verifiedRevenuePaise || 0)}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {overview?.paidOrders || 0} paid · {overview?.pendingPayments || 0} pending
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Total Orders
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {overview?.totalOrders || 0}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {overview?.cancelledOrders || 0} cancelled
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Avg Order Value (Paid)
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatInrFromPaise(overview?.averageOrderValuePaise || 0)}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Gross orders: {formatInrFromPaise(overview?.grossOrderValuePaise || 0)}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Weekly Comparison
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatInrFromPaise(comparison?.thisWeek?.verifiedRevenuePaise || 0)}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {formatPercentChange(comparison?.changes?.revenuePercent)}
              </p>
            </div>
          </section>

          {/* Weekly Revenue & Daily Order Counts (Mon - Sun) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-stone-900">
                  Weekly Verified Revenue (Mon – Sun)
                </h2>
                <p className="text-xs text-stone-500">
                  {weekly?.weekStart} to {weekly?.weekEnd} (Current vs Previous Week)
                </p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly?.days || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                    <XAxis dataKey="shortDay" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(val, name) => [`₹${val}`, name]}
                      labelFormatter={(label, payload) =>
                        payload?.[0]?.payload
                          ? `${payload[0].payload.dayName} (${payload[0].payload.date})`
                          : label
                      }
                    />
                    <Legend />
                    <Bar dataKey="verifiedRevenue" name="This Week (₹)" fill="#3E2723" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="previousWeekRevenue" name="Previous Week (₹)" fill="#D6D3D1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-stone-900">
                  Daily Order Counts (Mon – Sun)
                </h2>
                <p className="text-xs text-stone-500">Non-cancelled orders placed per day</p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly?.days || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                    <XAxis dataKey="shortDay" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="totalOrders" name="Orders" fill="#B45309" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="paidOrders" name="Paid Orders" fill="#047857" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Hourly Revenue & Category Donut */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-stone-900">
                  Hourly Revenue ({daily?.date})
                </h2>
                <p className="text-xs text-stone-500">Timezone: {daily?.timezone}</p>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={daily?.hours || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={2} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(val) => [`₹${val}`, 'Verified Revenue']} />
                    <Bar dataKey="verifiedRevenue" name="Revenue (₹)" fill="#D97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-stone-900">Category Performance</h2>
                <p className="text-xs text-stone-500">Units ordered &amp; share by category</p>
              </div>
              {!categories?.categories?.length ? (
                <div className="flex h-72 items-center justify-center text-sm text-stone-500">
                  No category sales recorded in this date range.
                </div>
              ) : (
                <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categories.categories}
                          dataKey="unitsOrdered"
                          nameKey="categoryName"
                          innerRadius={48}
                          outerRadius={80}
                          paddingAngle={3}
                        >
                          {categories.categories.map((entry, idx) => (
                            <Cell key={entry.categoryId} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {categories.categories.map((c, idx) => (
                      <li key={c.categoryId} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                          />
                          <span className="font-medium text-stone-800">{c.categoryName}</span>
                        </div>
                        <span className="font-semibold text-stone-900">
                          {c.unitsOrdered} ({c.percentageContribution}%)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {/* Top Selling Horizontal Bar Chart & Detailed List */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-stone-900">Top Selling Food Items</h2>
              <p className="text-xs text-stone-500">
                Ranked by units ordered, showing paid units &amp; verified revenue separately
              </p>
            </div>

            {!topSelling?.topItems?.length ? (
              <div className="py-10 text-center text-sm text-stone-500">
                No item sales recorded in this date range.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topSelling.topItems.slice(0, 6)} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                      <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="unitsOrdered" name="Units Ordered" fill="#3E2723" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="divide-y divide-stone-100">
                  {topSelling.topItems.map((item) => (
                    <div key={item.menuItemId} className="flex items-center gap-3 py-2.5">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-10 w-10 rounded-lg object-cover border border-stone-100"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-900">
                          <Coffee className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-stone-900">{item.name}</p>
                        <p className="text-xs text-stone-500">
                          {item.categoryName} · {item.unitsOrdered} ordered · {item.unitsPaid} paid
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-stone-900">
                          {formatInrFromPaise(item.verifiedRevenuePaise)}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {item.percentageContribution}% share
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

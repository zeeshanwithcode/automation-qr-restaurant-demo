import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Coffee,
  IndianRupee,
  QrCode,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { createSocketConnection } from '../../services/socket';
import { extractApiErrorMessage } from '../../services/api';
import { formatDateTime, formatInrFromPaise } from '../../utils/formatters';
import { OrderStatusBadge, PaymentStatusBadge } from '../../components/admin/AdminBadges';

export const AdminDashboardPage = () => {
  const [overview, setOverview] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewData, recentData] = await Promise.all([
        adminApi.getDashboardOverview(),
        adminApi.getRecentOrders(),
      ]);
      setOverview(overviewData);
      setRecentOrders(recentData);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load dashboard overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('order:new', () => loadDashboard());
    socket.on('order:updated', () => loadDashboard());
    socket.on('payment:updated', () => loadDashboard());
    return () => socket.disconnect();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-amber-800" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-6 text-center">
        <p className="text-sm font-medium text-red-700">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-4 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  const cards = [
    {
      label: "Today's Verified Revenue",
      value: formatInrFromPaise(overview?.todaysVerifiedRevenuePaise || 0),
      subtext:
        overview?.todaysPaidOrders > 0
          ? `${overview.todaysPaidOrders} paid order(s) · Gross: ${formatInrFromPaise(overview?.todaysGrossOrderValuePaise || 0)}`
          : `Paid transactions only · Gross orders: ${formatInrFromPaise(overview?.todaysGrossOrderValuePaise || 0)}`,
      icon: IndianRupee,
    },
    {
      label: "Today's Orders",
      value: String(overview?.todaysOrders ?? 0),
      subtext: `${overview?.todaysPendingPayments ?? 0} pending payment`,
      icon: ShoppingBag,
    },
    {
      label: 'Pending Orders',
      value: String(overview?.pendingOrders ?? 0),
      subtext: 'New, accepted, preparing, ready',
      icon: Clock,
    },
    {
      label: 'Completed Orders',
      value: String(overview?.completedOrders ?? 0),
      subtext: 'All-time served orders',
      icon: CheckCircle2,
    },
    {
      label: 'Total Menu Items',
      value: String(overview?.totalMenuItems ?? 0),
      subtext: 'Active items on menu',
      icon: Coffee,
    },
    {
      label: 'Active Tables',
      value: String(overview?.activeTables ?? 0),
      subtext: 'QR-enabled tables',
      icon: QrCode,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900">Business Overview</h1>
          <p className="text-sm text-stone-500">
            Reporting date: {overview?.date} ({overview?.timezone})
          </p>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-xs transition hover:bg-stone-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* 6 Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ label, value, subtext, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                {label}
              </p>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-900">
                <Icon className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold text-stone-900">{value}</p>
            <p className="mt-1 text-xs text-stone-500">{subtext}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent Orders Table */}
        <section className="xl:col-span-2 rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-stone-900">Recent Orders</h2>
            <Link
              to="/admin/orders"
              className="text-xs font-semibold text-amber-900 hover:underline"
            >
              View all orders
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-stone-500">
              No orders have been placed yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-100 bg-[#FAF8F5] text-xs font-semibold uppercase tracking-wider text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3 font-semibold text-stone-900">
                        <Link to={`/admin/orders?search=${encodeURIComponent(order.orderNumber)}`} className="hover:underline">
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-700">{order.tableNumber}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-stone-600" title={order.itemsSummary}>
                        {order.itemsSummary}
                      </td>
                      <td className="px-4 py-3 font-semibold text-stone-900">
                        {formatInrFromPaise(order.totalPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <OrderStatusBadge status={order.orderStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-500">
                        {formatDateTime(order.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Top Selling Items */}
        <section className="rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
            <h2 className="text-base font-semibold text-stone-900">Top Selling (7 Days)</h2>
            <Link
              to="/admin/analytics"
              className="text-xs font-semibold text-amber-900 hover:underline"
            >
              Analytics
            </Link>
          </div>

          {!overview?.topSellingItems?.length ? (
            <div className="px-5 py-12 text-center text-sm text-stone-500">
              No item sales recorded in the last 7 days.
            </div>
          ) : (
            <ul className="divide-y divide-stone-100 px-5">
              {overview.topSellingItems.map((item) => (
                <li key={item.menuItemId} className="flex items-center gap-3 py-3.5">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-11 w-11 shrink-0 rounded-xl object-cover border border-stone-100"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-900">
                      <Coffee className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-stone-900">{item.name}</p>
                    <p className="text-xs text-stone-500">
                      {item.unitsOrdered} ordered · {item.unitsPaid} paid
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-stone-900">
                      {formatInrFromPaise(item.verifiedRevenuePaise)}
                    </p>
                    <p className="text-[11px] text-stone-400">verified</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

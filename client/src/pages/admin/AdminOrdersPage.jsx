import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, Search, X } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { createSocketConnection } from '../../services/socket';
import { extractApiErrorMessage } from '../../services/api';
import { formatDateTime, formatInrFromPaise } from '../../utils/formatters';
import { OrderStatusBadge, PaymentStatusBadge } from '../../components/admin/AdminBadges';

const ORDER_STATUSES = ['new', 'accepted', 'preparing', 'ready', 'served', 'cancelled'];

export const AdminOrdersPage = () => {
  const [searchParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getOrders({
        search: search.trim() || undefined,
        orderStatus: orderStatusFilter,
        paymentStatus: paymentStatusFilter,
        startDate: dateFilter || undefined,
        endDate: dateFilter || undefined,
        page,
        limit: 15,
      });
      setOrders(res.data);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load orders.'));
    } finally {
      setLoading(false);
    }
  }, [search, orderStatusFilter, paymentStatusFilter, dateFilter, page]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('order:new', () => fetchOrders());
    socket.on('order:updated', () => fetchOrders());
    socket.on('payment:updated', () => fetchOrders());
    return () => socket.disconnect();
  }, [fetchOrders]);

  const handleStatusChange = async (order, nextStatus) => {
    if (nextStatus === order.orderStatus) return;
    if (nextStatus === 'cancelled') {
      const confirmed = window.confirm(
        `Cancel order ${order.orderNumber}? Cancelled orders are preserved in history and excluded from revenue.`
      );
      if (!confirmed) return;
    }

    setUpdatingId(order.id);
    try {
      await adminApi.updateOrderStatus(order.id, nextStatus);
      await fetchOrders();
      if (selectedOrder?.id === order.id) {
        const refreshed = await adminApi.getOrderDetail(order.id);
        setSelectedOrder(refreshed);
      }
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not update order status.'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-stone-900">Order Management</h1>
        <p className="text-sm text-stone-500">
          Review live table orders, update kitchen statuses, and inspect payment records.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search order number..."
            className="w-full rounded-xl border border-stone-200 bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={orderStatusFilter}
          onChange={(e) => {
            setPage(1);
            setOrderStatusFilter(e.target.value);
          }}
          className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
        >
          <option value="all">All Order Statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s} className="capitalize">
              {s}
            </option>
          ))}
        </select>

        <select
          value={paymentStatusFilter}
          onChange={(e) => {
            setPage(1);
            setPaymentStatusFilter(e.target.value);
          }}
          className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
        >
          <option value="all">All Payment Statuses</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>

        <div className="flex gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setPage(1);
              setDateFilter(e.target.value);
            }}
            className="flex-1 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-600 hover:bg-stone-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-12 text-center text-sm text-stone-500">Loading orders...</div>
        ) : error ? (
          <div className="p-12 text-center text-sm text-red-700">{error}</div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center text-sm text-stone-500">
            No orders match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-100 bg-[#FAF8F5] text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Order Number</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Order Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-semibold text-stone-900">{order.orderNumber}</td>
                    <td className="px-4 py-3 font-medium text-stone-700">{order.tableNumber}</td>
                    <td className="px-4 py-3 text-stone-700">
                      <ul className="space-y-0.5 text-xs">
                        {order.items.map((item, idx) => (
                          <li key={idx} className="leading-snug">
                            <span className="font-medium text-stone-900">{item.name}</span>
                            <span className="ml-1 font-semibold text-amber-900">× {item.quantity}</span>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{order.customerName || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-stone-900">
                      {formatInrFromPaise(order.totalPaise)}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={order.orderStatus}
                        disabled={updatingId === order.id}
                        onChange={(e) => handleStatusChange(order, e.target.value)}
                        className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 focus:border-amber-800 focus:outline-none"
                      >
                        {ORDER_STATUSES.map((s) => (
                          <option key={s} value={s} className="capitalize">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={order.paymentStatus} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-stone-500">
                      {formatDateTime(order.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-stone-100 px-4 py-3 text-xs text-stone-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-stone-200 px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-stone-200 px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-stone-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-stone-900">{selectedOrder.orderNumber}</h2>
                <p className="text-xs text-stone-500">
                  Table {selectedOrder.tableNumber} · {formatDateTime(selectedOrder.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <OrderStatusBadge status={selectedOrder.orderStatus} />
              <PaymentStatusBadge status={selectedOrder.paymentStatus} />
            </div>

            {selectedOrder.customerName && (
              <p className="mt-3 text-sm text-stone-700">
                <span className="font-semibold">Customer:</span> {selectedOrder.customerName}
              </p>
            )}
            {selectedOrder.specialInstructions && (
              <p className="mt-1 text-sm text-amber-900">
                <span className="font-semibold">Instructions:</span> {selectedOrder.specialInstructions}
              </p>
            )}

            <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100">
              {selectedOrder.items.map((item, idx) => (
                <li key={idx} className="flex justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-stone-900">
                      {item.name} × {item.quantity}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatInrFromPaise(item.unitPricePaise)} each
                      {item.specialInstructions ? ` · Note: ${item.specialInstructions}` : ''}
                    </p>
                  </div>
                  <span className="font-semibold text-stone-900">
                    {formatInrFromPaise(item.subtotalPaise)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex justify-between border-t border-stone-200 pt-3 text-base font-bold text-stone-900">
              <span>Total</span>
              <span>{formatInrFromPaise(selectedOrder.totalPaise)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, RefreshCw, Search, UtensilsCrossed } from 'lucide-react';
import { restaurantApi, extractApiErrorMessage } from '../services/api';
import { createSocketConnection } from '../services/socket';
import { DietaryBadge } from '../components/common/DietaryBadge';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { formatDateTime, formatInrFromPaise, ORDER_STATUS_META } from '../utils/formatters';

const STATUS_STEPS = [
  { key: 'new', label: 'Order Received' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
];

export const OrderTrackingPage = () => {
  const { orderNumber } = useParams();
  const navigate = useNavigate();

  const [lookupInput, setLookupInput] = useState(orderNumber || '');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(Boolean(orderNumber));
  const [error, setError] = useState(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const fetchOrder = useCallback(async (num) => {
    if (!num) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await restaurantApi.getOrderByNumber(num);
      setOrder(data);
    } catch (err) {
      setOrder(null);
      setError(extractApiErrorMessage(err, 'Order not found.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLookupInput(orderNumber || '');
    fetchOrder(orderNumber);
  }, [orderNumber, fetchOrder]);

  // Real-time Socket.IO subscription for this orderNumber
  useEffect(() => {
    if (!orderNumber) return undefined;
    const normalized = orderNumber.trim().toUpperCase();
    const socket = createSocketConnection();

    socket.on('connect', () => {
      socket.emit('customer:subscribe-order', { orderNumber: normalized }, (ack) => {
        if (ack?.success) {
          setLiveConnected(true);
        }
      });
      // Reconcile state from MongoDB on reconnect
      fetchOrder(normalized);
    });

    socket.on('disconnect', () => {
      setLiveConnected(false);
    });

    socket.on('order:updated', (payload) => {
      if (payload?.orderNumber === normalized) {
        setOrder((prev) =>
          prev
            ? {
                ...prev,
                orderStatus: payload.orderStatus,
                paymentStatus: payload.paymentStatus || prev.paymentStatus,
                updatedAt: payload.updatedAt || prev.updatedAt,
              }
            : prev
        );
      }
    });

    socket.on('payment:updated', () => {
      fetchOrder(normalized);
    });

    return () => {
      socket.disconnect();
    };
  }, [orderNumber, fetchOrder]);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = lookupInput.trim().toUpperCase();
    if (!trimmed) return;
    navigate(`/track/${encodeURIComponent(trimmed)}`);
  };

  const statusMeta = order ? ORDER_STATUS_META[order.orderStatus] || ORDER_STATUS_META.new : null;
  const activeStepIndex = order
    ? STATUS_STEPS.findIndex((s) => s.key === order.orderStatus)
    : -1;

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden px-4 py-8 sm:px-6">
      <CafeAmbientBackground />
      <div className="relative z-10 mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-stone-900">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-800">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <span className="font-display text-lg font-semibold">Demo</span>
          </Link>
          {orderNumber && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                liveConnected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-stone-200 bg-white text-stone-500'
              }`}
            >
              {liveConnected ? 'Live Updates On' : 'Connecting...'}
            </span>
          )}
        </div>

        {/* Lookup Bar */}
        <form
          onSubmit={handleSearch}
          className="flex gap-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-xs"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Enter order number (e.g. ORD-20261211-...)"
              className="w-full rounded-xl bg-transparent py-2 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!lookupInput.trim()}
            className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:bg-stone-300"
          >
            Find Order
          </button>
        </form>

        {!orderNumber ? (
          <div className="mt-6 rounded-3xl border border-stone-200 bg-white p-8 text-center">
            <h1 className="text-xl font-semibold text-stone-900">Track Your Order</h1>
            <p className="mt-2 text-sm text-stone-600">
              Enter your order number above to view its live kitchen status.
            </p>
          </div>
        ) : loading ? (
          <LoadingScreen message="Fetching order status..." />
        ) : error ? (
          <ErrorScreen
            title="Order Lookup Failed"
            message={error}
            onRetry={() => fetchOrder(orderNumber)}
          />
        ) : order ? (
          <div className="mt-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                  Order Number
                </p>
                <h1 className="mt-0.5 text-xl font-bold text-stone-900">{order.orderNumber}</h1>
                <p className="mt-1 text-xs text-stone-500">
                  Table {order.tableNumber} · {formatDateTime(order.createdAt)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => fetchOrder(order.orderNumber)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Current Status
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-2 text-sm text-stone-600">{statusMeta.description}</p>

              {/* Stepper based strictly on real MongoDB orderStatus */}
              {order.orderStatus !== 'cancelled' && (
                <div className="mt-4 grid grid-cols-5 gap-1.5 pt-2">
                  {STATUS_STEPS.map((step, idx) => {
                    const reached = activeStepIndex >= idx;
                    return (
                      <div key={step.key} className="text-center">
                        <div
                          className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                            reached
                              ? 'bg-[#3E2723] text-white'
                              : 'border border-stone-300 bg-white text-stone-400'
                          }`}
                        >
                          {reached ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                        </div>
                        <p
                          className={`mt-1 text-[10px] leading-tight ${
                            reached ? 'font-semibold text-stone-900' : 'text-stone-400'
                          }`}
                        >
                          {step.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Items
              </h2>
              <ul className="mt-2 divide-y divide-stone-100">
                {order.items.map((item, idx) => (
                  <li key={`${item.menuItemId}-${idx}`} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-2">
                      <DietaryBadge type={item.dietaryType} />
                      <span className="text-sm font-medium text-stone-900">
                        {item.name} × {item.quantity}
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-stone-900">
                      {formatInrFromPaise(item.subtotalPaise)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex items-center justify-between border-t border-stone-200 pt-3 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>{formatInrFromPaise(order.totalPaise)}</span>
              </div>
              <p className="mt-1 text-right text-xs text-stone-500">
                Payment Status: <span className="font-semibold capitalize">{order.paymentStatus}</span>
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

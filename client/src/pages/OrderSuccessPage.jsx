import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, ReceiptText } from 'lucide-react';
import { restaurantApi, extractApiErrorMessage } from '../services/api';
import { DietaryBadge } from '../components/common/DietaryBadge';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { formatDateTime, formatInrFromPaise, ORDER_STATUS_META } from '../utils/formatters';

export const OrderSuccessPage = () => {
  const { orderNumber } = useParams();
  const location = useLocation();
  const [order, setOrder] = useState(location.state?.order || null);
  const [loading, setLoading] = useState(!location.state?.order);
  const [error, setError] = useState(null);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await restaurantApi.getOrderByNumber(orderNumber);
      setOrder(data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to verify your order details.'));
    } finally {
      setLoading(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) {
    return <LoadingScreen message="Confirming your order..." />;
  }

  if (error || !order) {
    return (
      <ErrorScreen
        title="Order Not Found"
        message={error || 'We could not find that order.'}
        onRetry={loadOrder}
      />
    );
  }

  const statusMeta = ORDER_STATUS_META[order.orderStatus] || ORDER_STATUS_META.new;

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden px-4 py-10 sm:px-6">
      <CafeAmbientBackground />
      <div className="relative z-10 mx-auto max-w-xl">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold text-stone-900">Order Confirmed</h1>
            <p className="mt-1 text-sm text-stone-600">
              Thank you! Your order has been saved and sent to our kitchen.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4 text-sm">
            <div>
              <p className="text-xs font-medium text-stone-500">Order Number</p>
              <p className="mt-0.5 font-bold text-stone-900">{order.orderNumber}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-stone-500">Table</p>
              <p className="mt-0.5 font-bold text-stone-900">Table {order.tableNumber}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-stone-500">Placed At</p>
              <p className="mt-0.5 font-medium text-stone-800">{formatDateTime(order.createdAt)}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-stone-500">Status</p>
              <span
                className={`mt-1 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500">
              Ordered Items
            </h2>
            <ul className="mt-2 divide-y divide-stone-100">
              {order.items.map((item, idx) => (
                <li key={`${item.menuItemId}-${idx}`} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <DietaryBadge type={item.dietaryType} />
                      <span className="text-sm font-semibold text-stone-900">
                        {item.name} × {item.quantity}
                      </span>
                    </div>
                    {item.specialInstructions && (
                      <p className="mt-0.5 pl-6 text-xs italic text-stone-500">
                        Note: {item.specialInstructions}
                      </p>
                    )}
                  </div>
                  <span className="text-sm font-semibold text-stone-900">
                    {formatInrFromPaise(item.subtotalPaise)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center justify-between border-t border-stone-200 pt-3 text-base font-bold text-stone-900">
              <span>Total Amount</span>
              <span>{formatInrFromPaise(order.totalPaise)}</span>
            </div>
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link
              to={`/track/${encodeURIComponent(order.orderNumber)}`}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-amber-900"
            >
              <Clock className="h-4 w-4" />
              View Order Status
            </Link>
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              <ReceiptText className="h-4 w-4" />
              Done
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

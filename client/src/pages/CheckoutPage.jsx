import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { useTableSession } from '../hooks/useTableSession';
import { useCart } from '../context/CartContext';
import { restaurantApi, extractApiErrorMessage } from '../services/api';
import { Header } from '../components/common/Header';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { DietaryBadge } from '../components/common/DietaryBadge';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { formatInrFromPaise } from '../utils/formatters';

export const CheckoutPage = () => {
  const { tableToken } = useParams();
  const navigate = useNavigate();
  const { restaurant, table, sessionToken, loading, error, isInvalidTable, isSessionExpired, retry } =
    useTableSession(tableToken);
  const { items, summary, clearCart } = useCart();

  const [customerName, setCustomerName] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  // Stable idempotency key per checkout session to guard against duplicate submissions
  const requestIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  if (loading) {
    return <LoadingScreen message="Preparing checkout..." />;
  }

  if (error) {
    return (
      <ErrorScreen
        title="Service Unavailable"
        message={error}
        onRetry={retry}
        isInvalidTable={isInvalidTable}
        isSessionExpired={isSessionExpired}
      />
    );
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (isSubmitting || items.length === 0) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const payload = {
        tableToken,
        items: items.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          specialInstructions: item.specialInstructions || '',
        })),
        customerName: customerName.trim(),
        specialInstructions: specialInstructions.trim(),
        clientRequestId: requestIdRef.current,
        ...(sessionToken ? { sessionToken } : {}),
      };

      const savedOrder = await restaurantApi.createOrder(payload);
      clearCart();
      navigate(`/order-success/${encodeURIComponent(savedOrder.orderNumber)}`, {
        replace: true,
        state: { order: savedOrder },
      });
    } catch (err) {
      setSubmitError(
        extractApiErrorMessage(err, 'Could not place your order. Please review your items and try again.')
      );
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="cafe-canvas relative min-h-screen overflow-x-hidden">
        <CafeAmbientBackground />
        <Header restaurant={restaurant} table={table} tableToken={tableToken} showCartLink={false} />
        <main className="relative z-10 mx-auto max-w-xl px-4 pt-12 text-center">
          <h2 className="text-xl font-semibold text-stone-900">Your cart is empty</h2>
          <p className="mt-2 text-sm text-stone-600">Add items from the menu before checking out.</p>
          <Link
            to={`/menu/${tableToken}`}
            className="mt-6 inline-flex items-center rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Return to Menu
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden pb-12">
      <CafeAmbientBackground />
      <Header restaurant={restaurant} table={table} tableToken={tableToken} showCartLink={false} />

      <main className="relative z-10 mx-auto max-w-3xl px-4 pt-6 sm:px-6">
        <Link
          to={`/menu/${tableToken}/cart`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 transition hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Cart
        </Link>

        <h2 className="mt-4 text-2xl font-semibold text-stone-900">Confirm Your Order</h2>

        <form onSubmit={handlePlaceOrder} className="mt-5 space-y-5">
          {/* Confirmed Table Banner */}
          <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Confirmed Table
                </p>
                <p className="text-sm font-bold text-stone-900">Table {table.tableNumber}</p>
              </div>
            </div>
            <span className="text-xs font-medium text-emerald-800">Verified via QR</span>
          </div>

          {/* Customer Details (Optional) */}
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
            <div>
              <label htmlFor="customerName" className="block text-sm font-semibold text-stone-800">
                Your Name <span className="font-normal text-stone-400">(Optional)</span>
              </label>
              <input
                id="customerName"
                type="text"
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g., Aarav"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="specialInstructions" className="block text-sm font-semibold text-stone-800">
                Kitchen Instructions <span className="font-normal text-stone-400">(Optional)</span>
              </label>
              <textarea
                id="specialInstructions"
                rows={2}
                maxLength={500}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Allergies, spice preference, or serving notes..."
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Order Items Review */}
          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-stone-900">Order Summary</h3>
            <ul className="mt-3 divide-y divide-stone-100">
              {items.map((item) => (
                <li key={item.menuItemId} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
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
                  <span className="shrink-0 text-sm font-semibold text-stone-900">
                    {formatInrFromPaise(item.pricePaise * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between text-sm text-stone-600">
                <span>Subtotal</span>
                <span>{formatInrFromPaise(summary.subtotalPaise)}</span>
              </div>
              <div className="flex items-center justify-between text-base font-bold text-stone-900">
                <span>Final Amount</span>
                <span>{formatInrFromPaise(summary.totalPaise)}</span>
              </div>
            </div>
          </div>

          {submitError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 px-6 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-stone-400"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Placing Order...
              </>
            ) : (
              `Place Order · ${formatInrFromPaise(summary.totalPaise)}`
            )}
          </button>
        </form>
      </main>
    </div>
  );
};

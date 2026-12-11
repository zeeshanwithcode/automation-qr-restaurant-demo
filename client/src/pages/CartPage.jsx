import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useTableSession } from '../hooks/useTableSession';
import { useCart } from '../context/CartContext';
import { Header } from '../components/common/Header';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { DietaryBadge } from '../components/common/DietaryBadge';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { formatInrFromPaise } from '../utils/formatters';

export const CartPage = () => {
  const { tableToken } = useParams();
  const { restaurant, table, loading, error, isInvalidTable, isSessionExpired, retry } =
    useTableSession(tableToken);
  const { items, summary, updateQuantity, removeItem } = useCart();

  if (loading) {
    return <LoadingScreen message="Loading your cart..." />;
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

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden pb-12">
      <CafeAmbientBackground />
      <Header restaurant={restaurant} table={table} tableToken={tableToken} showCartLink={false} />

      <main className="relative z-10 mx-auto max-w-3xl px-4 pt-6 sm:px-6">
        <div className="flex items-center justify-between">
          <Link
            to={`/menu/${tableToken}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 transition hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Menu
          </Link>
          <span className="text-xs font-medium text-stone-500">
            {summary.totalCount} {summary.totalCount === 1 ? 'item' : 'items'}
          </span>
        </div>

        <h2 className="mt-4 text-2xl font-semibold text-stone-900">Your Cart</h2>

        {items.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-stone-200 bg-white px-6 py-14 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-stone-400">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-stone-900">Your cart is empty</h3>
            <p className="mt-1 text-sm text-stone-500">
              Explore the menu and add dishes to start your table order.
            </p>
            <Link
              to={`/menu/${tableToken}`}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900"
            >
              Browse Menu
            </Link>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="divide-y divide-stone-100 rounded-3xl border border-stone-200 bg-white shadow-xs">
              {items.map((item) => (
                <div key={item.menuItemId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <DietaryBadge type={item.dietaryType} />
                      <h3 className="truncate text-base font-semibold text-stone-900">
                        {item.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-sm text-stone-500">
                      {formatInrFromPaise(item.pricePaise)} each
                    </p>
                    {item.specialInstructions && (
                      <p className="mt-1 text-xs italic text-amber-900">
                        Note: {item.specialInstructions}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="inline-flex items-center rounded-xl border border-stone-200 bg-[#FAF8F5] p-0.5">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.menuItemId, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white"
                        aria-label={`Decrease ${item.name}`}
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-7 text-center text-sm font-bold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.menuItemId, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white"
                        aria-label={`Increase ${item.name}`}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="min-w-20 text-right">
                      <p className="text-sm font-bold text-stone-900">
                        {formatInrFromPaise(item.pricePaise * item.quantity)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.menuItemId)}
                      className="rounded-lg p-2 text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-sm text-stone-600">
                <span>Subtotal</span>
                <span>{formatInrFromPaise(summary.subtotalPaise)}</span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-3 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>{formatInrFromPaise(summary.totalPaise)}</span>
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Final total is verified by the restaurant when your order is placed.
              </p>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <Link
                  to={`/menu/${tableToken}`}
                  className="inline-flex flex-1 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
                >
                  Continue Shopping
                </Link>
                <Link
                  to={`/menu/${tableToken}/checkout`}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-900"
                >
                  Proceed to Checkout
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

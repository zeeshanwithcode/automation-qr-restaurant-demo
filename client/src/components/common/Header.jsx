import { Link } from 'react-router-dom';
import { ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useCart } from '../../context/CartContext';

export const Header = ({ restaurant, table, tableToken, showCartLink = true }) => {
  const { summary } = useCart();

  return (
    <header className="sticky top-0 z-30 border-b border-amber-900/10 bg-[#FFFDF9]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to={tableToken ? `/menu/${tableToken}` : '/'}
          className="flex min-w-0 items-center gap-3"
        >
          {restaurant?.logoUrl ? (
            <img
              src={restaurant.logoUrl}
              alt={restaurant.name || 'Restaurant logo'}
              className="h-10 w-10 shrink-0 rounded-xl border border-amber-900/15 object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-900/15 bg-[#3E2723] text-amber-100 shadow-xs">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-semibold tracking-tight text-[#2C1810] sm:text-xl">
                {restaurant?.name || 'Demo'}
              </h1>
              {table?.tableNumber && (
                <span className="inline-flex shrink-0 items-center rounded-full border border-amber-800/20 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Table {table.tableNumber}
                </span>
              )}
            </div>
            {restaurant?.tagline && (
              <p className="truncate text-xs text-stone-500 sm:text-sm">{restaurant.tagline}</p>
            )}
          </div>
        </Link>

        {showCartLink && tableToken && (
          <Link
            to={`/menu/${tableToken}/cart`}
            className="relative inline-flex shrink-0 items-center gap-2 rounded-xl border border-amber-900/15 bg-white px-3.5 py-2 text-sm font-semibold text-[#2C1810] shadow-xs transition hover:border-amber-800/30 hover:bg-amber-50/50"
          >
            <ShoppingBag className="h-4 w-4 text-amber-800" />
            <span className="hidden sm:inline">Cart</span>
            {summary.totalCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#3E2723] px-1.5 text-xs font-semibold text-amber-50">
                {summary.totalCount}
              </span>
            )}
          </Link>
        )}
      </div>
    </header>
  );
};

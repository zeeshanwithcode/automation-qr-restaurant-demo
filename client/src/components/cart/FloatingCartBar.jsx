import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { formatInrFromPaise } from '../../utils/formatters';

export const FloatingCartBar = ({ tableToken }) => {
  const { summary } = useCart();

  if (summary.totalCount === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/80 bg-white/95 px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-900">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">
              {summary.totalCount} {summary.totalCount === 1 ? 'item' : 'items'} in cart
            </p>
            <p className="text-base font-bold text-stone-900">
              {formatInrFromPaise(summary.totalPaise)}
            </p>
          </div>
        </div>

        <Link
          to={`/menu/${tableToken}/cart`}
          className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900"
        >
          View Cart
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
};

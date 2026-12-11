import { useState } from 'react';
import { Minus, Plus, Utensils, X } from 'lucide-react';
import { DietaryBadge } from '../common/DietaryBadge';
import { formatInrFromPaise } from '../../utils/formatters';

export const MenuItemModal = ({ item, onClose, onAddToCart }) => {
  const [quantity, setQuantity] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [imgError, setImgError] = useState(false);

  if (!item) return null;

  const handleConfirm = () => {
    if (!item.isAvailable) return;
    onAddToCart(item, quantity, instructions.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-item-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-56 w-full bg-[#F5F0E8]">
          {item.imageUrl && !imgError ? (
            <img
              src={item.imageUrl}
              alt={item.name}
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-stone-400">
              <Utensils className="h-10 w-10" />
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-stone-700 shadow-sm transition hover:bg-white"
            aria-label="Close details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <DietaryBadge type={item.dietaryType} showLabel />
            {!item.isAvailable && (
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-600">
                Currently Unavailable
              </span>
            )}
          </div>

          <h2 id="modal-item-title" className="mt-2 text-xl font-semibold text-stone-900">
            {item.name}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{item.description}</p>

          <div className="mt-4">
            <label
              htmlFor="item-instructions"
              className="block text-xs font-semibold uppercase tracking-wider text-stone-500"
            >
              Special Instructions (Optional)
            </label>
            <textarea
              id="item-instructions"
              rows={2}
              maxLength={250}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Less spicy, no onions..."
              disabled={!item.isAvailable}
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:bg-white focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 border-t border-stone-100 pt-4">
            <div className="inline-flex items-center rounded-xl border border-stone-200 bg-[#FAF8F5] p-1">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={!item.isAvailable || quantity <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-8 text-center text-sm font-bold text-stone-900">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                disabled={!item.isAvailable || quantity >= 20}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white disabled:opacity-40"
                aria-label="Increase quantity"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={!item.isAvailable}
              className="flex-1 rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {item.isAvailable
                ? `Add to Cart · ${formatInrFromPaise(item.pricePaise * quantity)}`
                : 'Unavailable'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import { useState } from 'react';
import { Minus, Plus, Utensils } from 'lucide-react';
import { DietaryBadge } from '../common/DietaryBadge';
import { formatInrFromPaise } from '../../utils/formatters';

export const MenuItemCard = ({
  item,
  quantity = 0,
  onAdd,
  onIncrement,
  onDecrement,
  onSelect,
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <article
      className={`group flex flex-col justify-between rounded-2xl border border-amber-900/10 bg-[#FFFDF9] p-4 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-amber-800/25 hover:shadow-md ${
        !item.isAvailable ? 'opacity-75' : ''
      }`}
    >
      <div className="flex gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <DietaryBadge type={item.dietaryType} />
            {item.category?.name && (
              <span className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                {item.category.name}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelect(item)}
            className="mt-1.5 text-left focus:outline-none"
          >
            <h3 className="text-base font-semibold leading-snug text-stone-900 group-hover:text-amber-900">
              {item.name}
            </h3>
          </button>

          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-stone-500">
            {item.description}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelect(item)}
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-stone-100 bg-[#F5F0E8] focus:outline-none sm:h-28 sm:w-28"
          aria-label={`View details for ${item.name}`}
        >
          {item.imageUrl && !imgError ? (
            <img
              src={item.imageUrl}
              alt={item.name}
              loading="lazy"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-stone-400">
              <Utensils className="h-6 w-6" />
            </div>
          )}
          {!item.isAvailable && (
            <div className="absolute inset-0 flex items-center justify-center bg-stone-900/55 px-2 text-center">
              <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-800">
                Unavailable
              </span>
            </div>
          )}
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
        <span className="text-base font-bold text-stone-900">
          {formatInrFromPaise(item.pricePaise)}
        </span>

        {!item.isAvailable ? (
          <span className="rounded-xl border border-stone-200 bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-500">
            Currently Unavailable
          </span>
        ) : quantity > 0 ? (
          <div className="inline-flex items-center rounded-xl border border-amber-800/20 bg-amber-50/70 p-0.5">
            <button
              type="button"
              onClick={() => onDecrement(item.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900 transition hover:bg-amber-100"
              aria-label={`Decrease quantity of ${item.name}`}
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-7 text-center text-sm font-bold text-amber-950">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => onIncrement(item.id)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-900 transition hover:bg-amber-100"
              aria-label={`Increase quantity of ${item.name}`}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onAdd(item)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#3E2723] px-4 py-2 text-sm font-semibold text-amber-50 shadow-xs transition hover:bg-amber-900"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        )}
      </div>
    </article>
  );
};

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Coffee, ReceiptText, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTableSession } from '../hooks/useTableSession';
import { restaurantApi, extractApiErrorMessage } from '../services/api';
import { useCart } from '../context/CartContext';
import { Header } from '../components/common/Header';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { MenuItemCard } from '../components/menu/MenuItemCard';
import { MenuItemModal } from '../components/menu/MenuItemModal';
import { FloatingCartBar } from '../components/cart/FloatingCartBar';

export const MenuPage = () => {
  const { tableToken } = useParams();
  const {
    restaurant,
    table,
    loading: sessionLoading,
    error: sessionError,
    isInvalidTable,
    isSessionExpired,
    retry: retrySession,
  } = useTableSession(tableToken);

  const { addItem, updateQuantity, getItemQuantity } = useCart();

  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState(null);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [dietaryFilter, setDietaryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);

  const fetchMenuData = useCallback(async () => {
    setMenuLoading(true);
    setMenuError(null);
    try {
      const [categoriesData, itemsData] = await Promise.all([
        restaurantApi.getCategories(),
        restaurantApi.getMenuItems({ limit: 100 }),
      ]);
      setCategories(categoriesData);
      setMenuItems(itemsData);
    } catch (err) {
      setMenuError(extractApiErrorMessage(err, 'Unable to load menu items.'));
    } finally {
      setMenuLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMenuData();
  }, [fetchMenuData]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.category?.slug !== selectedCategory) {
        return false;
      }
      if (dietaryFilter !== 'all' && item.dietaryType !== dietaryFilter) {
        return false;
      }
      if (query) {
        const nameMatch = item.name.toLowerCase().includes(query);
        const descMatch = item.description.toLowerCase().includes(query);
        if (!nameMatch && !descMatch) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, dietaryFilter, searchQuery]);

  const clearFilters = () => {
    setSelectedCategory('all');
    setDietaryFilter('all');
    setSearchQuery('');
  };

  if (sessionLoading) {
    return <LoadingScreen message="Validating your table QR..." />;
  }

  if (sessionError) {
    return (
      <ErrorScreen
        title="Service Unavailable"
        message={sessionError}
        onRetry={retrySession}
        isInvalidTable={isInvalidTable}
        isSessionExpired={isSessionExpired}
      />
    );
  }

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden pb-28">
      <CafeAmbientBackground />

      <Header restaurant={restaurant} table={table} tableToken={tableToken} />

      <main className="relative z-10 mx-auto max-w-5xl px-4 pt-5 sm:px-6">
        {/* Compact Cafe Welcome Banner */}
        <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-900/10 bg-[#FFFDF9] px-4 py-3.5 shadow-xs sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100/80 text-amber-900">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-base font-semibold text-[#2C1810]">
                Freshly Brewed &amp; Crafted to Order
              </p>
              <p className="text-xs text-stone-500">
                Hand-pulled coffees, chilled coolers &amp; hot wok plates at Table {table.tableNumber}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/menu/${tableToken}/bill`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-900/20 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <ReceiptText className="h-3.5 w-3.5" />
              Table Bill &amp; Pay
            </Link>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              Kitchen Open
            </span>
          </div>
        </section>

        {/* Search & Dietary Filter Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, momos, noodles..."
              aria-label="Search menu items"
              className="w-full rounded-2xl border border-stone-200 bg-white py-2.5 pl-10 pr-10 text-sm text-stone-900 shadow-xs placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 self-start rounded-2xl border border-stone-200 bg-white p-1 shadow-xs">
            {[
              { id: 'all', label: 'All' },
              { id: 'veg', label: 'Veg' },
              { id: 'non-veg', label: 'Non-Veg' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setDietaryFilter(option.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  dietaryFilter === option.id
                    ? 'bg-[#3E2723] text-amber-50'
                    : 'text-stone-600 hover:bg-amber-50/70'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Pills */}
        {categories.length > 0 && (
          <nav
            aria-label="Menu categories"
            className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                selectedCategory === 'all'
                  ? 'border-[#3E2723] bg-[#3E2723] text-amber-50 shadow-xs'
                  : 'border-amber-900/15 bg-[#FFFDF9] text-stone-700 hover:border-amber-800/35'
              }`}
            >
              All Items
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  selectedCategory === cat.slug
                    ? 'border-[#3E2723] bg-[#3E2723] text-amber-50 shadow-xs'
                    : 'border-amber-900/15 bg-[#FFFDF9] text-stone-700 hover:border-amber-800/35'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </nav>
        )}

        {/* Menu Grid / Loading / Error / Empty */}
        {menuLoading ? (
          <LoadingScreen message="Loading fresh menu..." />
        ) : menuError ? (
          <ErrorScreen title="Couldn't load menu" message={menuError} onRetry={fetchMenuData} />
        ) : filteredItems.length === 0 ? (
          <div className="mt-10 rounded-3xl border border-stone-200 bg-white px-6 py-12 text-center">
            <SlidersHorizontal className="mx-auto h-8 w-8 text-stone-400" />
            <h3 className="mt-3 text-lg font-semibold text-stone-900">No dishes match your filter</h3>
            <p className="mt-1 text-sm text-stone-500">
              Try a different keyword or reset your category and dietary filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-900"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredItems.map((item) => (
              <MenuItemCard
                key={item.id}
                item={item}
                quantity={getItemQuantity(item.id)}
                onAdd={(target) => addItem(target, 1)}
                onIncrement={(id) => updateQuantity(id, 1)}
                onDecrement={(id) => updateQuantity(id, -1)}
                onSelect={(target) => setSelectedItem(target)}
              />
            ))}
          </section>
        )}
      </main>

      <FloatingCartBar tableToken={tableToken} />

      {selectedItem && (
        <MenuItemModal
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onAddToCart={addItem}
        />
      )}
    </div>
  );
};

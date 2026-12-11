import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { extractApiErrorMessage } from '../../services/api';
import { formatInrFromPaise } from '../../utils/formatters';
import { DietaryBadge } from '../../components/common/DietaryBadge';

const EMPTY_FORM = {
  name: '',
  description: '',
  priceInr: '',
  categoryId: '',
  imageUrl: '',
  dietaryType: 'veg',
  isAvailable: true,
};

export const AdminMenuPage = () => {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [menuData, catData] = await Promise.all([
        adminApi.getMenuItems({
          search: search.trim() || undefined,
          category: categoryFilter,
          availability: availabilityFilter,
        }),
        adminApi.getCategories(),
      ]);
      setItems(menuData);
      setCategories(catData);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load menu items.'));
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, availabilityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm({
      ...EMPTY_FORM,
      categoryId: categories[0]?.id || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      description: item.description,
      priceInr: String(item.priceInr),
      categoryId: item.category?.id || categories[0]?.id || '',
      imageUrl: item.imageUrl || '',
      dietaryType: item.dietaryType,
      isAvailable: item.isAvailable,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        priceInr: Number(form.priceInr),
        categoryId: form.categoryId,
        imageUrl: form.imageUrl.trim(),
        dietaryType: form.dietaryType,
        isAvailable: form.isAvailable,
      };
      if (editingItem) {
        await adminApi.updateMenuItem(editingItem.id, payload);
      } else {
        await adminApi.createMenuItem(payload);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Failed to save menu item.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (item) => {
    try {
      await adminApi.updateMenuItem(item.id, { isAvailable: !item.isAvailable });
      await loadData();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not update availability.'));
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}" from the menu?`)) return;
    try {
      await adminApi.deleteMenuItem(item.id);
      await loadData();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not delete menu item.'));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900">Menu Management</h1>
          <p className="text-sm text-stone-500">
            Add, edit, price, and manage availability of food and drink items.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-[#3E2723] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-950"
        >
          <Plus className="h-4 w-4" />
          Add Menu Item
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu items..."
            className="w-full rounded-xl border border-stone-200 bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value)}
          className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
        >
          <option value="all">All Availability</option>
          <option value="available">Available Only</option>
          <option value="unavailable">Unavailable Only</option>
        </select>
      </div>

      {/* Menu Table */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-12 text-center text-sm text-stone-500">Loading menu items...</div>
        ) : error ? (
          <div className="p-12 text-center text-sm text-red-700">{error}</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-sm text-stone-500">No menu items found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-100 bg-[#FAF8F5] text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Availability</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="h-10 w-10 rounded-lg object-cover border border-stone-200"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-lg bg-stone-100" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <DietaryBadge type={item.dietaryType} />
                            <span className="font-semibold text-stone-900">{item.name}</span>
                          </div>
                          <p className="max-w-md truncate text-xs text-stone-500">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-600">{item.category?.name || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-stone-900">
                      {formatInrFromPaise(item.pricePaise)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleAvailability(item)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          item.isAvailable
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-stone-200 bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        {item.isAvailable ? 'Available' : 'Unavailable'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-700 hover:bg-stone-100"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="rounded-lg border border-stone-200 p-1.5 text-red-600 hover:bg-red-50"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-lg font-semibold text-stone-900">
                {editingItem ? 'Edit Menu Item' : 'Add Menu Item'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-600">Item Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600">Description</label>
                <textarea
                  rows={2}
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600">Price (INR ₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.priceInr}
                    onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600">Category</label>
                  <select
                    required
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600">Dietary Type</label>
                  <select
                    value={form.dietaryType}
                    onChange={(e) => setForm({ ...form, dietaryType: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="non-veg">Non-Vegetarian</option>
                  </select>
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
                    <input
                      type="checkbox"
                      checked={form.isAvailable}
                      onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    <span>Available for ordering</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600">Image URL</label>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#3E2723] px-5 py-2 text-sm font-semibold text-white hover:bg-amber-950 disabled:bg-stone-400"
                >
                  {saving ? 'Saving...' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

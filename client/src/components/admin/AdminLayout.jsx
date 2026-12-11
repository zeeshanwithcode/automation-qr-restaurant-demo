import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChefHat,
  Coffee,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/menu', label: 'Menu Management', icon: Coffee },
  { to: '/admin/categories', label: 'Categories', icon: FolderKanban },
  { to: '/admin/tables', label: 'Tables & QR Codes', icon: QrCode },
  { to: '/admin/analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/kitchen', label: 'Kitchen Display', icon: ChefHat },
];

export const AdminLayout = () => {
  const { owner, logout } = useAdminAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'full',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white border-r border-stone-200">
      <div>
        <div className="flex items-center gap-3 border-b border-stone-200 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3E2723] text-amber-100">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-base font-semibold text-stone-900">Demo Admin</p>
            <p className="text-[11px] font-medium text-stone-500">Owner Console</p>
          </div>
        </div>

        <nav className="space-y-1 p-3" aria-label="Admin navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-amber-50 text-amber-950 font-semibold border border-amber-200/80'
                    : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="border-t border-stone-200 p-3">
        <div className="mb-2 rounded-xl bg-[#FAF8F5] px-3 py-2">
          <p className="truncate text-xs font-semibold text-stone-900">{owner?.name || 'Owner'}</p>
          <p className="truncate text-[11px] text-stone-500">{owner?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-700 transition hover:bg-red-50"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAF8F5] text-stone-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="fixed inset-0 bg-stone-950/40" />
          <div className="relative z-10 w-64" onClick={(e) => e.stopPropagation()}>
            <SidebarContent />
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-stone-200 p-2 text-stone-700 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="text-xs font-medium text-stone-500 sm:text-sm">{todayLabel}</p>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            Owner Access
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

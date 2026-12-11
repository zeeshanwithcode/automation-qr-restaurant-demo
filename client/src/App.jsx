import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { AdminAuthProvider, ProtectedAdminRoute } from './context/AdminAuthContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';
import { MenuPage } from './pages/MenuPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderSuccessPage } from './pages/OrderSuccessPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { TableBillPage } from './pages/TableBillPage';

const KitchenDisplayPage = lazy(() =>
  import('./pages/kitchen/KitchenDisplayPage').then((m) => ({ default: m.KitchenDisplayPage }))
);
const AdminLayout = lazy(() =>
  import('./components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AdminLoginPage = lazy(() =>
  import('./pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminOrdersPage = lazy(() =>
  import('./pages/admin/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage }))
);
const AdminMenuPage = lazy(() =>
  import('./pages/admin/AdminMenuPage').then((m) => ({ default: m.AdminMenuPage }))
);
const AdminCategoriesPage = lazy(() =>
  import('./pages/admin/AdminCategoriesPage').then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminTablesPage = lazy(() =>
  import('./pages/admin/AdminTablesPage').then((m) => ({ default: m.AdminTablesPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

const RouteFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5]">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-amber-900" />
  </div>
);

export function App() {
  return (
    <ErrorBoundary>
      <CartProvider>
        <AdminAuthProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                {/* Public Customer Routes (Phase 1 & 3/4) */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/menu/:tableToken" element={<MenuPage />} />
                <Route path="/menu/:tableToken/cart" element={<CartPage />} />
                <Route path="/menu/:tableToken/checkout" element={<CheckoutPage />} />
                <Route path="/menu/:tableToken/bill" element={<TableBillPage />} />
                <Route path="/order-success/:orderNumber" element={<OrderSuccessPage />} />
                <Route path="/track" element={<OrderTrackingPage />} />
                <Route path="/track/:orderNumber" element={<OrderTrackingPage />} />

                {/* Kitchen Display Route (Phase 3) */}
                <Route path="/kitchen" element={<KitchenDisplayPage />} />

                {/* Owner-Only Admin Routes (Phase 2) */}
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route path="/admin" element={<ProtectedAdminRoute />}>
                  <Route element={<AdminLayout />}>
                    <Route index element={<Navigate to="/admin/dashboard" replace />} />
                    <Route path="dashboard" element={<AdminDashboardPage />} />
                    <Route path="orders" element={<AdminOrdersPage />} />
                    <Route path="menu" element={<AdminMenuPage />} />
                    <Route path="categories" element={<AdminCategoriesPage />} />
                    <Route path="tables" element={<AdminTablesPage />} />
                    <Route path="analytics" element={<AdminAnalyticsPage />} />
                    <Route path="settings" element={<AdminSettingsPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AdminAuthProvider>
      </CartProvider>
    </ErrorBoundary>
  );
}

export default App;

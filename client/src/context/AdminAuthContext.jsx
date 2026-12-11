import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { adminApi } from '../services/adminApi';

const AdminAuthContext = createContext(null);

export const AdminAuthProvider = ({ children }) => {
  const [owner, setOwner] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshOwner = useCallback(async () => {
    try {
      const data = await adminApi.getMe();
      setOwner(data);
    } catch {
      setOwner(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshOwner();
  }, [refreshOwner]);

  const login = async (credentials) => {
    const res = await adminApi.login(credentials);
    if (res.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }
    setOwner(res.data.owner);
    return { requiresTwoFactor: false, owner: res.data.owner };
  };

  const logout = async () => {
    try {
      await adminApi.logout();
    } finally {
      setOwner(null);
    }
  };

  return (
    <AdminAuthContext.Provider value={{ owner, loading, login, logout, refreshOwner }}>
      {children}
    </AdminAuthContext.Provider>
  );
};

export const useAdminAuth = () => {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
};

export const ProtectedAdminRoute = () => {
  const { owner, loading } = useAdminAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-amber-800" />
      </div>
    );
  }

  if (!owner) {
    return <Navigate to="/admin/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
};

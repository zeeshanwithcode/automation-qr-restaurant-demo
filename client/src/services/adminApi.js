import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

let inMemoryCsrfToken = '';

const readCookie = (name) => {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
};

export const setAdminCsrfToken = (token) => {
  if (token) inMemoryCsrfToken = token;
};

export const adminClient = axios.create({
  baseURL: `${API_BASE_URL}/admin`,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

adminClient.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (!['get', 'head', 'options'].includes(method)) {
    const csrf = readCookie('demo_admin_csrf') || inMemoryCsrfToken;
    if (csrf) {
      config.headers['X-CSRF-Token'] = csrf;
    }
  }
  return config;
});

export const adminApi = {
  // Auth
  getMe: async () => {
    const { data } = await adminClient.get('/auth/me');
    if (data?.data?.csrfToken) setAdminCsrfToken(data.data.csrfToken);
    return data.data.owner;
  },
  login: async (payload) => {
    const { data } = await adminClient.post('/auth/login', payload);
    if (data?.data?.csrfToken) setAdminCsrfToken(data.data.csrfToken);
    return data;
  },
  logout: async () => {
    const { data } = await adminClient.post('/auth/logout');
    inMemoryCsrfToken = '';
    return data;
  },
  forgotPassword: async (email) => {
    const { data } = await adminClient.post('/auth/forgot-password', { email });
    return data;
  },
  resetPassword: async (payload) => {
    const { data } = await adminClient.post('/auth/reset-password', payload);
    return data;
  },
  changePassword: async (payload) => {
    const { data } = await adminClient.post('/auth/change-password', payload);
    return data;
  },
  setupTwoFactor: async () => {
    const { data } = await adminClient.post('/auth/2fa/setup');
    return data.data;
  },
  enableTwoFactor: async (code) => {
    const { data } = await adminClient.post('/auth/2fa/enable', { code });
    return data;
  },
  disableTwoFactor: async (code) => {
    const { data } = await adminClient.post('/auth/2fa/disable', { code });
    return data;
  },
  getSessions: async () => {
    const { data } = await adminClient.get('/auth/sessions');
    return data.data;
  },
  revokeOtherSessions: async () => {
    const { data } = await adminClient.post('/auth/sessions/revoke-others');
    return data;
  },

  // Dashboard
  getDashboardOverview: async () => {
    const { data } = await adminClient.get('/dashboard/overview');
    return data.data;
  },
  getRecentOrders: async () => {
    const { data } = await adminClient.get('/dashboard/recent-orders');
    return data.data;
  },

  // Orders
  getOrders: async (params) => {
    const { data } = await adminClient.get('/orders', { params });
    return data;
  },
  getOrderDetail: async (id) => {
    const { data } = await adminClient.get(`/orders/${id}`);
    return data.data;
  },
  updateOrderStatus: async (id, orderStatus) => {
    const { data } = await adminClient.patch(`/orders/${id}/status`, { orderStatus });
    return data.data;
  },

  // Menu
  getMenuItems: async (params) => {
    const { data } = await adminClient.get('/menu', { params });
    return data.data;
  },
  createMenuItem: async (payload) => {
    const { data } = await adminClient.post('/menu', payload);
    return data.data;
  },
  updateMenuItem: async (id, payload) => {
    const { data } = await adminClient.patch(`/menu/${id}`, payload);
    return data.data;
  },
  deleteMenuItem: async (id) => {
    const { data } = await adminClient.delete(`/menu/${id}`);
    return data;
  },

  // Categories
  getCategories: async () => {
    const { data } = await adminClient.get('/categories');
    return data.data;
  },
  createCategory: async (payload) => {
    const { data } = await adminClient.post('/categories', payload);
    return data.data;
  },
  updateCategory: async (id, payload) => {
    const { data } = await adminClient.patch(`/categories/${id}`, payload);
    return data.data;
  },
  deleteCategory: async (id) => {
    const { data } = await adminClient.delete(`/categories/${id}`);
    return data;
  },

  // Tables
  getTables: async (params) => {
    const { data } = await adminClient.get('/tables', { params });
    return data.data;
  },
  createTable: async (payload) => {
    const { data } = await adminClient.post('/tables', payload);
    return data.data;
  },
  updateTable: async (id, payload) => {
    const { data } = await adminClient.patch(`/tables/${id}`, payload);
    return data.data;
  },
  deleteTable: async (id) => {
    const { data } = await adminClient.delete(`/tables/${id}`);
    return data;
  },
  getTableQrPngUrl: (id) => `${API_BASE_URL}/admin/tables/${id}/qr`,
  getAllTableQrsZipUrl: () => `${API_BASE_URL}/admin/tables/qr-bundle`,

  // Analytics
  getAnalyticsOverview: async (params) => {
    const { data } = await adminClient.get('/analytics/overview', { params });
    return data.data;
  },
  getDailyAnalytics: async (params) => {
    const { data } = await adminClient.get('/analytics/daily', { params });
    return data.data;
  },
  getWeeklyAnalytics: async (params) => {
    const { data } = await adminClient.get('/analytics/weekly', { params });
    return data.data;
  },
  getTopSellingAnalytics: async (params) => {
    const { data } = await adminClient.get('/analytics/top-selling', { params });
    return data.data;
  },
  getCategoryAnalytics: async (params) => {
    const { data } = await adminClient.get('/analytics/categories', { params });
    return data.data;
  },
  getWeeklyComparison: async () => {
    const { data } = await adminClient.get('/analytics/comparison');
    return data.data;
  },

  // Settings & Kitchen Devices
  getSettings: async () => {
    const { data } = await adminClient.get('/settings');
    return data.data;
  },
  updateSettings: async (payload) => {
    const { data } = await adminClient.patch('/settings', payload);
    return data.data;
  },
  getKitchenDevices: async () => {
    const { data } = await adminClient.get('/settings/kitchen-devices');
    return data.data;
  },
  createKitchenPairingCode: async (deviceName) => {
    const { data } = await adminClient.post('/settings/kitchen-devices', { deviceName });
    return data.data;
  },
  revokeKitchenDevice: async (id) => {
    const { data } = await adminClient.delete(`/settings/kitchen-devices/${id}`);
    return data;
  },

  // Payments & Table Sessions
  getPayments: async (params = {}) => {
    const { data } = await adminClient.get('/payments', { params });
    return data;
  },
  getWebhookEvents: async () => {
    const { data } = await adminClient.get('/payments/webhooks');
    return data.data;
  },
  refundPayment: async (id, payload) => {
    const { data } = await adminClient.post(`/payments/${id}/refund`, payload);
    return data.data;
  },
  reconcilePayment: async (id) => {
    const { data } = await adminClient.post(`/payments/${id}/reconcile`);
    return data.data;
  },
  getTableSessions: async () => {
    const { data } = await adminClient.get('/table-sessions');
    return data.data;
  },
  closeTableSession: async (id) => {
    const { data } = await adminClient.post(`/table-sessions/${id}/close`);
    return data.data;
  },
  getSystemHealth: async () => {
    const { data } = await adminClient.get('/system-health');
    return data.data;
  },
};

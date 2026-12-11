import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const extractApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (error?.code === 'ECONNABORTED') {
    return 'Request timed out. Please check your connection and retry.';
  }
  if (!error?.response) {
    return 'Unable to reach the restaurant server. Please ensure the backend service is running.';
  }
  return fallback;
};

export const restaurantApi = {
  getRestaurantInfo: async () => {
    const { data } = await apiClient.get('/restaurant');
    return data.data;
  },
  validateTable: async (token, sessionToken = null) => {
    const { data } = await apiClient.get(`/tables/validate/${encodeURIComponent(token)}`, {
      params: sessionToken ? { sessionToken } : undefined,
    });
    return data.data;
  },
  getCategories: async () => {
    const { data } = await apiClient.get('/menu/categories');
    return data.data;
  },
  getMenuItems: async (params = {}) => {
    const { data } = await apiClient.get('/menu/items', { params });
    return data.data;
  },
  createOrder: async (payload) => {
    const { data } = await apiClient.post('/orders', payload);
    return data.data;
  },
  getOrderByNumber: async (orderNumber) => {
    const { data } = await apiClient.get(`/orders/number/${encodeURIComponent(orderNumber)}`);
    return data.data;
  },
  getOrderById: async (orderId) => {
    const { data } = await apiClient.get(`/orders/${encodeURIComponent(orderId)}`);
    return data.data;
  },
  getPaymentConfig: async () => {
    const { data } = await apiClient.get('/payments/config');
    return data.data;
  },
  getSessionBill: async (sessionToken) => {
    const { data } = await apiClient.get(`/payments/session-bill/${encodeURIComponent(sessionToken)}`);
    return data.data;
  },
  createPaymentOrder: async (payload) => {
    const { data } = await apiClient.post('/payments/create-order', payload);
    return data.data;
  },
  verifyPayment: async (payload) => {
    const { data } = await apiClient.post('/payments/verify', payload);
    return data.data;
  },
  cancelPayment: async (payload) => {
    const { data } = await apiClient.post('/payments/cancel', payload);
    return data.data;
  },
  simulateMockPayment: async (payload) => {
    const { data } = await apiClient.post('/payments/mock/simulate', payload);
    return data.data;
  },
  createDynamicPaymentQr: async (payload) => {
    const { data } = await apiClient.post('/payments/create-qr', payload);
    return data.data;
  },
};

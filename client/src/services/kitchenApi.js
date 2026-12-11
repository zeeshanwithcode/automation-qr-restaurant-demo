import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const KITCHEN_TOKEN_KEY = 'demo_kitchen_device_token_v1';

export const getStoredKitchenToken = () => {
  try {
    return localStorage.getItem(KITCHEN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setStoredKitchenToken = (token) => {
  try {
    if (token) localStorage.setItem(KITCHEN_TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
};

export const kitchenClient = axios.create({
  baseURL: `${API_BASE_URL}/kitchen`,
  timeout: 12000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

kitchenClient.interceptors.request.use((config) => {
  const token = getStoredKitchenToken();
  if (token) {
    config.headers['X-Kitchen-Token'] = token;
  }
  return config;
});

export const kitchenApi = {
  getAuthStatus: async () => {
    const { data } = await kitchenClient.get('/auth-status');
    return data.data;
  },
  pairDevice: async (pairingCode) => {
    const { data } = await kitchenClient.post('/pair', { pairingCode });
    if (data?.data?.kitchenToken) {
      setStoredKitchenToken(data.data.kitchenToken);
    }
    return data.data;
  },
  getOrders: async () => {
    const { data } = await kitchenClient.get('/orders');
    return data.data;
  },
  advanceStatus: async (orderId, orderStatus) => {
    const { data } = await kitchenClient.patch(`/orders/${orderId}/status`, { orderStatus });
    return data.data;
  },
};

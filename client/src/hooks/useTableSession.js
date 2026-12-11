import { useCallback, useEffect, useState } from 'react';
import { restaurantApi, extractApiErrorMessage } from '../services/api';
import { useCart } from '../context/CartContext';

const SESSION_KEY_PREFIX = 'demo_table_session_v1_';

const getStoredSessionToken = (tableToken) => {
  if (!tableToken) return null;
  try {
    return sessionStorage.getItem(`${SESSION_KEY_PREFIX}${tableToken}`);
  } catch {
    return null;
  }
};

const setStoredSessionToken = (tableToken, sessionToken) => {
  if (!tableToken || !sessionToken) return;
  try {
    sessionStorage.setItem(`${SESSION_KEY_PREFIX}${tableToken}`, sessionToken);
  } catch {
    // Ignore storage errors
  }
};

export const useTableSession = (tableToken) => {
  const { bindTableToken } = useCart();
  const [restaurant, setRestaurant] = useState(null);
  const [table, setTable] = useState(null);
  const [sessionToken, setSessionToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isInvalidTable, setIsInvalidTable] = useState(false);
  const [isSessionExpired, setIsSessionExpired] = useState(false);

  const loadSession = useCallback(async () => {
    if (!tableToken) {
      setIsInvalidTable(true);
      setError('Invalid or inactive table. Please contact restaurant staff.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setIsInvalidTable(false);
    setIsSessionExpired(false);

    const existingSessionToken = getStoredSessionToken(tableToken);

    try {
      const [restaurantData, tableData] = await Promise.all([
        restaurantApi.getRestaurantInfo(),
        restaurantApi.validateTable(tableToken, existingSessionToken),
      ]);
      setRestaurant(restaurantData);
      setTable(tableData);
      if (tableData.sessionToken) {
        setSessionToken(tableData.sessionToken);
        setStoredSessionToken(tableToken, tableData.sessionToken);
      }
      bindTableToken(tableToken);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401) {
        setIsSessionExpired(true);
        setError(
          err?.response?.data?.message ||
            'Your session has expired after payment. Please scan the table QR code again.'
        );
      } else if (status === 400 || status === 403 || status === 404) {
        setIsInvalidTable(true);
        setError('Invalid or inactive table. Please contact restaurant staff.');
      } else {
        setError(extractApiErrorMessage(err, 'Unable to validate your table. Please try again.'));
      }
    } finally {
      setLoading(false);
    }
  }, [tableToken, bindTableToken]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  return {
    restaurant,
    table,
    sessionToken,
    loading,
    error,
    isInvalidTable,
    isSessionExpired,
    retry: loadSession,
  };
};

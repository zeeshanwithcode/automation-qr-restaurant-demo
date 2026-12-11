import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);

const STORAGE_PREFIX = 'demo_restaurant_cart_v1_';

const readStoredCart = (tableToken) => {
  if (!tableToken) return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tableToken}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }) => {
  const [activeTableToken, setActiveTableToken] = useState(null);
  const [items, setItems] = useState([]);

  // Load cart when tableToken changes
  useEffect(() => {
    if (!activeTableToken) {
      setItems([]);
      return;
    }
    setItems(readStoredCart(activeTableToken));
  }, [activeTableToken]);

  // Persist cart to localStorage on every change
  useEffect(() => {
    if (!activeTableToken) return;
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${activeTableToken}`, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [activeTableToken, items]);

  const bindTableToken = useCallback((token) => {
    if (!token) return;
    setActiveTableToken((prev) => (token !== prev ? token : prev));
  }, []);

  const addItem = (menuItem, quantity = 1, specialInstructions = '') => {
    if (!menuItem?.isAvailable) return;

    setItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.menuItemId === menuItem.id);
      if (existingIndex >= 0) {
        const updated = [...prev];
        const nextQty = Math.min(20, updated[existingIndex].quantity + quantity);
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: nextQty,
          specialInstructions: specialInstructions || updated[existingIndex].specialInstructions,
        };
        return updated;
      }
      return [
        ...prev,
        {
          menuItemId: menuItem.id,
          name: menuItem.name,
          pricePaise: menuItem.pricePaise,
          dietaryType: menuItem.dietaryType,
          imageUrl: menuItem.imageUrl,
          quantity: Math.min(20, Math.max(1, quantity)),
          specialInstructions: specialInstructions || '',
        },
      ];
    });
  };

  const updateQuantity = (menuItemId, delta) => {
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.menuItemId !== menuItemId) return item;
          const nextQty = item.quantity + delta;
          return nextQty <= 0 ? null : { ...item, quantity: Math.min(20, nextQty) };
        })
        .filter(Boolean)
    );
  };

  const updateItemInstructions = (menuItemId, specialInstructions) => {
    setItems((prev) =>
      prev.map((item) =>
        item.menuItemId === menuItemId ? { ...item, specialInstructions } : item
      )
    );
  };

  const removeItem = (menuItemId) => {
    setItems((prev) => prev.filter((item) => item.menuItemId !== menuItemId));
  };

  const clearCart = () => {
    setItems([]);
    if (activeTableToken) {
      try {
        localStorage.removeItem(`${STORAGE_PREFIX}${activeTableToken}`);
      } catch {
        // Ignore
      }
    }
  };

  const summary = useMemo(() => {
    const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalPaise = items.reduce((sum, item) => sum + item.pricePaise * item.quantity, 0);
    return {
      totalCount,
      subtotalPaise,
      totalPaise: subtotalPaise,
    };
  }, [items]);

  const getItemQuantity = (menuItemId) => {
    const found = items.find((i) => i.menuItemId === menuItemId);
    return found ? found.quantity : 0;
  };

  const value = {
    activeTableToken,
    bindTableToken,
    items,
    summary,
    addItem,
    updateQuantity,
    updateItemInstructions,
    removeItem,
    clearCart,
    getItemQuantity,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
};

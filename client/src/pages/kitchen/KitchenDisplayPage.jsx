import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, ChefHat, RefreshCw, ShieldAlert, UtensilsCrossed } from 'lucide-react';
import { getStoredKitchenToken, kitchenApi } from '../../services/kitchenApi';
import { createSocketConnection } from '../../services/socket';
import { extractApiErrorMessage } from '../../services/api';
import { DietaryBadge } from '../../components/common/DietaryBadge';
import { formatDateTime } from '../../utils/formatters';

const NEXT_STATUS_ACTION = {
  new: { next: 'accepted', label: 'ACCEPT ORDER', btnClass: 'bg-[#3E2723] hover:bg-amber-950 text-white' },
  accepted: { next: 'preparing', label: 'START PREPARING', btnClass: 'bg-amber-700 hover:bg-amber-800 text-white' },
  preparing: { next: 'ready', label: 'MARK READY', btnClass: 'bg-emerald-700 hover:bg-emerald-800 text-white' },
  ready: { next: 'served', label: 'MARK SERVED', btnClass: 'bg-stone-800 hover:bg-stone-900 text-white' },
};

const playNotificationChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio errors when autoplay blocked
  }
};

export const KitchenDisplayPage = () => {
  const [authorized, setAuthorized] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [deviceInfo, setDeviceInfo] = useState(null);
  const [pairingCode, setPairingCode] = useState('');
  const [pairingError, setPairingError] = useState('');
  const [pairingSubmitting, setPairingSubmitting] = useState(false);

  const [activeOrders, setActiveOrders] = useState([]);
  const [recentlyServed, setRecentlyServed] = useState([]);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [newOrderFlashIds, setNewOrderFlashIds] = useState(new Set());

  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const fetchOrders = useCallback(async () => {
    try {
      const data = await kitchenApi.getOrders();
      setActiveOrders(data.activeOrders || []);
      setRecentlyServed(data.recentlyServed || []);
    } catch (err) {
      if (err?.response?.status === 401) {
        setAuthorized(false);
      }
    }
  }, []);

  const checkAuthorization = useCallback(async () => {
    setAuthChecking(true);
    try {
      const status = await kitchenApi.getAuthStatus();
      setAuthorized(true);
      setDeviceInfo(status);
      await fetchOrders();
    } catch {
      setAuthorized(false);
    } finally {
      setAuthChecking(false);
    }
  }, [fetchOrders]);

  useEffect(() => {
    checkAuthorization();
  }, [checkAuthorization]);

  // Socket.IO connection when authorized
  useEffect(() => {
    if (!authorized) return undefined;

    const socket = createSocketConnection({ kitchenToken: getStoredKitchenToken() });

    const subscribe = () => {
      socket.emit('kitchen:subscribe', {}, (ack) => {
        if (ack?.success) {
          setConnected(true);
        }
      });
    };

    socket.on('connect', () => {
      subscribe();
      fetchOrders(); // Always reconcile state on connect/reconnect
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('order:new', (order) => {
      setActiveOrders((prev) => {
        if (prev.some((o) => o.id === order.id)) return prev;
        if (!mutedRef.current) playNotificationChime();
        setNewOrderFlashIds((ids) => new Set(ids).add(order.id));
        setTimeout(() => {
          setNewOrderFlashIds((ids) => {
            const next = new Set(ids);
            next.delete(order.id);
            return next;
          });
        }, 5000);
        return [...prev, order];
      });
    });

    socket.on('order:updated', (updated) => {
      if (updated.orderStatus === 'served') {
        setActiveOrders((prev) => prev.filter((o) => o.id !== updated.id));
        setRecentlyServed((prev) => {
          const filtered = prev.filter((o) => o.id !== updated.id);
          return [updated, ...filtered].slice(0, 12);
        });
      } else if (updated.orderStatus === 'cancelled') {
        setActiveOrders((prev) => prev.filter((o) => o.id !== updated.id));
      } else {
        setActiveOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          if (!exists) return [...prev, updated];
          return prev.map((o) => (o.id === updated.id ? updated : o));
        });
      }
    });

    return () => {
      socket.emit('kitchen:unsubscribe');
      socket.disconnect();
    };
  }, [authorized, fetchOrders]);

  const handlePairSubmit = async (e) => {
    e.preventDefault();
    setPairingSubmitting(true);
    setPairingError('');
    try {
      await kitchenApi.pairDevice(pairingCode.trim());
      await checkAuthorization();
    } catch (err) {
      setPairingError(extractApiErrorMessage(err, 'Invalid or expired pairing code.'));
    } finally {
      setPairingSubmitting(false);
    }
  };

  const handleAdvanceStatus = async (order) => {
    const action = NEXT_STATUS_ACTION[order.orderStatus];
    if (!action || updatingId === order.id) return;

    setUpdatingId(order.id);
    try {
      await kitchenApi.advanceStatus(order.id, action.next);
      await fetchOrders();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not update order status.'));
    } finally {
      setUpdatingId(null);
    }
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-stone-300 border-t-amber-900" />
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-900">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-stone-900">
            Authorize Kitchen Display
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Enter the 6-character pairing code generated by the Cafe Owner in Admin Settings, or log in as Owner on this device.
          </p>

          <form onSubmit={handlePairSubmit} className="mt-6 space-y-4 text-left">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500">
                Pairing Code
              </label>
              <input
                type="text"
                required
                maxLength={8}
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                placeholder="e.g. A1B2C3"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 py-3 text-center font-mono text-lg font-bold tracking-widest text-stone-900 uppercase focus:border-amber-800 focus:bg-white focus:outline-none"
              />
            </div>

            {pairingError && (
              <p className="text-xs font-medium text-red-700">{pairingError}</p>
            )}

            <button
              type="submit"
              disabled={pairingSubmitting}
              className="w-full rounded-xl bg-[#3E2723] py-3 text-sm font-semibold text-white hover:bg-amber-950 disabled:bg-stone-400"
            >
              {pairingSubmitting ? 'Authorizing...' : 'Pair Kitchen Display'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const newOrders = activeOrders.filter((o) => o.orderStatus === 'new');
  const preparingOrders = activeOrders.filter((o) =>
    ['accepted', 'preparing'].includes(o.orderStatus)
  );
  const readyOrders = activeOrders.filter((o) => o.orderStatus === 'ready');

  const renderTicket = (order) => {
    const action = NEXT_STATUS_ACTION[order.orderStatus];
    const isFlashing = newOrderFlashIds.has(order.id);

    return (
      <article
        key={order.id}
        className={`rounded-2xl border bg-white p-4 shadow-xs transition ${
          isFlashing ? 'border-amber-600 ring-2 ring-amber-300' : 'border-stone-200'
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
          <div>
            <span className="inline-block rounded-lg bg-[#3E2723] px-3 py-1 text-base font-bold tracking-wide text-white">
              TABLE {order.tableNumber}
            </span>
            <p className="mt-1.5 text-sm font-bold text-stone-900">{order.orderNumber}</p>
          </div>
          <div className="text-right">
            <span className="inline-block rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-bold uppercase text-stone-700">
              {order.orderStatus}
            </span>
            <p className="mt-1 text-[11px] text-stone-500">{formatDateTime(order.createdAt)}</p>
          </div>
        </div>

        <ul className="mt-3 space-y-2">
          {order.items.map((item, idx) => (
            <li key={idx} className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <span className="mt-1">
                  <DietaryBadge type={item.dietaryType} />
                </span>
                <div>
                  <p className="text-base font-semibold leading-snug text-stone-900">
                    {item.name}
                  </p>
                  {item.specialInstructions && (
                    <p className="text-xs font-medium text-amber-900">
                      Note: {item.specialInstructions}
                    </p>
                  )}
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-amber-50 px-2.5 py-1 text-base font-bold text-amber-950">
                × {item.quantity}
              </span>
            </li>
          ))}
        </ul>

        {order.specialInstructions && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-950">
            Kitchen Note: {order.specialInstructions}
          </div>
        )}

        {action && (
          <button
            type="button"
            disabled={updatingId === order.id}
            onClick={() => handleAdvanceStatus(order)}
            className={`mt-4 w-full rounded-xl py-2.5 text-sm font-bold tracking-wide transition disabled:opacity-50 ${action.btnClass}`}
          >
            {updatingId === order.id ? 'Updating...' : action.label}
          </button>
        )}
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3E2723] text-amber-100">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-stone-900">
              Kitchen Display System
            </h1>
            <p className="text-xs text-stone-500">
              {deviceInfo?.deviceName} ·{' '}
              <span className={connected ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                {connected ? 'Live Connected' : 'Reconnecting...'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            {muted ? <BellOff className="h-4 w-4 text-stone-500" /> : <Bell className="h-4 w-4 text-amber-800" />}
            {muted ? 'Muted' : 'Sound On'}
          </button>
          <button
            type="button"
            onClick={fetchOrders}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 p-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Column 1: NEW ORDERS */}
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-amber-100/80 px-4 py-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-amber-950">
              New Orders
            </h2>
            <span className="rounded-full bg-amber-900 px-2.5 py-0.5 text-xs font-bold text-white">
              {newOrders.length}
            </span>
          </div>
          <div className="space-y-3">
            {newOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-xs text-stone-500">
                No new orders waiting
              </div>
            ) : (
              newOrders.map(renderTicket)
            )}
          </div>
        </section>

        {/* Column 2: PREPARING */}
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-orange-100/80 px-4 py-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-orange-950">
              Preparing
            </h2>
            <span className="rounded-full bg-orange-800 px-2.5 py-0.5 text-xs font-bold text-white">
              {preparingOrders.length}
            </span>
          </div>
          <div className="space-y-3">
            {preparingOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-xs text-stone-500">
                No orders in preparation
              </div>
            ) : (
              preparingOrders.map(renderTicket)
            )}
          </div>
        </section>

        {/* Column 3: READY */}
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-emerald-100/80 px-4 py-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-950">
              Ready to Serve
            </h2>
            <span className="rounded-full bg-emerald-800 px-2.5 py-0.5 text-xs font-bold text-white">
              {readyOrders.length}
            </span>
          </div>
          <div className="space-y-3">
            {readyOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-xs text-stone-500">
                No orders ready
              </div>
            ) : (
              readyOrders.map(renderTicket)
            )}
          </div>
        </section>

        {/* Column 4: RECENTLY SERVED */}
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-stone-200/80 px-4 py-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-800">
              Recently Served
            </h2>
            <span className="rounded-full bg-stone-700 px-2.5 py-0.5 text-xs font-bold text-white">
              {recentlyServed.length}
            </span>
          </div>
          <div className="space-y-2.5">
            {recentlyServed.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-xs text-stone-500">
                No recently served orders
              </div>
            ) : (
              recentlyServed.map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-stone-200 bg-white/80 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-stone-800">
                    <span>TABLE {order.tableNumber}</span>
                    <span>{order.orderNumber}</span>
                  </div>
                  <p className="mt-1 text-stone-500">
                    {order.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
};

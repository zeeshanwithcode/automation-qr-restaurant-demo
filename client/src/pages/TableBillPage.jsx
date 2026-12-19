import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard, QrCode, RefreshCw } from 'lucide-react';
import { useTableSession } from '../hooks/useTableSession';
import { extractApiErrorMessage, restaurantApi } from '../services/api';
import { createSocketConnection } from '../services/socket';
import { Header } from '../components/common/Header';
import { CafeAmbientBackground } from '../components/common/CafeAmbientBackground';
import { ErrorScreen, LoadingScreen } from '../components/common/StateMessage';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/admin/AdminBadges';
import { formatDateTime, formatInrFromPaise } from '../utils/formatters';

export const TableBillPage = () => {
  const { tableToken } = useParams();
  const { restaurant, table, sessionToken, loading, error, isInvalidTable, isSessionExpired, retry } =
    useTableSession(tableToken);

  const [paymentConfig, setPaymentConfig] = useState(null);
  const [billData, setBillData] = useState(null);
  const [billLoading, setBillLoading] = useState(true);
  const [billError, setBillError] = useState('');

  const [partialInr, setPartialInr] = useState('');
  const [paying, setPaying] = useState(false);
  const [pendingMockOrder, setPendingMockOrder] = useState(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [qrResult, setQrResult] = useState(null);

  const clientReqIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const resetReqId = () => {
    clientReqIdRef.current =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const hasLoadedRef = useRef(false);

  const loadBill = useCallback(async () => {
    if (!sessionToken) return;
    setBillLoading((prev) => (hasLoadedRef.current ? false : prev));
    setBillError('');
    try {
      const [cfg, data] = await Promise.all([
        restaurantApi.getPaymentConfig(),
        restaurantApi.getSessionBill(sessionToken),
      ]);
      setPaymentConfig(cfg);
      setBillData(data);
      hasLoadedRef.current = true;
    } catch (err) {
      setBillError(extractApiErrorMessage(err, 'Unable to load table bill.'));
    } finally {
      setBillLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    if (sessionToken) {
      loadBill();
    }
  }, [sessionToken, loadBill]);

  useEffect(() => {
    if (!sessionToken) return undefined;
    const socket = createSocketConnection();

    socket.on('connect', () => {
      socket.emit('customer:subscribe-session', { sessionToken });
      loadBill();
    });

    socket.on('payment:updated', () => loadBill());
    socket.on('table:session-updated', () => loadBill());

    return () => {
      socket.disconnect();
    };
  }, [sessionToken, loadBill]);

  const resolveChargeAmountPaise = (outstanding) => {
    if (!partialInr.trim()) return outstanding;
    const parsed = Math.round(Number(partialInr) * 100);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > outstanding) {
      return null;
    }
    return parsed;
  };

  const handleStartPayment = async () => {
    if (!sessionToken || paying) return;
    const outstanding = billData?.session?.outstandingBalancePaise || 0;
    const chargePaise = resolveChargeAmountPaise(outstanding);
    if (!chargePaise) {
      setPaymentError(`Enter a valid amount between ₹1 and ${formatInrFromPaise(outstanding)}.`);
      return;
    }

    setPaying(true);
    setPaymentError('');
    setPaymentMessage('');

    try {
      const orderPayload = await restaurantApi.createPaymentOrder({
        sessionToken,
        amountPaise: chargePaise,
        clientRequestId: clientReqIdRef.current,
      });

      // Mock Mode (allowed in dev or hosted DEMO_MODE=true, clearly labelled DEMO PAYMENT)
      if (orderPayload.isMock) {
        if (!import.meta.env.DEV && !paymentConfig?.demoMode) {
          setPaymentError('Demo mock payments are disabled in production builds.');
          setPaying(false);
          return;
        }
        setPendingMockOrder(orderPayload);
        setPaying(false);
        return;
      }

      if (!window.Razorpay) {
        setPaymentError('Razorpay Checkout script failed to load. Please refresh and try again.');
        setPaying(false);
        return;
      }

      const options = {
        key: orderPayload.keyId,
        amount: orderPayload.amountPaise,
        currency: orderPayload.currency,
        name: restaurant?.name || 'Demo Cafe',
        description: `Table ${orderPayload.tableNumber} Combined Bill`,
        order_id: orderPayload.razorpayOrderId,
        handler: async (response) => {
          try {
            const verified = await restaurantApi.verifyPayment({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setPaymentMessage(
              `Payment verified (${verified.paymentId}). Status: ${verified.paymentStatus}`
            );
            setPartialInr('');
            resetReqId();
            await loadBill();
          } catch (err) {
            setPaymentError(extractApiErrorMessage(err, 'Payment verification failed.'));
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: async () => {
            await restaurantApi
              .cancelPayment({ sessionToken, paymentId: orderPayload.paymentId })
              .catch(() => {});
            resetReqId();
            setPaying(false);
            setPaymentError('Payment window closed. Your balance remains unpaid.');
          },
        },
        theme: { color: '#3E2723' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        resetReqId();
        setPaying(false);
        setPaymentError(resp?.error?.description || 'Payment failed. Please try again.');
      });
      rzp.open();
    } catch (err) {
      setPaymentError(extractApiErrorMessage(err, 'Unable to start payment.'));
      setPaying(false);
    }
  };

  const handleSimulateMockOutcome = async (outcome) => {
    if (!pendingMockOrder || !sessionToken) return;
    setPaying(true);
    setPaymentError('');
    setPaymentMessage('');
    try {
      const res = await restaurantApi.simulateMockPayment({
        sessionToken,
        paymentId: pendingMockOrder.paymentId,
        outcome,
      });
      setPendingMockOrder(null);
      resetReqId();
      if (outcome === 'success') {
        setPaymentMessage(`DEMO PAYMENT — Settled ${res.paymentId} (NO REAL MONEY).`);
        setPartialInr('');
      } else if (outcome === 'failed') {
        setPaymentError('DEMO PAYMENT — Simulated payment failure. You can retry.');
      } else {
        setPaymentError('DEMO PAYMENT — Checkout cancelled.');
      }
      await loadBill();
    } catch (err) {
      setPaymentError(extractApiErrorMessage(err, 'Simulation failed.'));
    } finally {
      setPaying(false);
    }
  };

  const handleRequestDynamicQr = async () => {
    if (!sessionToken) return;
    const outstanding = billData?.session?.outstandingBalancePaise || 0;
    const chargePaise = resolveChargeAmountPaise(outstanding);
    if (!chargePaise) {
      setPaymentError(`Enter a valid amount between ₹1 and ${formatInrFromPaise(outstanding)}.`);
      return;
    }

    setPaymentError('');
    setQrResult(null);
    try {
      const res = await restaurantApi.createDynamicPaymentQr({
        sessionToken,
        amountPaise: chargePaise,
      });
      setQrResult(res);
    } catch (err) {
      setPaymentError(extractApiErrorMessage(err, 'Unable to generate payment QR.'));
    }
  };

  if (loading) return <LoadingScreen message="Loading table session..." />;
  if (error) {
    return (
      <ErrorScreen
        title="Service Unavailable"
        message={error}
        onRetry={retry}
        isInvalidTable={isInvalidTable}
        isSessionExpired={isSessionExpired}
      />
    );
  }

  const session = billData?.session;
  const orders = billData?.orders || [];
  const payments = billData?.payments || [];
  const outstanding = session?.outstandingBalancePaise || 0;

  return (
    <div className="cafe-canvas relative min-h-screen overflow-x-hidden pb-12">
      <CafeAmbientBackground />
      <Header restaurant={restaurant} table={table} tableToken={tableToken} />

      <main className="relative z-10 mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        <div className="flex items-center justify-between">
          <Link
            to={`/menu/${tableToken}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-700 hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Menu
          </Link>
          <button
            type="button"
            onClick={loadBill}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Bill
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-stone-900">
            Table {table.tableNumber} — Combined Bill
          </h2>
          {paymentConfig?.isMock && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
              DEMO PAYMENT — NO REAL MONEY
            </span>
          )}
        </div>

        {billLoading ? (
          <LoadingScreen message="Calculating combined table bill..." />
        ) : billError ? (
          <ErrorScreen title="Bill Unavailable" message={billError} onRetry={loadBill} />
        ) : (
          <div className="mt-5 space-y-5">
            {/* Summary Card */}
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Session Status
                </span>
                <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-3 py-0.5 text-xs font-bold text-stone-800">
                  {session?.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-stone-100 pt-3 text-center">
                <div>
                  <p className="text-xs text-stone-500">Total Ordered</p>
                  <p className="mt-0.5 text-base font-bold text-stone-900">
                    {formatInrFromPaise(session?.totalOrderAmountPaise || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Paid</p>
                  <p className="mt-0.5 text-base font-bold text-emerald-700">
                    {formatInrFromPaise(session?.amountPaidPaise || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-stone-500">Outstanding</p>
                  <p className="mt-0.5 text-base font-bold text-amber-900">
                    {formatInrFromPaise(outstanding)}
                  </p>
                </div>
              </div>
            </div>

            {paymentMessage && (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{paymentMessage}</span>
              </div>
            )}

            {paymentError && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{paymentError}</span>
              </div>
            )}

            {/* Payment Actions */}
            {outstanding > 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-500">
                    Amount to Pay (leave blank for full {formatInrFromPaise(outstanding)})
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={partialInr}
                    onChange={(e) => setPartialInr(e.target.value)}
                    placeholder={`Full balance: ${outstanding / 100}`}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                  />
                </div>

                {!pendingMockOrder ? (
                  <>
                    <button
                      type="button"
                      disabled={paying}
                      onClick={handleStartPayment}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#3E2723] py-3.5 text-base font-semibold text-white transition hover:bg-amber-950 disabled:bg-stone-400"
                    >
                      <CreditCard className="h-5 w-5" />
                      {paying
                        ? 'Creating Payment...'
                        : paymentConfig?.isMock
                          ? `Start Demo Payment (${
                              partialInr ? `₹${partialInr}` : formatInrFromPaise(outstanding)
                            })`
                          : `Pay ${
                              partialInr ? `₹${partialInr}` : formatInrFromPaise(outstanding)
                            } via Razorpay`}
                    </button>

                    <button
                      type="button"
                      onClick={handleRequestDynamicQr}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      <QrCode className="h-4 w-4" />
                      {paymentConfig?.isMock ? 'Generate Demo Mock QR' : 'Generate Dynamic UPI QR'}
                    </button>
                  </>
                ) : (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      DEMO PAYMENT — NO REAL MONEY ({pendingMockOrder.paymentId})
                    </p>
                    <p className="text-sm font-semibold text-stone-900">
                      Amount: {formatInrFromPaise(pendingMockOrder.amountPaise)}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        disabled={paying}
                        onClick={() => handleSimulateMockOutcome('success')}
                        className="rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        Simulate Success
                      </button>
                      <button
                        type="button"
                        disabled={paying}
                        onClick={() => handleSimulateMockOutcome('failed')}
                        className="rounded-xl bg-red-700 py-2 text-xs font-bold text-white hover:bg-red-800"
                      >
                        Simulate Failure
                      </button>
                      <button
                        type="button"
                        disabled={paying}
                        onClick={() => handleSimulateMockOutcome('cancelled')}
                        className="rounded-xl border border-stone-300 bg-white py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                      >
                        Cancel Checkout
                      </button>
                    </div>
                  </div>
                )}

                {qrResult && (
                  <div className="rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4 text-center">
                    {qrResult.supported && qrResult.qrImageUrl ? (
                      <>
                        {qrResult.isMock && (
                          <p className="mb-2 text-[11px] font-bold text-amber-900">
                            DEMO PAYMENT — NO REAL MONEY
                          </p>
                        )}
                        <img
                          src={qrResult.qrImageUrl}
                          alt="Payment QR"
                          className="mx-auto h-52 w-52 rounded-xl border border-stone-200 bg-white p-2"
                        />
                        <p className="mt-2 text-xs font-medium text-stone-600">
                          {qrResult.isMock
                            ? `Simulated QR (${qrResult.paymentId}) for ${formatInrFromPaise(qrResult.amountPaise)}`
                            : `Scan to pay ${formatInrFromPaise(qrResult.amountPaise)}`}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-stone-600">{qrResult.message}</p>
                    )}
                  </div>
                )}
              </div>
            ) : orders.length > 0 ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-semibold text-emerald-800">
                All orders in this table session are paid in full. Thank you!
              </div>
            ) : null}

            {/* Orders in Session */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Orders in This Session ({orders.length})
              </h3>
              {orders.length === 0 ? (
                <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
                  No orders placed in this table session yet.
                </div>
              ) : (
                orders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                      <div>
                        <Link
                          to={`/track/${encodeURIComponent(order.orderNumber)}`}
                          className="text-sm font-bold text-stone-900 hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        <p className="text-[11px] text-stone-500">{formatDateTime(order.createdAt)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <OrderStatusBadge status={order.orderStatus} />
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1 text-sm">
                      {order.items.map((i, idx) => (
                        <li key={idx} className="flex justify-between text-stone-700">
                          <span>
                            {i.name} × {i.quantity}
                          </span>
                          <span className="font-semibold">
                            {formatInrFromPaise(i.subtotalPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2.5 flex justify-between border-t border-stone-100 pt-2 text-sm font-bold text-stone-900">
                      <span>Order Total</span>
                      <span>{formatInrFromPaise(order.totalPaise)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {payments.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Payment Attempts ({payments.length})
                </h3>
                <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white px-4">
                  {payments.map((p) => (
                    <div key={p.paymentId} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <p className="font-semibold text-stone-900">
                          {p.paymentId}{' '}
                          {p.isMock && (
                            <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              DEMO
                            </span>
                          )}
                        </p>
                        <p className="text-stone-500">{formatDateTime(p.verifiedAt || p.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-stone-900">{formatInrFromPaise(p.amountPaise)}</p>
                        <p className="font-semibold text-stone-600">{p.paymentStatus}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

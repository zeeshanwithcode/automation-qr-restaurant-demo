import { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, Package, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { createSocketConnection } from '../../services/socket';
import { extractApiErrorMessage } from '../../services/api';
import { formatDateTime, formatInrFromPaise } from '../../utils/formatters';
import { PaymentStatusBadge } from '../../components/admin/AdminBadges';

export const AdminTablesPage = () => {
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [tableNumber, setTableNumber] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [qrPreviewTable, setQrPreviewTable] = useState(null);
  const [tableSessions, setTableSessions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentSummary, setPaymentSummary] = useState(null);
  const [gatewayConfig, setGatewayConfig] = useState(null);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');
  const [webhookEvents, setWebhookEvents] = useState([]);

  const loadTables = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tablesData, sessionsData, paymentsRes, webhooksData] = await Promise.all([
        adminApi.getTables({ search: search.trim() || undefined }),
        adminApi.getTableSessions(),
        adminApi.getPayments({ status: paymentStatusFilter }),
        adminApi.getWebhookEvents(),
      ]);
      setTables(tablesData);
      setTableSessions(sessionsData);
      setPayments(paymentsRes.data || []);
      setPaymentSummary(paymentsRes.summary || null);
      setGatewayConfig(paymentsRes.gatewayConfig || null);
      setWebhookEvents(webhooksData || []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load tables.'));
    } finally {
      setLoading(false);
    }
  }, [search, paymentStatusFilter]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('table:session-updated', () => loadTables());
    socket.on('payment:updated', () => loadTables());
    return () => socket.disconnect();
  }, [loadTables]);

  const handleCloseSession = async (session) => {
    if (!window.confirm(`Close settled session for Table ${session.tableNumber}?`)) return;
    try {
      await adminApi.closeTableSession(session.id);
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not close session.'));
    }
  };

  const handleRefundPayment = async (p) => {
    const refundable = p.amountPaise - (p.refundedAmountPaise || 0);
    const input = window.prompt(
      `Enter refund amount in INR (max ${refundable / 100}) for ${p.paymentId}:`,
      String(refundable / 100)
    );
    if (!input) return;
    const amountPaise = Math.round(Number(input) * 100);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0 || amountPaise > refundable) {
      alert('Invalid refund amount.');
      return;
    }
    const reason = window.prompt('Refund reason (optional):', 'Customer request') || '';
    try {
      await adminApi.refundPayment(p.id, { amountPaise, reason });
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Refund failed.'));
    }
  };

  const handleReconcilePayment = async (p) => {
    try {
      const res = await adminApi.reconcilePayment(p.id);
      alert(res.message);
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Reconciliation failed.'));
    }
  };

  const openCreate = () => {
    setEditing(null);
    setTableNumber(`T${String(tables.length + 1).padStart(2, '0')}`);
    setCapacity('4');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (t) => {
    setEditing(t);
    setTableNumber(t.tableNumber);
    setCapacity(String(t.capacity));
    setIsActive(t.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        tableNumber: tableNumber.trim().toUpperCase(),
        capacity: Number.parseInt(capacity, 10) || 4,
        isActive,
      };
      if (editing) {
        await adminApi.updateTable(editing.id, payload);
      } else {
        await adminApi.createTable(payload);
      }
      setModalOpen(false);
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Failed to save table.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (t) => {
    try {
      await adminApi.updateTable(t.id, { isActive: !t.isActive });
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Failed to update table status.'));
    }
  };

  const handleDelete = async (t) => {
    if (!window.confirm(`Delete table ${t.tableNumber}?`)) return;
    try {
      await adminApi.deleteTable(t.id);
      await loadTables();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not delete table.'));
    }
  };

  const handlePrintCard = (t) => {
    const win = window.open('', '_blank', 'width=420,height=520');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${t.tableNumber} QR Code</title>
          <style>
            body { font-family: system-ui, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; }
            .card { border: 2px solid #2C1810; border-radius: 20px; padding: 28px; text-align: center; width: 280px; }
            h2 { margin: 0 0 8px; font-size: 28px; }
            p { margin: 0 0 16px; color: #57534e; font-size: 13px; }
            img { width: 220px; height: 220px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>${t.tableNumber}</h2>
            <p>Scan to view menu &amp; order</p>
            <img src="${t.qrDataUrl}" alt="${t.tableNumber} QR" />
          </div>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900">Tables &amp; QR Codes</h1>
          <p className="text-sm text-stone-500">
            Manage dining tables and download permanent print-ready QR codes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={adminApi.getAllTableQrsZipUrl()}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 shadow-xs hover:bg-stone-50"
          >
            <Package className="h-4 w-4" />
            Download All QR (ZIP)
          </a>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-[#3E2723] px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-950"
          >
            <Plus className="h-4 w-4" />
            Add Table
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search table number (e.g. T01)..."
            className="w-full rounded-xl border border-stone-200 bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Tables Grid */}
      {loading ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-sm text-stone-500">
          Loading tables...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-white p-12 text-center text-sm text-red-700">
          {error}
        </div>
      ) : tables.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-sm text-stone-500">
          No tables found.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((t) => (
            <div
              key={t.id}
              className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-stone-900">{t.tableNumber}</h2>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(t)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        t.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-stone-200 bg-stone-100 text-stone-600'
                      }`}
                    >
                      {t.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    Capacity: {t.capacity} seats · Token: {t.hasPermanentToken ? 'Permanent' : 'Missing'}
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Created {formatDateTime(t.createdAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setQrPreviewTable(t)}
                  className="shrink-0 rounded-xl border border-stone-200 p-1.5 hover:border-amber-800"
                  title="Preview QR Code"
                >
                  <img src={t.qrDataUrl} alt={`${t.tableNumber} QR`} className="h-16 w-16" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                <div className="flex items-center gap-1.5">
                  <a
                    href={adminApi.getTableQrPngUrl(t.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    PNG
                  </a>
                  <button
                    type="button"
                    onClick={() => handlePrintCard(t)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                  <a
                    href={t.qrUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open
                  </a>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(t)}
                    className="rounded-lg p-1.5 text-stone-600 hover:bg-stone-100"
                    aria-label={`Edit ${t.tableNumber}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t)}
                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    aria-label={`Delete ${t.tableNumber}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Table Sessions & Combined Billing */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-stone-900">
          Table Sessions &amp; Combined Billing
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-100 bg-[#FAF8F5] font-semibold uppercase text-stone-500">
              <tr>
                <th className="px-3 py-2.5">Table</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Orders</th>
                <th className="px-3 py-2.5">Total</th>
                <th className="px-3 py-2.5">Paid</th>
                <th className="px-3 py-2.5">Outstanding</th>
                <th className="px-3 py-2.5">Started</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {tableSessions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-stone-500">
                    No table sessions recorded yet.
                  </td>
                </tr>
              ) : (
                tableSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2.5 font-bold text-stone-900">{s.tableNumber}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-semibold text-stone-800">
                        {s.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-stone-600">{s.orders.length} order(s)</td>
                    <td className="px-3 py-2.5 font-semibold">
                      {formatInrFromPaise(s.totalOrderAmountPaise)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-emerald-700">
                      {formatInrFromPaise(s.amountPaidPaise)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-amber-900">
                      {formatInrFromPaise(s.outstandingBalancePaise)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-stone-500">
                      {formatDateTime(s.startedAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      {s.outstandingBalancePaise === 0 && s.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => handleCloseSession(s)}
                          className="rounded-lg border border-stone-200 px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          Close
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment Gateway Configuration Status */}
      {gatewayConfig && (
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-stone-900">
              Payment Gateway Status
            </h2>
            <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-3 py-0.5 text-xs font-bold uppercase text-stone-800">
              Mode: {gatewayConfig.mode}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">API Keys</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {gatewayConfig.hasApiKeys ? 'Configured' : 'Missing'}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Webhook Secret</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {gatewayConfig.hasWebhookSecret ? 'Configured' : 'Missing'}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Dynamic UPI QR</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {gatewayConfig.qrEnabled ? 'Enabled' : 'Disabled'}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Collected / Refunded</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {formatInrFromPaise(paymentSummary?.collectedPaise || 0)} /{' '}
                {formatInrFromPaise(paymentSummary?.refundedPaise || 0)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Payment History */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900">Payment &amp; Refund History</h2>
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="PARTIALLY_REFUNDED">Partially Refunded</option>
            <option value="REFUNDED">Refunded</option>
          </select>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-100 bg-[#FAF8F5] font-semibold uppercase text-stone-500">
              <tr>
                <th className="px-3 py-2.5">Payment ID</th>
                <th className="px-3 py-2.5">Table</th>
                <th className="px-3 py-2.5">Mode</th>
                <th className="px-3 py-2.5">Provider IDs</th>
                <th className="px-3 py-2.5">Amount</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Time</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-stone-500">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2.5 font-semibold text-stone-900">{p.paymentId}</td>
                    <td className="px-3 py-2.5 font-medium">{p.tableNumber}</td>
                    <td className="px-3 py-2.5 uppercase font-semibold text-stone-600">
                      {p.isMock ? 'MOCK' : p.mode}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-stone-500">
                      {p.razorpayPaymentId || p.razorpayOrderId || p.razorpayQrId || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      {formatInrFromPaise(p.amountPaise)}
                      {p.refundedAmountPaise > 0 && (
                        <span className="block text-[10px] text-red-700">
                          Refunded: {formatInrFromPaise(p.refundedAmountPaise)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <PaymentStatusBadge status={p.paymentStatus.toLowerCase()} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-stone-500">
                      {formatDateTime(p.verifiedAt || p.createdAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-1.5">
                        {['PAID', 'CAPTURED', 'PARTIALLY_REFUNDED'].includes(p.paymentStatus) && (
                          <button
                            type="button"
                            onClick={() => handleRefundPayment(p)}
                            className="rounded-lg border border-stone-200 px-2 py-1 font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            Refund
                          </button>
                        )}
                        {p.paymentStatus === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleReconcilePayment(p)}
                            className="rounded-lg border border-stone-200 px-2 py-1 font-semibold text-amber-900 hover:bg-amber-50"
                          >
                            Reconcile
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Webhook Diagnostics */}
      {webhookEvents.length > 0 && (
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-stone-900">Webhook Event Diagnostics</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-100 bg-[#FAF8F5] font-semibold uppercase text-stone-500">
                <tr>
                  <th className="px-3 py-2">Event ID</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {webhookEvents.map((w) => (
                  <tr key={w.id}>
                    <td className="px-3 py-2 font-mono text-[11px]">{w.eventId}</td>
                    <td className="px-3 py-2 font-semibold">{w.event}</td>
                    <td className="px-3 py-2">{w.processingStatus}</td>
                    <td className="px-3 py-2 text-stone-500">{formatDateTime(w.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* QR Preview Modal */}
      {qrPreviewTable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          onClick={() => setQrPreviewTable(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-stone-900">Table {qrPreviewTable.tableNumber}</h2>
            <p className="mt-1 text-xs text-stone-500">Permanent Table QR Code</p>
            <img
              src={qrPreviewTable.qrDataUrl}
              alt={`${qrPreviewTable.tableNumber} QR`}
              className="mx-auto my-4 h-56 w-56 rounded-xl border border-stone-200 p-2"
            />
            <p className="break-all rounded-lg bg-[#FAF8F5] p-2 text-[11px] text-stone-500">
              {qrPreviewTable.qrUrl}
            </p>
            <div className="mt-4 flex gap-2">
              <a
                href={adminApi.getTableQrPngUrl(qrPreviewTable.id)}
                className="flex-1 rounded-xl bg-[#3E2723] py-2.5 text-sm font-semibold text-white"
              >
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => setQrPreviewTable(null)}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-stone-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Table Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-lg font-semibold text-stone-900">
                {editing ? `Edit ${editing.tableNumber}` : 'Add New Table'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-600">Table Number</label>
                <input
                  type="text"
                  required
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  placeholder="e.g. T06"
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm uppercase focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600">Seat Capacity</label>
                <input
                  type="number"
                  min="1"
                  max="30"
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300"
                />
                <span>Table is active for ordering</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#3E2723] px-5 py-2 text-sm font-semibold text-white"
                >
                  {saving ? 'Saving...' : 'Save Table'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

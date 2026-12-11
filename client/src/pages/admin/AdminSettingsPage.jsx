import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { extractApiErrorMessage } from '../../services/api';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { formatDateTime } from '../../utils/formatters';

export const AdminSettingsPage = () => {
  const { owner, refreshOwner } = useAdminAuth();
  const [restaurant, setRestaurant] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingInfo, setSavingInfo] = useState(false);

  // Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState('');

  // 2FA
  const [twoFactorSetup, setTwoFactorSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');

  // Kitchen Devices & System Health
  const [kitchenDevices, setKitchenDevices] = useState([]);
  const [newDeviceName, setNewDeviceName] = useState('Main Kitchen Display');
  const [issuedPairing, setIssuedPairing] = useState(null);
  const [systemHealth, setSystemHealth] = useState(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, sessionsRes, devicesRes, healthRes] = await Promise.all([
        adminApi.getSettings(),
        adminApi.getSessions(),
        adminApi.getKitchenDevices(),
        adminApi.getSystemHealth(),
      ]);
      setRestaurant(settingsRes.restaurant);
      setAuditLogs(settingsRes.auditLogs);
      setSessions(sessionsRes);
      setKitchenDevices(devicesRes);
      setSystemHealth(healthRes);
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Failed to load settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveRestaurant = async (e) => {
    e.preventDefault();
    setSavingInfo(true);
    try {
      await adminApi.updateSettings(restaurant);
      alert('Restaurant settings updated.');
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Failed to save settings.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMessage('');
    try {
      const res = await adminApi.changePassword({ currentPassword, newPassword });
      setPwMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
      await loadSettings();
    } catch (err) {
      setPwMessage(extractApiErrorMessage(err, 'Password change failed.'));
    }
  };

  const handleStart2FA = async () => {
    try {
      const data = await adminApi.setupTwoFactor();
      setTwoFactorSetup(data);
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not initialize 2FA.'));
    }
  };

  const handleEnable2FA = async (e) => {
    e.preventDefault();
    try {
      await adminApi.enableTwoFactor(totpCode.trim());
      setTwoFactorSetup(null);
      setTotpCode('');
      await refreshOwner();
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Invalid 2FA code.'));
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    try {
      await adminApi.disableTwoFactor(totpCode.trim());
      setTotpCode('');
      await refreshOwner();
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Invalid 2FA code.'));
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await adminApi.revokeOtherSessions();
      alert(res.message);
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not revoke sessions.'));
    }
  };

  const handleGenerateKitchenCode = async (e) => {
    e.preventDefault();
    try {
      const data = await adminApi.createKitchenPairingCode(newDeviceName.trim() || 'Kitchen Display');
      setIssuedPairing(data);
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not generate pairing code.'));
    }
  };

  const handleRevokeKitchenDevice = async (id) => {
    if (!window.confirm('Revoke this kitchen display device?')) return;
    try {
      await adminApi.revokeKitchenDevice(id);
      await loadSettings();
    } catch (err) {
      alert(extractApiErrorMessage(err, 'Could not revoke kitchen device.'));
    }
  };

  if (loading || !restaurant) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-amber-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-stone-900">Settings</h1>
        <p className="text-sm text-stone-500">
          Manage cafe profile, business availability, owner security, and audit history.
        </p>
      </div>

      {/* Restaurant Information & Business Settings */}
      <form
        onSubmit={handleSaveRestaurant}
        className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4"
      >
        <h2 className="text-base font-semibold text-stone-900">Cafe Information &amp; Operations</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-stone-600">Restaurant Name</label>
            <input
              type="text"
              required
              value={restaurant.name}
              onChange={(e) => setRestaurant({ ...restaurant, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Tagline</label>
            <input
              type="text"
              value={restaurant.tagline}
              onChange={(e) => setRestaurant({ ...restaurant, tagline: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Phone Number</label>
            <input
              type="text"
              value={restaurant.phone}
              onChange={(e) => setRestaurant({ ...restaurant, phone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Opening Hours</label>
            <input
              type="text"
              value={restaurant.openingHours}
              onChange={(e) => setRestaurant({ ...restaurant, openingHours: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Timezone</label>
            <input
              type="text"
              value={restaurant.timezone}
              onChange={(e) => setRestaurant({ ...restaurant, timezone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Logo URL</label>
            <input
              type="url"
              value={restaurant.logoUrl}
              onChange={(e) => setRestaurant({ ...restaurant, logoUrl: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-600">Address</label>
          <input
            type="text"
            value={restaurant.address}
            onChange={(e) => setRestaurant({ ...restaurant, address: e.target.value })}
            className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={restaurant.isMenuVisible}
              onChange={(e) => setRestaurant({ ...restaurant, isMenuVisible: e.target.checked })}
              className="h-4 w-4 rounded border-stone-300"
            />
            <span>Public Menu Visible</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={restaurant.isAcceptingOrders}
              onChange={(e) => setRestaurant({ ...restaurant, isAcceptingOrders: e.target.checked })}
              className="h-4 w-4 rounded border-stone-300"
            />
            <span>Accepting Customer Orders</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={savingInfo}
          className="rounded-xl bg-[#3E2723] px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-950"
        >
          {savingInfo ? 'Saving...' : 'Save Cafe Settings'}
        </button>
      </form>

      {/* Security: Change Password & 2FA */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4"
        >
          <h2 className="text-base font-semibold text-stone-900">Change Owner Password</h2>
          <div>
            <label className="block text-xs font-semibold text-stone-600">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
            />
          </div>
          {pwMessage && <p className="text-xs font-medium text-amber-900">{pwMessage}</p>}
          <button
            type="submit"
            className="rounded-xl bg-[#3E2723] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Update Password
          </button>
        </form>

        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">Two-Factor Authentication (2FA)</h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                owner?.twoFactorEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-stone-200 bg-stone-100 text-stone-600'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {owner?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {!owner?.twoFactorEnabled ? (
            !twoFactorSetup ? (
              <div>
                <p className="text-sm text-stone-600">
                  Protect owner login with a TOTP authenticator app (Google Authenticator, Authy, etc.).
                </p>
                <button
                  type="button"
                  onClick={handleStart2FA}
                  className="mt-4 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                >
                  Set Up 2FA
                </button>
              </div>
            ) : (
              <form onSubmit={handleEnable2FA} className="space-y-3">
                <img
                  src={twoFactorSetup.qrDataUrl}
                  alt="2FA QR Code"
                  className="h-36 w-36 rounded-xl border border-stone-200 p-1"
                />
                <p className="text-xs text-stone-500">
                  Scan QR code or enter secret: <code className="font-mono">{twoFactorSetup.secret}</code>
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="6-digit code"
                    className="flex-1 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#3E2723] px-4 py-2 text-sm font-semibold text-white"
                  >
                    Verify &amp; Enable
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleDisable2FA} className="space-y-3">
              <p className="text-xs text-stone-600">
                Enter a current 6-digit authenticator code to disable 2FA.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="6-digit code"
                  className="flex-1 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700"
                >
                  Disable 2FA
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Kitchen Display Devices */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Kitchen Display Devices</h2>
            <p className="text-xs text-stone-500">
              Generate a 10-minute pairing code to authorize a dedicated monitor at /kitchen.
            </p>
          </div>
          <a
            href="/kitchen"
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-stone-200 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
          >
            Open /kitchen
          </a>
        </div>

        <form onSubmit={handleGenerateKitchenCode} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newDeviceName}
            onChange={(e) => setNewDeviceName(e.target.value)}
            placeholder="Device name (e.g. Main Kitchen)"
            className="flex-1 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#3E2723] px-4 py-2 text-sm font-semibold text-white hover:bg-amber-950"
          >
            Generate Pairing Code
          </button>
        </form>

        {issuedPairing && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <p className="font-semibold text-amber-950">
              Pairing Code for {issuedPairing.deviceName}:{' '}
              <span className="ml-2 rounded-lg bg-white px-3 py-1 font-mono text-base font-bold tracking-widest">
                {issuedPairing.pairingCode}
              </span>
            </p>
            <p className="mt-1 text-xs text-amber-900">
              Enter this code on /kitchen within 10 minutes.
            </p>
          </div>
        )}

        <div className="divide-y divide-stone-100 text-sm">
          {kitchenDevices.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-medium text-stone-900">
                  {d.deviceName}{' '}
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      d.isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {d.isActive ? (d.isPaired ? 'Active & Paired' : 'Awaiting Pairing') : 'Revoked'}
                  </span>
                </p>
                <p className="text-xs text-stone-500">
                  Last seen: {formatDateTime(d.lastSeenAt)}
                </p>
              </div>
              {d.isActive && (
                <button
                  type="button"
                  onClick={() => handleRevokeKitchenDevice(d.id)}
                  className="rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* System Health & Monitoring */}
      {systemHealth && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-stone-900">System Health &amp; Monitoring</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">MongoDB</p>
              <p className="mt-0.5 font-semibold capitalize text-stone-900">
                {systemHealth.database}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Socket.IO Clients</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {systemHealth.socketConnections}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Avg API Latency</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {systemHealth.metrics?.avgResponseMs ?? 0} ms
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] p-3">
              <p className="text-stone-500">Payment / Webhook Alerts</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {systemHealth.alerts?.failedPayments ?? 0} failed /{' '}
                {systemHealth.alerts?.failedWebhooks ?? 0} webhooks
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Active Sessions */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <h2 className="text-base font-semibold text-stone-900">Active Owner Sessions</h2>
          <button
            type="button"
            onClick={handleRevokeOthers}
            className="rounded-xl border border-stone-200 px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Logout Other Sessions
          </button>
        </div>
        <div className="divide-y divide-stone-100 text-sm">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-medium text-stone-900">
                  {s.isCurrent ? 'Current Session' : 'Other Device'} · {s.ipAddress || 'Local'}
                </p>
                <p className="max-w-lg truncate text-xs text-stone-500">{s.userAgent}</p>
              </div>
              <span className="text-xs text-stone-500">
                Last active: {formatDateTime(s.lastActiveAt)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Audit Logs */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <h2 className="pb-3 text-base font-semibold text-stone-900">Recent Security &amp; Audit Events</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-100 bg-[#FAF8F5] font-semibold uppercase text-stone-500">
              <tr>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-3 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-3 py-2 font-semibold text-stone-800">{log.action}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        log.status === 'success'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {log.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-stone-600">{log.details}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-stone-500">
                    {formatDateTime(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

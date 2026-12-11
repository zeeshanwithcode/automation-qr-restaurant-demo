import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, UtensilsCrossed } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminApi } from '../../services/adminApi';
import { extractApiErrorMessage } from '../../services/api';

export const AdminLoginPage = () => {
  const { owner, loading, login } = useAdminAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialResetToken = searchParams.get('resetToken') || '';

  const [mode, setMode] = useState(initialResetToken ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [totpCode, setTotpCode] = useState('');

  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  if (!loading && owner) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setInfoMessage('');

    try {
      const result = await login({
        email: email.trim(),
        password,
        rememberMe,
        ...(needsTwoFactor ? { totpCode: totpCode.trim() } : {}),
      });
      if (result.requiresTwoFactor) {
        setNeedsTwoFactor(true);
        setInfoMessage('Enter the 6-digit code from your authenticator app.');
      } else {
        navigate('/admin/dashboard', { replace: true });
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Login failed. Please check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setInfoMessage('');
    try {
      const res = await adminApi.forgotPassword(email.trim());
      setInfoMessage(res.message);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to process password reset request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setInfoMessage('');
    try {
      const res = await adminApi.resetPassword({ token: resetToken.trim(), newPassword });
      setInfoMessage(res.message);
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#3E2723] text-amber-100">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-stone-900">
            Demo Cafe Admin
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            {mode === 'login' && 'Sign in to the Owner Management Console'}
            {mode === 'forgot' && 'Request a single-use password reset link'}
            {mode === 'reset' && 'Set a new owner password'}
          </p>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMessage}</span>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="owner-email" className="block text-sm font-medium text-stone-700">
                Owner Email
              </label>
              <input
                id="owner-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@cafe.com"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-sm font-medium text-stone-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-[#FAF8F5] py-2.5 pl-3.5 pr-10 text-sm text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needsTwoFactor && (
              <div>
                <label htmlFor="totp-code" className="block text-sm font-medium text-stone-700">
                  Authenticator Code (2FA)
                </label>
                <input
                  id="totp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="6-digit code"
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm tracking-widest text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-sm">
              <label className="inline-flex items-center gap-2 text-stone-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-amber-900 focus:ring-amber-800"
                />
                <span>Remember me (7 days)</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setInfoMessage('');
                  setMode('forgot');
                }}
                className="font-medium text-amber-900 hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3E2723] px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-950 disabled:bg-stone-400"
            >
              <Lock className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-sm font-medium text-stone-700">
                Registered Owner Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@cafe.com"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#3E2723] px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-950 disabled:bg-stone-400"
            >
              {submitting ? 'Requesting...' : 'Send Reset Instructions'}
            </button>

            <div className="flex justify-between text-xs">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="font-medium text-stone-600 hover:text-stone-900"
              >
                Back to Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="font-medium text-amber-900 hover:underline"
              >
                Have a reset token?
              </button>
            </div>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleResetSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reset-token" className="block text-sm font-medium text-stone-700">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-stone-700">
                New Password (min 8 chars)
              </label>
              <input
                id="new-password"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-800 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#3E2723] px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-950 disabled:bg-stone-400"
            >
              {submitting ? 'Updating...' : 'Reset Password'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-xs font-medium text-stone-600 hover:text-stone-900"
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

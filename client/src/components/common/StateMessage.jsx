import { AlertCircle, QrCode, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export const LoadingScreen = ({ message = 'Preparing your table menu...' }) => (
  <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
    <div className="h-9 w-9 animate-spin rounded-full border-2 border-stone-200 border-t-amber-800" />
    <p className="mt-4 text-sm font-medium text-stone-600">{message}</p>
  </div>
);

export const ErrorScreen = ({
  title = 'Unable to load',
  message,
  onRetry,
  isInvalidTable = false,
  isSessionExpired = false,
}) => (
  <div className="mx-auto flex min-h-[65vh] max-w-md flex-col items-center justify-center px-6 text-center">
    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-700">
      {isInvalidTable || isSessionExpired ? (
        <QrCode className="h-7 w-7" />
      ) : (
        <AlertCircle className="h-7 w-7" />
      )}
    </div>
    <h2 className="mt-4 text-xl font-semibold text-stone-900">
      {isSessionExpired
        ? 'Session Expired'
        : isInvalidTable
          ? 'Invalid or Inactive Table'
          : title}
    </h2>
    <p className="mt-2 text-sm leading-relaxed text-stone-600">
      {isSessionExpired
        ? message || 'Your session has expired after payment. Please scan the table QR code again.'
        : isInvalidTable
          ? 'Invalid or inactive table. Please contact restaurant staff.'
          : message}
    </p>
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
      {onRetry && !isInvalidTable && !isSessionExpired && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
        >
          <RefreshCw className="h-4 w-4" />
          Try Again
        </button>
      )}
      <Link
        to="/track"
        className="inline-flex items-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
      >
        Track an Existing Order
      </Link>
    </div>
  </div>
);

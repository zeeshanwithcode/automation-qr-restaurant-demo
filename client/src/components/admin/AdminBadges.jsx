import { ORDER_STATUS_META } from '../../utils/formatters';

export const OrderStatusBadge = ({ status }) => {
  const meta = ORDER_STATUS_META[status] || ORDER_STATUS_META.new;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
};

const PAYMENT_META = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  paid: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  refunded: 'bg-stone-100 text-stone-700 border-stone-200',
};

export const PaymentStatusBadge = ({ status }) => {
  const cls = PAYMENT_META[status] || PAYMENT_META.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
    >
      {status || 'pending'}
    </span>
  );
};

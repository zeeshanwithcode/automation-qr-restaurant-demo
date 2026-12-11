export const formatInrFromPaise = (paise) => {
  const amount = Number(paise || 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
};

export const formatDateTime = (isoString) => {
  if (!isoString) return '';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(isoString));
};

export const ORDER_STATUS_META = {
  new: {
    label: 'Order Received',
    description: 'Your order has been sent to the kitchen.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  accepted: {
    label: 'Accepted',
    description: 'The kitchen has confirmed your order.',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  preparing: {
    label: 'Preparing',
    description: 'Your dishes are being freshly prepared.',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  ready: {
    label: 'Ready to Serve',
    description: 'Your order is ready and will be brought to your table.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  served: {
    label: 'Served',
    description: 'Enjoy your meal!',
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
  },
  cancelled: {
    label: 'Cancelled',
    description: 'This order was cancelled.',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

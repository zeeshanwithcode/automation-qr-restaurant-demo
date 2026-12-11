import { validatePaymentVerification } from 'razorpay/dist/utils/razorpay-utils.js';

export const verifyRazorpayCheckoutSignature = ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) => {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  try {
    return validatePaymentVerification(
      { order_id: razorpayOrderId, payment_id: razorpayPaymentId },
      razorpaySignature,
      keySecret
    );
  } catch {
    return false;
  }
};

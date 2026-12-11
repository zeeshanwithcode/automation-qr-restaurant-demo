import { validateWebhookSignature } from 'razorpay/dist/utils/razorpay-utils.js';

export const verifyRazorpayWebhookSignature = ({ rawBody, signature, webhookSecret }) => {
  if (!rawBody || !signature || !webhookSecret) {
    return false;
  }
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  try {
    return validateWebhookSignature(bodyStr, signature, webhookSecret);
  } catch {
    return false;
  }
};

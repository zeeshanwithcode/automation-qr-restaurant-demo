import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const parsePort = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
};

const VALID_RAZORPAY_MODES = ['mock', 'test', 'live'];

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePort(process.env.PORT, 5000),
  mongodbUri: process.env.MONGODB_URI || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  restaurantName: process.env.RESTAURANT_NAME || 'Demo',
  restaurantTagline:
    process.env.RESTAURANT_TAGLINE || 'Handcrafted Comfort Food, Served Fresh at Your Table',
  tableCount: parsePort(process.env.TABLE_COUNT, 5),
  sessionTimeoutMinutes: parsePort(process.env.SESSION_TIMEOUT_MINUTES, 120),
  razorpayMode: VALID_RAZORPAY_MODES.includes((process.env.RAZORPAY_MODE || 'mock').toLowerCase())
    ? (process.env.RAZORPAY_MODE || 'mock').toLowerCase()
    : 'mock',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  razorpayQrEnabled: parseBool(process.env.RAZORPAY_QR_ENABLED, false),
  razorpayAutoCapture: parseBool(process.env.RAZORPAY_AUTO_CAPTURE, false),
  razorpayCurrency: (process.env.RAZORPAY_CURRENCY || 'INR').toUpperCase(),
  paymentTimeoutMinutes: parsePort(process.env.PAYMENT_TIMEOUT_MINUTES, 15),
};

export const getPaymentConfigStatus = () => {
  const mode = (process.env.RAZORPAY_MODE || env.razorpayMode || 'mock').toLowerCase();
  const keyId = process.env.RAZORPAY_KEY_ID ?? env.razorpayKeyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET ?? env.razorpayKeySecret;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? env.razorpayWebhookSecret;
  const qrEnabled = parseBool(process.env.RAZORPAY_QR_ENABLED, env.razorpayQrEnabled);
  const autoCapture = parseBool(process.env.RAZORPAY_AUTO_CAPTURE, env.razorpayAutoCapture);
  const currency = (process.env.RAZORPAY_CURRENCY || env.razorpayCurrency || 'INR').toUpperCase();

  const hasApiKeys = Boolean(keyId && keySecret);
  const hasWebhookSecret = Boolean(webhookSecret);

  let credentialsValid = true;
  let configError = null;

  if (mode === 'test') {
    if (!hasApiKeys) {
      credentialsValid = false;
      configError = 'RAZORPAY_MODE=test requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.';
    } else if (!keyId.startsWith('rzp_test_')) {
      credentialsValid = false;
      configError = 'RAZORPAY_MODE=test requires a test Key ID starting with rzp_test_.';
    }
  } else if (mode === 'live') {
    if (!hasApiKeys) {
      credentialsValid = false;
      configError = 'RAZORPAY_MODE=live requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.';
    } else if (!keyId.startsWith('rzp_live_')) {
      credentialsValid = false;
      configError = 'RAZORPAY_MODE=live requires a live Key ID starting with rzp_live_.';
    } else if (!hasWebhookSecret) {
      credentialsValid = false;
      configError = 'RAZORPAY_MODE=live requires RAZORPAY_WEBHOOK_SECRET.';
    }
  }

  return {
    mode,
    isMock: mode === 'mock',
    hasApiKeys,
    hasWebhookSecret,
    qrEnabled,
    autoCapture,
    currency,
    credentialsValid,
    configError,
  };
};

export const validateEnv = ({ requireMongo = true } = {}) => {
  const missing = [];
  if (requireMongo && !env.mongodbUri) {
    missing.push('MONGODB_URI');
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. Check server/.env against server/.env.example.`
    );
  }
  const paymentCfg = getPaymentConfigStatus();
  if (!paymentCfg.credentialsValid) {
    throw new Error(`Invalid payment configuration: ${paymentCfg.configError}`);
  }
  const currentNodeEnv = process.env.NODE_ENV || env.nodeEnv;
  if (currentNodeEnv === 'production' && paymentCfg.mode === 'mock') {
    throw new Error(
      'RAZORPAY_MODE=mock is forbidden in NODE_ENV=production. Configure RAZORPAY_MODE=test or live with valid credentials.'
    );
  }
};

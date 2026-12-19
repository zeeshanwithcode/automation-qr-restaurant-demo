import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { generalApiLimiter } from './middleware/rateLimiter.js';
import { sanitizeRequest } from './middleware/sanitizeRequest.js';
import { structuredRequestLogger } from './middleware/observability.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import restaurantRoutes from './routes/restaurantRoutes.js';
import menuRoutes from './routes/menuRoutes.js';
import tableRoutes from './routes/tableRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';
import adminAuthRoutes from './routes/adminAuthRoutes.js';
import adminDashboardRoutes from './routes/adminDashboardRoutes.js';
import adminOrdersRoutes from './routes/adminOrdersRoutes.js';
import adminMenuRoutes from './routes/adminMenuRoutes.js';
import adminCategoryRoutes from './routes/adminCategoryRoutes.js';
import adminTableRoutes from './routes/adminTableRoutes.js';
import adminAnalyticsRoutes from './routes/adminAnalyticsRoutes.js';
import adminSettingsRoutes from './routes/adminSettingsRoutes.js';
import kitchenRoutes from './routes/kitchenRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import adminPaymentRoutes from './routes/adminPaymentRoutes.js';
import { handleRazorpayWebhook } from './controllers/paymentController.js';

export const createApp = () => {
  const app = express();

  if (env.nodeEnv === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(structuredRequestLogger);
  app.use(helmet());

  const allowedOrigins = (process.env.CLIENT_URL || env.clientUrl)
    .split(',')
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== '*');
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Kitchen-Token'],
    })
  );

  app.use(cookieParser());

  // Razorpay webhook MUST receive exact raw body before express.json() parses it
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json' }),
    handleRazorpayWebhook
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(sanitizeRequest);

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.use('/api', generalApiLimiter);

  // Public customer routes (Phase 1)
  app.use('/api/health', healthRoutes);
  app.use('/api/restaurant', restaurantRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/tables', tableRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/payments', paymentRoutes);

  // Owner-only Admin routes (Phase 2)
  app.use('/api/admin/auth', adminAuthRoutes);
  app.use('/api/admin/dashboard', adminDashboardRoutes);
  app.use('/api/admin/orders', adminOrdersRoutes);
  app.use('/api/admin/menu', adminMenuRoutes);
  app.use('/api/admin/categories', adminCategoryRoutes);
  app.use('/api/admin/tables', adminTableRoutes);
  app.use('/api/admin/analytics', adminAnalyticsRoutes);
  app.use('/api/admin/settings', adminSettingsRoutes);
  app.use('/api/admin', adminPaymentRoutes);

  // Kitchen Display routes (Phase 3)
  app.use('/api/kitchen', kitchenRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

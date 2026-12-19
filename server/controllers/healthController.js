import { getDatabaseStatus } from '../config/db.js';
import { getPaymentConfigStatus } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getHealth = asyncHandler(async (_req, res) => {
  const dbStatus = getDatabaseStatus();
  const isHealthy = dbStatus === 'connected';
  const paymentCfg = getPaymentConfigStatus();

  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    status: isHealthy ? 'ok' : 'degraded',
    database: dbStatus,
    uptimeSeconds: Math.round(process.uptime()),
    paymentGateway: {
      mode: paymentCfg.mode,
      demoMode: paymentCfg.demoMode,
      credentialsValid: paymentCfg.credentialsValid,
      qrEnabled: paymentCfg.qrEnabled,
    },
    timestamp: new Date().toISOString(),
  });
});

export const getReadiness = asyncHandler(async (_req, res) => {
  const dbStatus = getDatabaseStatus();
  const paymentCfg = getPaymentConfigStatus();
  const ready = dbStatus === 'connected' && paymentCfg.credentialsValid;

  res.status(ready ? 200 : 503).json({
    success: ready,
    ready,
    checks: {
      database: dbStatus,
      paymentConfig: paymentCfg.credentialsValid ? 'ok' : 'invalid',
    },
    timestamp: new Date().toISOString(),
  });
});

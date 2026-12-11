import crypto from 'crypto';

const metrics = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  errorResponses5xx: 0,
  clientErrors4xx: 0,
  totalDurationMs: 0,
  lastDbError: null,
  lastSocketError: null,
};

export const recordDbError = (message) => {
  metrics.lastDbError = { message, timestamp: new Date().toISOString() };
};

export const recordSocketError = (message) => {
  metrics.lastSocketError = { message, timestamp: new Date().toISOString() };
};

export const getObservabilityMetrics = () => ({
  startedAt: metrics.startedAt,
  uptimeSeconds: Math.round(process.uptime()),
  totalRequests: metrics.totalRequests,
  clientErrors4xx: metrics.clientErrors4xx,
  errorResponses5xx: metrics.errorResponses5xx,
  avgResponseMs:
    metrics.totalRequests > 0
      ? Number((metrics.totalDurationMs / metrics.totalRequests).toFixed(2))
      : 0,
  memoryMb: {
    rss: Math.round(process.memoryUsage().rss / 1024 / 1024),
    heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
  },
  lastDbError: metrics.lastDbError,
  lastSocketError: metrics.lastSocketError,
});

export const structuredRequestLogger = (req, res, next) => {
  const requestId = String(req.headers['x-request-id'] || crypto.randomUUID());
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    metrics.totalRequests += 1;
    metrics.totalDurationMs += durationMs;

    if (res.statusCode >= 500) metrics.errorResponses5xx += 1;
    else if (res.statusCode >= 400) metrics.clientErrors4xx += 1;

    if (process.env.NODE_ENV === 'production') {
      const logEntry = {
        timestamp: new Date().toISOString(),
        requestId,
        method: req.method,
        route: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
        ...(res.statusCode >= 500
          ? { errorCategory: 'server_error' }
          : res.statusCode >= 400
            ? { errorCategory: 'client_error' }
            : {}),
      };
      console.log(JSON.stringify(logEntry));
    }
  });

  next();
};

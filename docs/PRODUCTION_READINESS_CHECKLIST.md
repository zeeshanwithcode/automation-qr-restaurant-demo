# Phase 5 Production Readiness Checklist

| Category | Item | Status | Notes |
|---|---|---|---|
| **A. Backend** | Liveness (`/api/health`) & Readiness (`/api/health/ready`) endpoints | PASS | Verified in automated tests |
| **A. Backend** | Graceful shutdown (`SIGINT`/`SIGTERM`), pool & timeout config | PASS | Configured in `server.js` & `db.js` |
| **A. Backend** | Production blocks `RAZORPAY_MODE=mock` | PASS | Enforced in `validateEnv()` |
| **B. Frontend** | Production `vite build` & route code-splitting | PASS | Customer bundle split from Admin/Recharts |
| **B. Frontend** | Global React `ErrorBoundary` & SPA fallback (`vercel.json`, `_redirects`) | PASS | Implemented and built |
| **C. Database** | MongoDB Atlas connection, indexes, pagination, backup/restore docs | PASS | Verified with Atlas & `MongoMemoryServer` |
| **D. Payment** | Provider abstraction (`mock`/`test`/`live`), state machine, refunds, webhooks | PASS | Verified in `phase4.test.js` (mock + test-mode HMAC) |
| **D. Payment** | Live Razorpay Test/Live API & HTTPS Webhook delivery | BLOCKED | Requires real `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **D. Payment** | Live Dynamic UPI QR (`qrCode.create`) | BLOCKED | Requires Razorpay Merchant UPI QR activation |
| **E. Kitchen** | `/kitchen` pairing, role isolation, real-time Socket.IO transitions | PASS | Verified in `phase3.test.js` & Playwright E2E |
| **F. Security** | Argon2id, HttpOnly cookies, CSRF, rate limits, NoSQL sanitization, audit logs | PASS | Verified in `admin.test.js` & `phase5.test.js` |
| **F. Security** | Dependency audit (`npm audit --omit=dev`) | PARTIAL | `mongoose`/`zod` advisories require breaking major upgrades; input size & sanitization mitigations in place |
| **G. Monitoring** | Request ID, structured JSON prod logs, `/api/admin/system-health` | PASS | Verified in `phase5.test.js` |
| **H. Backup** | Atlas backup/restore & financial retention policy documented | PASS | `docs/DATABASE_BACKUP_AND_RECOVERY.md` |
| **I. CI/CD** | GitHub Actions CI + Staging + Manual-Approval Production workflows | PASS | `.github/workflows/*.yml` |
| **J. Deployment** | Hosting architecture & `.env.production.example` prepared | PASS | Ready for Render/Railway + Vercel/Netlify |

# Production Deployment Architecture & Hosting Guide

## 1. Hosting Comparison & Recommended Setup

| Component | Recommended Option | Alternative | Why |
|---|---|---|---|
| **Backend + Socket.IO** | **Render** (Web Service) or **Railway** | AWS EC2 / DigitalOcean App | Persistent Node.js process required for Socket.IO WebSockets & background `TableSession` expiry job (serverless functions break stateful Socket.IO). |
| **Frontend (Vite SPA)** | **Vercel** or **Netlify** | Cloudflare Pages | Global CDN, automatic HTTPS, built-in SPA rewrite configs (`client/vercel.json`, `client/public/_redirects`). |
| **Database** | **MongoDB Atlas** (M10+ for production) | Atlas M0 (dev/staging only) | Automated daily snapshots, Point-in-Time Recovery, TLS encryption, and replica set support. |

---

## 2. Backend Deployment (Render / Railway)
1. **Root Directory:** `server`
2. **Build Command:** `npm ci`
3. **Start Command:** `npm start` (`node server.js`)
4. **Health Check Path:** `/api/health/ready`
5. **Required Environment Variables** (see `server/.env.production.example`):
   - `NODE_ENV=production`
   - `PORT=5000` (or platform-injected)
   - `MONGODB_URI=<least-privilege MongoDB Atlas URI>`
   - `CLIENT_URL=https://menu.yourcafe.com`
   - `RAZORPAY_MODE=test` *(for staging)* or `live` *(for production — `mock` is blocked in `NODE_ENV=production`)*
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
6. **One-Time Bootstrap:**
   - Run `npm run seed` (menu/tables) and `npm run seed:owner` (owner account) once via provider shell, then remove `OWNER_INITIAL_PASSWORD` from env.
   - Run `npm run generate-qr` with `CLIENT_URL=https://menu.yourcafe.com` to generate final printable QR codes.

---

## 3. Frontend Deployment (Vercel / Netlify)
1. **Root Directory:** `client`
2. **Build Command:** `npm run build`
3. **Output Directory:** `dist`
4. **Environment Variable:**
   - `VITE_API_BASE_URL=https://api.yourcafe.com/api`
5. **SPA Routing:** Already configured via `client/vercel.json` and `client/public/_redirects`.

---

## 4. Razorpay HTTPS Webhook Configuration
1. Open **Razorpay Dashboard → Account & Settings → Webhooks → Add New Webhook**.
2. **Webhook URL:** `https://api.yourcafe.com/api/payments/webhook`
3. **Secret:** Generate a strong secret and set it as `RAZORPAY_WEBHOOK_SECRET` on the backend.
4. **Active Events:**
   - `payment.authorized`
   - `payment.captured`
   - `payment.failed`
   - `order.paid`
   - `refund.created`
   - `refund.processed`
   - `refund.failed`
   - `qr_code.credited`
   - `qr_code.closed`

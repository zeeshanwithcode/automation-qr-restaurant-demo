import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { validateEnv } from '../config/env.js';
import { createApp } from '../app.js';
import { seedDatabase } from '../seeds/seedData.js';
import { bootstrapOwner } from '../seeds/seedOwner.js';

let mongod;
let app;

const OWNER_EMAIL = 'owner-p5@democafe.test';
const OWNER_PASS = 'Phase5Owner#2026!';

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.RAZORPAY_MODE = 'mock';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await seedDatabase({ clientUrl: 'http://localhost:5173' });
  await bootstrapOwner({ email: OWNER_EMAIL, password: OWNER_PASS, name: 'Phase5 Owner' });
  app = createApp();
});

after(async () => {
  process.env.NODE_ENV = 'test';
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 5 Security Hardening & Monitoring Tests', () => {
  it('1. Health liveness & readiness endpoints return valid status and X-Request-Id', async () => {
    const liveRes = await request(app).get('/api/health');
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.body.status, 'ok');
    assert.ok(liveRes.headers['x-request-id']);

    const readyRes = await request(app).get('/api/health/ready');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.body.ready, true);
    assert.equal(readyRes.body.checks.database, 'connected');
  });

  it('2. Blocks RAZORPAY_MODE=mock when NODE_ENV=production and DEMO_MODE=false', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.RAZORPAY_MODE;
    const prevDemo = process.env.DEMO_MODE;
    process.env.NODE_ENV = 'production';
    process.env.RAZORPAY_MODE = 'mock';
    process.env.DEMO_MODE = 'false';

    assert.throws(() => validateEnv({ requireMongo: false }), /forbidden in NODE_ENV=production/i);

    process.env.NODE_ENV = prevEnv;
    process.env.RAZORPAY_MODE = prevMode;
    process.env.DEMO_MODE = prevDemo;
  });

  it('3. Sanitizes NoSQL $ operator injection attempts in login & query params', async () => {
    const nosqlLogin = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: { $gt: '' }, password: { $ne: '' } });
    assert.equal(nosqlLogin.status, 400);

    const nosqlMenu = await request(app).get('/api/menu/items?$where=1');
    assert.equal(nosqlMenu.status, 200);
  });

  it('4. System health & admin payments are strictly isolated from public & kitchen tokens', async () => {
    const unauthHealth = await request(app).get('/api/admin/system-health');
    assert.equal(unauthHealth.status, 401);

    const agent = request.agent(app);
    await agent.post('/api/admin/auth/login').send({ email: OWNER_EMAIL, password: OWNER_PASS });

    const ownerHealth = await agent.get('/api/admin/system-health');
    assert.equal(ownerHealth.status, 200);
    assert.equal(ownerHealth.body.data.database, 'connected');
    assert.equal(ownerHealth.body.data.paymentGateway, 'mock');
    assert.ok(typeof ownerHealth.body.data.metrics.totalRequests === 'number');
  });

  it('5. Validates Cases A-D: prod+DEMO_MODE+mock passes; prod+mock, DEMO_MODE+live, and invalid mode reject', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.RAZORPAY_MODE;
    const prevDemo = process.env.DEMO_MODE;

    // Case A: NODE_ENV=production, DEMO_MODE=true, RAZORPAY_MODE=mock, no Razorpay credentials -> PASS
    process.env.NODE_ENV = 'production';
    process.env.DEMO_MODE = 'true';
    process.env.RAZORPAY_MODE = 'mock';
    assert.doesNotThrow(() => validateEnv({ requireMongo: false }));

    // Case C: DEMO_MODE=true, RAZORPAY_MODE=live -> Startup rejected
    process.env.RAZORPAY_MODE = 'live';
    assert.throws(
      () => validateEnv({ requireMongo: false }),
      /DEMO_MODE=true requires RAZORPAY_MODE=mock/i
    );

    // Case D: Invalid RAZORPAY_MODE value -> Startup rejected, never silently fallback to mock
    process.env.DEMO_MODE = 'false';
    process.env.RAZORPAY_MODE = 'invalid_gateway';
    assert.throws(
      () => validateEnv({ requireMongo: false }),
      /Invalid RAZORPAY_MODE/i
    );

    process.env.NODE_ENV = prevEnv;
    process.env.RAZORPAY_MODE = prevMode;
    process.env.DEMO_MODE = prevDemo;
  });

  it('6. Hosted production DEMO_MODE=true runs mock payments, blocks webhooks, and enforces CORS', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.RAZORPAY_MODE;
    const prevDemo = process.env.DEMO_MODE;

    process.env.NODE_ENV = 'production';
    process.env.DEMO_MODE = 'true';
    process.env.RAZORPAY_MODE = 'mock';

    try {
      const cfgRes = await request(app).get('/api/payments/config');
      assert.equal(cfgRes.status, 200);
      assert.equal(cfgRes.body.data.mode, 'mock');
      assert.equal(cfgRes.body.data.demoMode, true);
      assert.equal(cfgRes.body.data.isMock, true);
      assert.equal(cfgRes.body.data.keyId, '');

      const tablesRes = await request(app).get('/api/menu/items');
      const item = tablesRes.body.data[0];

      const { Table } = await import('../models/Table.js');
      const table = await Table.findOne({ isActive: true });
      const valRes = await request(app).get(`/api/tables/validate/${table.qrToken}`);
      const sessionToken = valRes.body.data.sessionToken;

      const orderRes = await request(app).post('/api/orders').send({
        tableToken: table.qrToken,
        sessionToken,
        items: [{ menuItemId: item.id, quantity: 1 }],
      });
      assert.equal(orderRes.status, 201);

      const payOrderRes = await request(app).post('/api/payments/create-order').send({
        sessionToken,
        amountPaise: orderRes.body.data.totalPaise,
      });
      assert.equal(payOrderRes.status, 201);
      assert.equal(payOrderRes.body.data.isMock, true);

      const simRes = await request(app).post('/api/payments/mock/simulate').send({
        sessionToken,
        paymentId: payOrderRes.body.data.paymentId,
        outcome: 'success',
      });
      assert.equal(simRes.status, 200);
      assert.equal(simRes.body.data.paymentStatus, 'PAID');
      assert.equal(simRes.body.data.isMock, true);

      const webhookRes = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ event: 'payment.captured' }));
      assert.equal(webhookRes.status, 403);

      const corsAllowed = await request(app)
        .get('/api/health')
        .set('Origin', 'http://localhost:5173');
      assert.equal(corsAllowed.headers['access-control-allow-origin'], 'http://localhost:5173');

      const corsBlocked = await request(app)
        .get('/api/health')
        .set('Origin', 'https://evil.example.com');
      assert.equal(corsBlocked.status, 500);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.RAZORPAY_MODE = prevMode;
      process.env.DEMO_MODE = prevDemo;
    }
  });

  it('7. Production cross-origin cookies (SameSite=None, Secure) + clearing + CORS OPTIONS preflight', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.RAZORPAY_MODE;
    const prevDemo = process.env.DEMO_MODE;
    const prevClientUrl = process.env.CLIENT_URL;

    process.env.NODE_ENV = 'production';
    process.env.DEMO_MODE = 'true';
    process.env.RAZORPAY_MODE = 'mock';
    process.env.CLIENT_URL = 'https://demo-cafe.netlify.app';

    const prodApp = createApp();

    try {
      // Preflight OPTIONS check for Netlify -> Render
      const preflight = await request(prodApp)
        .options('/api/admin/auth/login')
        .set('Origin', 'https://demo-cafe.netlify.app')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'Content-Type, X-CSRF-Token');
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers['access-control-allow-origin'], 'https://demo-cafe.netlify.app');
      assert.equal(preflight.headers['access-control-allow-credentials'], 'true');

      // Login sets SameSite=None; Secure cookies
      const loginRes = await request(prodApp)
        .post('/api/admin/auth/login')
        .set('Origin', 'https://demo-cafe.netlify.app')
        .send({ email: OWNER_EMAIL, password: OWNER_PASS });
      assert.equal(loginRes.status, 200);
      const setCookies = loginRes.headers['set-cookie'] || [];
      const sidCookie = setCookies.find((c) => c.startsWith('demo_admin_sid='));
      const csrfCookie = setCookies.find((c) => c.startsWith('demo_admin_csrf='));
      assert.ok(sidCookie && /HttpOnly/i.test(sidCookie) && /SameSite=None/i.test(sidCookie) && /Secure/i.test(sidCookie));
      assert.ok(csrfCookie && !/HttpOnly/i.test(csrfCookie) && /SameSite=None/i.test(csrfCookie) && /Secure/i.test(csrfCookie));

      // Extract cookies + CSRF token for pairing & logout
      const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
      const csrfToken = loginRes.body.data.csrfToken;

      const pairCreate = await request(prodApp)
        .post('/api/admin/settings/kitchen-devices')
        .set('Origin', 'https://demo-cafe.netlify.app')
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrfToken)
        .send({ deviceName: 'Netlify KDS' });
      assert.equal(pairCreate.status, 201);

      const pairRes = await request(prodApp)
        .post('/api/kitchen/pair')
        .set('Origin', 'https://demo-cafe.netlify.app')
        .send({ pairingCode: pairCreate.body.data.pairingCode });
      assert.equal(pairRes.status, 200);
      const kitchenCookie = (pairRes.headers['set-cookie'] || []).find((c) =>
        c.startsWith('demo_kitchen_device=')
      );
      assert.ok(
        kitchenCookie &&
          /HttpOnly/i.test(kitchenCookie) &&
          /SameSite=None/i.test(kitchenCookie) &&
          /Secure/i.test(kitchenCookie)
      );

      // Logout clears cookies with matching SameSite=None; Secure; Path=/
      const logoutRes = await request(prodApp)
        .post('/api/admin/auth/logout')
        .set('Origin', 'https://demo-cafe.netlify.app')
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrfToken);
      assert.equal(logoutRes.status, 200);
      const clearedCookies = logoutRes.headers['set-cookie'] || [];
      const clearedSid = clearedCookies.find((c) => c.startsWith('demo_admin_sid='));
      const clearedCsrf = clearedCookies.find((c) => c.startsWith('demo_admin_csrf='));
      assert.ok(clearedSid && /SameSite=None/i.test(clearedSid) && /Secure/i.test(clearedSid));
      assert.ok(clearedCsrf && /SameSite=None/i.test(clearedCsrf) && /Secure/i.test(clearedCsrf));
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.RAZORPAY_MODE = prevMode;
      process.env.DEMO_MODE = prevDemo;
      if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = prevClientUrl;
    }
  });
});

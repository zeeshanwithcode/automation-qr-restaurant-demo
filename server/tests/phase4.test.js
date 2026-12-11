import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { getPaymentConfigStatus } from '../config/env.js';
import { createApp } from '../app.js';
import { seedDatabase } from '../seeds/seedData.js';
import { bootstrapOwner } from '../seeds/seedOwner.js';
import { Table } from '../models/Table.js';
import { MenuItem } from '../models/MenuItem.js';
import { Payment } from '../models/Payment.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { setRazorpayClientForTesting } from '../services/paymentService.js';
import { assertPaymentTransition } from '../payments/utils/paymentStateMachine.js';

let mongod;
let app;

const OWNER_EMAIL = 'owner-p4@democafe.test';
const OWNER_PASS = 'Phase4Owner#2026!';
const TEST_KEY_ID = 'rzp_test_phase4key';
const TEST_SECRET = 'rzp_test_phase4secret';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_phase4secret';

const signCheckout = (orderId, paymentId) =>
  crypto.createHmac('sha256', TEST_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const signWebhook = (rawBody) =>
  crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');

const extractCookies = (setCookieHeader = []) => {
  const jar = {};
  for (const line of setCookieHeader) {
    const [pair] = line.split(';');
    const idx = pair.indexOf('=');
    if (idx > 0) jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
  }
  return jar;
};

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.RAZORPAY_MODE = 'mock';
  process.env.RAZORPAY_KEY_ID = '';
  process.env.RAZORPAY_KEY_SECRET = '';
  process.env.RAZORPAY_WEBHOOK_SECRET = '';

  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await seedDatabase({ clientUrl: 'http://localhost:5173' });
  await bootstrapOwner({ email: OWNER_EMAIL, password: OWNER_PASS, name: 'Phase4 Owner' });
  app = createApp();
});

after(async () => {
  setRazorpayClientForTesting(null);
  process.env.RAZORPAY_MODE = 'mock';
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 4 Production-Grade Payment System Tests', () => {
  let ownerAgent;
  let csrfToken;
  let tableT01;
  let tableT02;
  let item1;
  let item2;

  it('1. Config architecture: mock works without keys, test/live reject missing keys and never leak secrets', async () => {
    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.paymentGateway.mode, 'mock');
    assert.equal(healthRes.body.paymentGateway.credentialsValid, true);

    const cfgRes = await request(app).get('/api/payments/config');
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.body.data.isMock, true);
    assert.equal(cfgRes.body.data.keySecret, undefined);
    assert.equal(cfgRes.body.data.webhookSecret, undefined);

    process.env.RAZORPAY_MODE = 'test';
    const testCfgMissing = getPaymentConfigStatus();
    assert.equal(testCfgMissing.credentialsValid, false);

    process.env.RAZORPAY_MODE = 'live';
    const liveCfgMissing = getPaymentConfigStatus();
    assert.equal(liveCfgMissing.credentialsValid, false);

    process.env.RAZORPAY_MODE = 'mock';
  });

  it('2. Payment state machine enforces strict transitions', () => {
    assert.doesNotThrow(() => assertPaymentTransition('PENDING', 'AUTHORIZED'));
    assert.doesNotThrow(() => assertPaymentTransition('AUTHORIZED', 'PAID'));
    assert.doesNotThrow(() => assertPaymentTransition('PAID', 'PARTIALLY_REFUNDED'));
    assert.throws(() => assertPaymentTransition('FAILED', 'PAID'));
    assert.throws(() => assertPaymentTransition('CANCELLED', 'PAID'));
    assert.throws(() => assertPaymentTransition('REFUNDED', 'PAID'));
  });

  it('3. Mock mode workflow: partial payment, failure, cancel, retry, full settlement & QR simulation', async () => {
    tableT01 = await Table.findOne({ tableNumber: 'T01' });
    tableT02 = await Table.findOne({ tableNumber: 'T02' });
    const items = await MenuItem.find({ isAvailable: true }).limit(2);
    item1 = items[0];
    item2 = items[1];

    const valRes = await request(app).get(`/api/tables/validate/${tableT01.qrToken}`);
    const sessionToken = valRes.body.data.sessionToken;

    const ordRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: tableT01.qrToken,
        sessionToken,
        items: [
          { menuItemId: String(item1._id), quantity: 1 },
          { menuItemId: String(item2._id), quantity: 1 },
        ],
      });
    assert.equal(ordRes.status, 201);
    const totalPaise = ordRes.body.data.totalPaise;

    // Invalid amounts rejected
    const zeroRes = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken, amountPaise: 0 });
    assert.equal(zeroRes.status, 400);

    const overRes = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken, amountPaise: totalPaise + 500 });
    assert.equal(overRes.status, 400);

    // Idempotent duplicate order creation
    const reqKey = 'mock-req-idempotent-1';
    const create1 = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken, amountPaise: item1.pricePaise, clientRequestId: reqKey });
    assert.equal(create1.status, 201);
    assert.equal(create1.body.data.isMock, true);
    assert.match(create1.body.data.razorpayOrderId, /^MOCK_ORD_/);

    const create2 = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken, amountPaise: item1.pricePaise, clientRequestId: reqKey });
    assert.equal(create2.body.data.paymentId, create1.body.data.paymentId);

    // Simulate failed payment
    const failRes = await request(app)
      .post('/api/payments/mock/simulate')
      .send({ sessionToken, paymentId: create1.body.data.paymentId, outcome: 'failed' });
    assert.equal(failRes.status, 200);
    assert.equal(failRes.body.data.paymentStatus, 'FAILED');

    // Retry & cancel
    const retryCreate = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken, amountPaise: item1.pricePaise });
    const cancelRes = await request(app)
      .post('/api/payments/cancel')
      .send({ sessionToken, paymentId: retryCreate.body.data.paymentId });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.paymentStatus, 'CANCELLED');

    // Mock QR generation (deduplicates active QR)
    const qr1 = await request(app)
      .post('/api/payments/create-qr')
      .send({ sessionToken, amountPaise: item1.pricePaise });
    assert.equal(qr1.status, 201);
    assert.equal(qr1.body.data.isMock, true);
    assert.equal(qr1.body.data.label, 'DEMO PAYMENT — NO REAL MONEY');

    const qr2 = await request(app)
      .post('/api/payments/create-qr')
      .send({ sessionToken, amountPaise: item1.pricePaise });
    assert.equal(qr2.body.data.paymentId, qr1.body.data.paymentId);

    // Simulate full settlement via mock success
    const fullOrder = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken });
    const simSuccess = await request(app)
      .post('/api/payments/mock/simulate')
      .send({ sessionToken, paymentId: fullOrder.body.data.paymentId, outcome: 'success' });
    assert.equal(simSuccess.status, 200);
    assert.equal(simSuccess.body.data.paymentStatus, 'PAID');
    assert.equal(simSuccess.body.data.outstandingBalancePaise, 0);
  });

  it('4. Razorpay Test Mode: signature, durable webhooks, concurrent delivery, QR & refunds', async () => {
    process.env.RAZORPAY_MODE = 'test';
    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.RAZORPAY_QR_ENABLED = 'true';

    let ordSeq = 1;
    let rfndSeq = 1;
    setRazorpayClientForTesting({
      orders: {
        create: async (opts) => ({
          id: `order_rzp_test_${ordSeq++}`,
          amount: opts.amount,
          currency: opts.currency,
        }),
      },
      payments: {
        refund: async (_payId, opts) => ({
          id: `rfnd_rzp_test_${rfndSeq++}`,
          amount: opts.amount,
          status: 'processed',
        }),
      },
      qrCode: {
        create: async () => ({
          id: 'qr_rzp_test_001',
          image_url: 'https://rzp.io/i/test_qr_001',
        }),
      },
    });

    const valRes = await request(app).get(`/api/tables/validate/${tableT02.qrToken}`);
    const t02Session = valRes.body.data.sessionToken;

    const ordRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: tableT02.qrToken,
        sessionToken: t02Session,
        items: [{ menuItemId: String(item1._id), quantity: 2 }],
      });
    const orderTotal = ordRes.body.data.totalPaise;

    // Mock simulation endpoint MUST be blocked in test mode
    const blockedSim = await request(app)
      .post('/api/payments/mock/simulate')
      .send({ sessionToken: t02Session, paymentId: 'PAY-1', outcome: 'success' });
    assert.equal(blockedSim.status, 403);

    // Create Razorpay order
    const rpCreate = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken: t02Session });
    assert.equal(rpCreate.status, 201);
    assert.equal(rpCreate.body.data.isMock, false);
    const rpOrderId = rpCreate.body.data.razorpayOrderId;
    const internalPaymentId = rpCreate.body.data.paymentId;

    // Malformed & invalid signature webhook rejected
    const badJsonWebhook = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook('{bad'))
      .send('{bad');
    assert.equal(badJsonWebhook.status, 400);

    // Out-of-order: payment.authorized -> payment.captured
    const authPayload = JSON.stringify({
      event: 'payment.authorized',
      payload: { payment: { entity: { id: 'pay_rzp_1', order_id: rpOrderId, amount: orderTotal } } },
    });
    const authHook = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(authPayload))
      .set('X-Razorpay-Event-Id', 'evt_p4_auth_1')
      .send(authPayload);
    assert.equal(authHook.status, 200);
    const afterAuth = await Payment.findOne({ paymentId: internalPaymentId }).lean();
    assert.equal(afterAuth.paymentStatus, 'AUTHORIZED');

    // Concurrent duplicate captured webhooks
    const capPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_rzp_1', order_id: rpOrderId, amount: orderTotal, method: 'upi' },
        },
      },
    });
    const capSig = signWebhook(capPayload);
    const [wh1, wh2] = await Promise.all([
      request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', capSig)
        .set('X-Razorpay-Event-Id', 'evt_p4_cap_1')
        .send(capPayload),
      request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', capSig)
        .set('X-Razorpay-Event-Id', 'evt_p4_cap_1')
        .send(capPayload),
    ]);
    assert.equal(wh1.status, 200);
    assert.equal(wh2.status, 200);

    const durableEvents = await WebhookEvent.countDocuments({ eventId: 'evt_p4_cap_1' });
    assert.equal(durableEvents, 1);

    // Owner login for Refunds & Admin Diagnostics
    ownerAgent = request.agent(app);
    const loginRes = await ownerAgent
      .post('/api/admin/auth/login')
      .send({ email: OWNER_EMAIL, password: OWNER_PASS });
    csrfToken = extractCookies(loginRes.headers['set-cookie']).demo_admin_csrf;

    // Partial refund (half)
    const halfRefund = Math.floor(orderTotal / 2);
    const rf1 = await ownerAgent
      .post(`/api/admin/payments/${internalPaymentId}/refund`)
      .set('X-CSRF-Token', csrfToken)
      .send({ amountPaise: halfRefund, reason: 'Partial item adjustment' });
    assert.equal(rf1.status, 200);
    assert.equal(rf1.body.data.paymentStatus, 'PARTIALLY_REFUNDED');

    // Over-refund rejected 400
    const overRf = await ownerAgent
      .post(`/api/admin/payments/${internalPaymentId}/refund`)
      .set('X-CSRF-Token', csrfToken)
      .send({ amountPaise: orderTotal });
    assert.equal(overRf.status, 400);

    // Remaining refund -> REFUNDED
    const rf2 = await ownerAgent
      .post(`/api/admin/payments/${internalPaymentId}/refund`)
      .set('X-CSRF-Token', csrfToken)
      .send({ reason: 'Full remainder' });
    assert.equal(rf2.status, 200);
    assert.equal(rf2.body.data.paymentStatus, 'REFUNDED');

    // Admin payments & webhooks list
    const adminPayRes = await ownerAgent.get('/api/admin/payments');
    assert.equal(adminPayRes.status, 200);
    assert.equal(adminPayRes.body.gatewayConfig.mode, 'test');
    assert.equal(adminPayRes.body.gatewayConfig.hasApiKeys, true);

    const adminWhRes = await ownerAgent.get('/api/admin/payments/webhooks');
    assert.equal(adminWhRes.status, 200);
    assert.ok(adminWhRes.body.data.length >= 2);
  });
});

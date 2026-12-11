import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { createApp } from '../app.js';
import { initSocketServer } from '../services/socketService.js';
import { seedDatabase } from '../seeds/seedData.js';
import { bootstrapOwner } from '../seeds/seedOwner.js';
import { Table } from '../models/Table.js';
import { MenuItem } from '../models/MenuItem.js';
import { TableSession } from '../models/TableSession.js';
import { Payment } from '../models/Payment.js';
import { setRazorpayClientForTesting } from '../services/paymentService.js';
import { expireInactiveSessions } from '../services/tableSessionService.js';

let mongod;
let httpServer;
let baseUrl;
let app;

const OWNER_EMAIL = 'owner-p3@democafe.test';
const OWNER_PASS = 'Phase3Owner#2026!';
const TEST_RP_SECRET = 'rzp_test_secret_123456';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_secret_123456';

const signRazorpayCheckout = (orderId, paymentId) =>
  crypto
    .createHmac('sha256', TEST_RP_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

const signWebhook = (rawBody) =>
  crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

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
  process.env.RAZORPAY_MODE = 'test';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key_123';
  process.env.RAZORPAY_KEY_SECRET = TEST_RP_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  let rpOrderCounter = 1;
  setRazorpayClientForTesting({
    orders: {
      create: async (opts) => ({
        id: `order_test_${rpOrderCounter++}`,
        amount: opts.amount,
        currency: opts.currency,
        receipt: opts.receipt,
      }),
    },
    qrCode: {
      create: async () => {
        const err = new Error('QR not enabled on test merchant');
        err.error = { description: 'QR feature not enabled for test account' };
        throw err;
      },
    },
  });

  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await seedDatabase({ clientUrl: 'http://localhost:5173' });
  await bootstrapOwner({ email: OWNER_EMAIL, password: OWNER_PASS, name: 'Phase3 Owner' });

  app = createApp();
  httpServer = http.createServer(app);
  initSocketServer(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  setRazorpayClientForTesting(null);
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 3 Socket.IO, Kitchen, Razorpay & TableSession Tests', () => {
  let ownerAgent;
  let csrfToken;
  let kitchenToken;
  let tableT01;
  let tableT02;
  let item1;
  let item2;
  let activeSessionToken;
  let order1;
  let order2;

  it('1. Kitchen rejects unauthorized access and pairs via Owner-issued pairing code', async () => {
    const unauthRes = await request(app).get('/api/kitchen/orders');
    assert.equal(unauthRes.status, 401);

    ownerAgent = request.agent(app);
    const loginRes = await ownerAgent
      .post('/api/admin/auth/login')
      .send({ email: OWNER_EMAIL, password: OWNER_PASS });
    assert.equal(loginRes.status, 200);
    csrfToken = extractCookies(loginRes.headers['set-cookie']).demo_admin_csrf;

    const codeRes = await ownerAgent
      .post('/api/admin/settings/kitchen-devices')
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceName: 'Test Kitchen Monitor' });
    assert.equal(codeRes.status, 201);
    const { pairingCode } = codeRes.body.data;

    const pairRes = await request(app)
      .post('/api/kitchen/pair')
      .send({ pairingCode });
    assert.equal(pairRes.status, 200);
    kitchenToken = pairRes.body.data.kitchenToken;
    assert.ok(kitchenToken);

    // Kitchen token CANNOT access owner-only admin routes
    const adminRes = await request(app)
      .get('/api/admin/analytics/overview')
      .set('X-Kitchen-Token', kitchenToken);
    assert.equal(adminRes.status, 401);
  });

  it('2. Socket.IO rejects unauthorized kitchen:subscribe and delivers real-time order events', async () => {
    tableT01 = await Table.findOne({ tableNumber: 'T01' });
    tableT02 = await Table.findOne({ tableNumber: 'T02' });
    const items = await MenuItem.find({ isAvailable: true }).limit(2);
    item1 = items[0];
    item2 = items[1];

    // Unauthorized socket cannot subscribe to kitchen
    const publicSocket = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise((resolve) => publicSocket.on('connect', resolve));
    const unauthAck = await new Promise((resolve) =>
      publicSocket.emit('kitchen:subscribe', {}, resolve)
    );
    assert.equal(unauthAck.success, false);
    publicSocket.disconnect();

    // Authorized kitchen socket subscribes & receives order:new
    const kitchenSocket = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { kitchenToken },
    });
    await new Promise((resolve) => kitchenSocket.on('connect', resolve));
    const authAck = await new Promise((resolve) =>
      kitchenSocket.emit('kitchen:subscribe', {}, resolve)
    );
    assert.equal(authAck.success, true);

    const newOrderPromise = new Promise((resolve) => kitchenSocket.once('order:new', resolve));

    // Customer scans T01 QR -> gets active sessionToken
    const valRes = await request(app).get(`/api/tables/validate/${tableT01.qrToken}`);
    assert.equal(valRes.status, 200);
    activeSessionToken = valRes.body.data.sessionToken;

    // Customer places Order #1
    const ord1Res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: tableT01.qrToken,
        sessionToken: activeSessionToken,
        items: [{ menuItemId: String(item1._id), quantity: 2 }],
      });
    assert.equal(ord1Res.status, 201);
    order1 = ord1Res.body.data;

    const socketOrder = await newOrderPromise;
    assert.equal(socketOrder.orderNumber, order1.orderNumber);
    assert.equal(socketOrder.tableNumber, 'T01');

    // Customer places Order #2 on SAME TableSession (separate ticket!)
    const ord2Res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: tableT01.qrToken,
        sessionToken: activeSessionToken,
        items: [{ menuItemId: String(item2._id), quantity: 1 }],
      });
    assert.equal(ord2Res.status, 201);
    order2 = ord2Res.body.data;

    // Verify Kitchen lists both orders separately
    const kitchenList = await request(app)
      .get('/api/kitchen/orders')
      .set('X-Kitchen-Token', kitchenToken);
    assert.equal(kitchenList.status, 200);
    assert.equal(kitchenList.body.data.activeOrders.length, 2);

    // Customer subscribes to Order #1 live updates
    const customerSocket = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise((resolve) => customerSocket.on('connect', resolve));
    const custAck = await new Promise((resolve) =>
      customerSocket.emit('customer:subscribe-order', { orderNumber: order1.orderNumber }, resolve)
    );
    assert.equal(custAck.success, true);

    // Invalid transition (new -> ready) must fail 400
    const badTransition = await request(app)
      .patch(`/api/kitchen/orders/${order1.id}/status`)
      .set('X-Kitchen-Token', kitchenToken)
      .send({ orderStatus: 'ready' });
    assert.equal(badTransition.status, 400);

    // Valid transition (new -> accepted) emits to customer
    const statusUpdatePromise = new Promise((resolve) =>
      customerSocket.once('order:updated', resolve)
    );
    const acceptRes = await request(app)
      .patch(`/api/kitchen/orders/${order1.id}/status`)
      .set('X-Kitchen-Token', kitchenToken)
      .send({ orderStatus: 'accepted' });
    assert.equal(acceptRes.status, 200);

    const custUpdate = await statusUpdatePromise;
    assert.equal(custUpdate.orderStatus, 'accepted');

    kitchenSocket.disconnect();
    customerSocket.disconnect();
  });

  it('3. Combined TableSession billing supports partial payment, signature verification, and full settlement', async () => {
    const billRes = await request(app).get(`/api/payments/session-bill/${activeSessionToken}`);
    assert.equal(billRes.status, 200);
    const expectedTotal = order1.totalPaise + order2.totalPaise;
    assert.equal(billRes.body.data.session.totalOrderAmountPaise, expectedTotal);
    assert.equal(billRes.body.data.session.outstandingBalancePaise, expectedTotal);

    // Partial payment for Order #1 amount
    const partialOrderRes = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken: activeSessionToken, amountPaise: order1.totalPaise });
    assert.equal(partialOrderRes.status, 201);
    const rpOrder1 = partialOrderRes.body.data.razorpayOrderId;

    // Invalid signature rejected 400 and marks that attempt FAILED
    const badSigRes = await request(app)
      .post('/api/payments/verify')
      .send({
        razorpayOrderId: rpOrder1,
        razorpayPaymentId: 'pay_test_1',
        razorpaySignature: 'invalid_sig',
      });
    assert.equal(badSigRes.status, 400);

    // Retry creates a fresh payment order; valid signature settles Order #1, keeps Order #2 outstanding
    const retryOrderRes = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken: activeSessionToken, amountPaise: order1.totalPaise });
    assert.equal(retryOrderRes.status, 201);
    const rpOrder1Retry = retryOrderRes.body.data.razorpayOrderId;

    const validSig1 = signRazorpayCheckout(rpOrder1Retry, 'pay_test_1');
    const verifyRes1 = await request(app)
      .post('/api/payments/verify')
      .send({
        razorpayOrderId: rpOrder1Retry,
        razorpayPaymentId: 'pay_test_1',
        razorpaySignature: validSig1,
      });
    assert.equal(verifyRes1.status, 200);
    assert.equal(verifyRes1.body.data.paymentStatus, 'PAID');
    assert.equal(verifyRes1.body.data.outstandingBalancePaise, order2.totalPaise);

    // Remaining balance paid via verified Razorpay webhook
    const remOrderRes = await request(app)
      .post('/api/payments/create-order')
      .send({ sessionToken: activeSessionToken });
    assert.equal(remOrderRes.status, 201);
    assert.equal(remOrderRes.body.data.amountPaise, order2.totalPaise);
    const rpOrder2 = remOrderRes.body.data.razorpayOrderId;

    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_2',
            order_id: rpOrder2,
            amount: order2.totalPaise,
            method: 'upi',
          },
        },
      },
    });

    // Unsigned webhook rejected
    const badWebhook = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(webhookPayload);
    assert.equal(badWebhook.status, 400);

    // Signed webhook accepted
    const goodSig = signWebhook(webhookPayload);
    const goodWebhook = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', goodSig)
      .set('X-Razorpay-Event-Id', 'evt_test_001')
      .send(webhookPayload);
    assert.equal(goodWebhook.status, 200);
    assert.equal(goodWebhook.body.processed, true);

    // Duplicate webhook idempotently ignored
    const dupWebhook = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', goodSig)
      .set('X-Razorpay-Event-Id', 'evt_test_001')
      .send(webhookPayload);
    assert.equal(dupWebhook.status, 200);
    assert.equal(dupWebhook.body.duplicate, true);

    const settledBill = await request(app).get(`/api/payments/session-bill/${activeSessionToken}`);
    assert.equal(settledBill.body.data.session.outstandingBalancePaise, 0);
    assert.equal(settledBill.body.data.session.status, 'SETTLED');
  });

  it('4. Settled session closes once all orders are served, and next QR scan creates a fresh session', async () => {
    // Advance order1 (accepted -> preparing -> ready -> served) and order2 (new -> accepted -> preparing -> ready -> served)
    for (const next of ['preparing', 'ready', 'served']) {
      const r = await request(app)
        .patch(`/api/kitchen/orders/${order1.id}/status`)
        .set('X-Kitchen-Token', kitchenToken)
        .send({ orderStatus: next });
      assert.equal(r.status, 200);
    }
    for (const next of ['accepted', 'preparing', 'ready', 'served']) {
      const r = await request(app)
        .patch(`/api/kitchen/orders/${order2.id}/status`)
        .set('X-Kitchen-Token', kitchenToken)
        .send({ orderStatus: next });
      assert.equal(r.status, 200);
    }

    const closedSession = await TableSession.findOne({ sessionToken: activeSessionToken }).lean();
    assert.equal(closedSession.status, 'CLOSED');

    // New customer scanning T01 permanent QR gets a brand-new ACTIVE session
    const nextScan = await request(app).get(`/api/tables/validate/${tableT01.qrToken}`);
    assert.equal(nextScan.status, 200);
    assert.notEqual(nextScan.body.data.sessionToken, activeSessionToken);
    assert.equal(nextScan.body.data.sessionStatus, 'ACTIVE');
  });

  it('5. Inactivity expiry preserves unpaid balance as EXPIRED_PENDING_PAYMENT', async () => {
    const scanT02 = await request(app).get(`/api/tables/validate/${tableT02.qrToken}`);
    const t02SessionToken = scanT02.body.data.sessionToken;

    await request(app)
      .post('/api/orders')
      .send({
        tableToken: tableT02.qrToken,
        sessionToken: t02SessionToken,
        items: [{ menuItemId: String(item1._id), quantity: 1 }],
      });

    // Simulate inactivity timeout
    await TableSession.updateOne(
      { sessionToken: t02SessionToken },
      { $set: { expiresAt: new Date(Date.now() - 60000) } }
    );

    await expireInactiveSessions();

    const expiredSession = await TableSession.findOne({ sessionToken: t02SessionToken }).lean();
    assert.equal(expiredSession.status, 'EXPIRED_PENDING_PAYMENT');
    assert.ok(expiredSession.outstandingBalancePaise > 0);
  });
});

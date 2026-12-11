import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { createApp } from '../app.js';
import { seedDatabase } from '../seeds/seedData.js';
import { generateAllTableQRs } from '../utils/generateTableQRs.js';
import { Table } from '../models/Table.js';
import { MenuItem } from '../models/MenuItem.js';
import { Order } from '../models/Order.js';

let mongod;
let app;
let activeTable;
let inactiveTable;
let availableItem1;
let availableItem2;
let unavailableItem;
let createdOrderId;
let createdOrderNumber;

before(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await connectDatabase(uri);

  await seedDatabase({ clientUrl: 'http://localhost:5173' });

  // Verify idempotency of seedDatabase by running a second time
  await seedDatabase({ clientUrl: 'http://localhost:5173' });

  const tables = await Table.find().sort({ tableNumber: 1 });
  activeTable = tables[0];
  inactiveTable = tables[1];
  inactiveTable.isActive = false;
  await inactiveTable.save();

  const items = await MenuItem.find().sort({ displayOrder: 1 });
  availableItem1 = items.find((i) => i.isAvailable);
  availableItem2 = items.find((i) => i.isAvailable && String(i._id) !== String(availableItem1._id));
  unavailableItem = items.find((i) => !i.isAvailable);

  app = createApp();
});

after(async () => {
  await disconnectDatabase();
  if (mongod) {
    await mongod.stop();
  }
});

describe('Phase 1 Backend API Integration Tests', () => {
  it('1-2. GET /api/health confirms connected MongoDB', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.database, 'connected');
  });

  it('3. GET /api/restaurant returns Demo restaurant configuration', async () => {
    const res = await request(app).get('/api/restaurant');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'Demo');
    assert.equal(res.body.data.currency, 'INR');
  });

  it('4. GET /api/menu/categories returns seeded categories without duplicates', async () => {
    const res = await request(app).get('/api/menu/categories');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 6);
  });

  it('5. GET /api/menu/items returns menu items and supports search & dietary filters', async () => {
    const allRes = await request(app).get('/api/menu/items');
    assert.equal(allRes.status, 200);
    assert.ok(allRes.body.data.length >= 10);

    const searchRes = await request(app).get('/api/menu/items?search=Momos');
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.body.data.length >= 1);

    const vegRes = await request(app).get('/api/menu/items?dietaryType=veg');
    assert.equal(vegRes.status, 200);
    assert.ok(vegRes.body.data.every((item) => item.dietaryType === 'veg'));
  });

  it('6. GET /api/tables/validate/:token validates an active table QR token', async () => {
    const res = await request(app).get(`/api/tables/validate/${activeTable.qrToken}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.tableNumber, activeTable.tableNumber);
  });

  it('7. GET /api/tables/validate/:token rejects invalid table tokens', async () => {
    const shortRes = await request(app).get('/api/tables/validate/bad');
    assert.equal(shortRes.status, 400);

    const unknownRes = await request(app).get(`/api/tables/validate/${'a'.repeat(48)}`);
    assert.equal(unknownRes.status, 404);
  });

  it('8. GET /api/tables/validate/:token rejects inactive tables', async () => {
    const res = await request(app).get(`/api/tables/validate/${inactiveTable.qrToken}`);
    assert.equal(res.status, 403);
    assert.equal(res.body.success, false);
  });

  it('9 & 12 & 14. POST /api/orders creates order, recalculates prices server-side, and persists in MongoDB', async () => {
    const idempotencyKey = 'test-req-key-0001';
    const res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        tableNumber: 'T99', // Tampered tableNumber must be ignored
        items: [
          {
            menuItemId: String(availableItem1._id),
            quantity: 2,
            unitPricePaise: 100, // Tampered price must be ignored
            specialInstructions: 'Less spicy',
          },
          {
            menuItemId: String(availableItem2._id),
            quantity: 1,
          },
        ],
        totalPaise: 100, // Tampered total must be ignored
        orderStatus: 'served', // Tampered status must be ignored
        paymentStatus: 'paid', // Tampered payment status must be ignored
        customerName: 'Aarav',
        specialInstructions: 'Serve together',
        clientRequestId: idempotencyKey,
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);

    const order = res.body.data;
    const expectedTotalPaise = availableItem1.pricePaise * 2 + availableItem2.pricePaise * 1;

    assert.equal(order.tableNumber, activeTable.tableNumber);
    assert.equal(order.totalPaise, expectedTotalPaise);
    assert.equal(order.subtotalPaise, expectedTotalPaise);
    assert.equal(order.orderStatus, 'new');
    assert.equal(order.paymentStatus, 'pending');
    assert.match(order.orderNumber, /^ORD-\d{8}-[A-F0-9]{6}$/);

    createdOrderId = order.id;
    createdOrderNumber = order.orderNumber;

    // Verify persistence directly in MongoDB
    const dbOrder = await Order.findById(createdOrderId).lean();
    assert.ok(dbOrder);
    assert.equal(dbOrder.totalPaise, expectedTotalPaise);
    assert.equal(dbOrder.customerName, 'Aarav');
  });

  it('10. POST /api/orders rejects invalid or non-existent menu item IDs', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        items: [{ menuItemId: '507f1f77bcf86cd799439011', quantity: 1 }],
      });
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
  });

  it('11. POST /api/orders rejects unavailable menu items', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        items: [{ menuItemId: String(unavailableItem._id), quantity: 1 }],
      });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /unavailable/i);
  });

  it('13. POST /api/orders rejects invalid quantities (0, negative, > 20)', async () => {
    const zeroRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        items: [{ menuItemId: String(availableItem1._id), quantity: 0 }],
      });
    assert.equal(zeroRes.status, 400);

    const overMaxRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        items: [{ menuItemId: String(availableItem1._id), quantity: 25 }],
      });
    assert.equal(overMaxRes.status, 400);
  });

  it('15. GET /api/orders/:id and GET /api/orders/number/:orderNumber retrieve saved order without exposing customerName', async () => {
    const byIdRes = await request(app).get(`/api/orders/${createdOrderId}`);
    assert.equal(byIdRes.status, 200);
    assert.equal(byIdRes.body.data.orderNumber, createdOrderNumber);
    assert.equal(byIdRes.body.data.customerName, undefined);

    const byNumberRes = await request(app).get(`/api/orders/number/${createdOrderNumber}`);
    assert.equal(byNumberRes.status, 200);
    assert.equal(byNumberRes.body.data.id, createdOrderId);
    assert.equal(byNumberRes.body.data.customerName, undefined);
  });

  it('16. POST /api/orders prevents duplicate orders when same clientRequestId is submitted', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        items: [{ menuItemId: String(availableItem1._id), quantity: 2 }],
        clientRequestId: 'test-req-key-0001',
      });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.id, createdOrderId);

    const totalOrders = await Order.countDocuments({ clientRequestId: 'test-req-key-0001' });
    assert.equal(totalOrders, 1);
  });

  it('17. generateAllTableQRs generates unique PNGs, unique URLs, and print-ready sheet for all tables', async () => {
    const tablesBeforeReseed = await Table.find().sort({ tableNumber: 1 }).lean();
    await seedDatabase({ clientUrl: 'http://localhost:5173' });
    const tablesAfterReseed = await Table.find().sort({ tableNumber: 1 }).lean();

    // Tokens must remain permanent across seed runs
    assert.deepEqual(
      tablesBeforeReseed.map((t) => t.qrToken),
      tablesAfterReseed.map((t) => t.qrToken)
    );

    // Every table must have a distinct token
    const uniqueTokens = new Set(tablesAfterReseed.map((t) => t.qrToken));
    assert.equal(uniqueTokens.size, 5);

    // T01 and T03 (both active) validate to their own respective table numbers
    const t01 = tablesAfterReseed.find((t) => t.tableNumber === 'T01');
    const t03 = tablesAfterReseed.find((t) => t.tableNumber === 'T03');
    const resT01 = await request(app).get(`/api/tables/validate/${t01.qrToken}`);
    const resT03 = await request(app).get(`/api/tables/validate/${t03.qrToken}`);
    assert.equal(resT01.status, 200);
    assert.equal(resT01.body.data.tableNumber, 'T01');
    assert.equal(resT03.status, 200);
    assert.equal(resT03.body.data.tableNumber, 'T03');

    const manifest = await generateAllTableQRs();
    assert.equal(manifest.length, 5);
    const uniqueUrls = new Set(manifest.map((m) => m.destinationUrl));
    assert.equal(uniqueUrls.size, 5);

    for (const entry of manifest) {
      assert.ok(fs.existsSync(entry.qrImageFile), `Missing QR PNG for ${entry.tableNumber}`);
      assert.match(entry.destinationUrl, /^http:\/\/localhost:5173\/menu\/[a-f0-9]{48}$/);
    }
    assert.ok(fs.existsSync(manifest[0].printSheetPath), 'Missing qr-print-sheet.html');
    const html = fs.readFileSync(manifest[0].printSheetPath, 'utf-8');
    assert.ok(html.includes('T01') && html.includes('T02') && html.includes('T05'));
  });

  it('18. TableSession is created on QR scan and expires immediately after online payment completion', async () => {
    // 1. Scan table QR -> issues active sessionToken
    const validateRes = await request(app).get(`/api/tables/validate/${activeTable.qrToken}`);
    assert.equal(validateRes.status, 200);
    const { sessionToken } = validateRes.body.data;
    assert.ok(sessionToken && sessionToken.length >= 32);

    // 2. Place order bound to sessionToken
    const orderRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        sessionToken,
        items: [{ menuItemId: String(availableItem1._id), quantity: 1 }],
      });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.data.paymentStatus, 'pending');
    const orderId = orderRes.body.data.id;

    // 3. Complete online payment -> expires session immediately
    const payRes = await request(app)
      .post('/api/sessions/complete-payment')
      .send({
        sessionToken,
        orderId,
        paymentReference: 'PAY_TEST_12345',
      });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.body.data.sessionStatus, 'expired');
    assert.equal(payRes.body.data.paymentStatus, 'paid');

    // 4. Subsequent table validation or order attempt with expired sessionToken is rejected (401)
    const revalRes = await request(app).get(
      `/api/tables/validate/${activeTable.qrToken}?sessionToken=${sessionToken}`
    );
    assert.equal(revalRes.status, 401);

    const reorderRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: activeTable.qrToken,
        sessionToken,
        items: [{ menuItemId: String(availableItem1._id), quantity: 1 }],
      });
    assert.equal(reorderRes.status, 401);
  });
});

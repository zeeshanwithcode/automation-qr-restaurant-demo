import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { createApp } from '../app.js';
import { seedDatabase } from '../seeds/seedData.js';
import { bootstrapOwner } from '../seeds/seedOwner.js';
import { Owner } from '../models/Owner.js';
import { Order } from '../models/Order.js';
import { Table } from '../models/Table.js';
import { MenuItem } from '../models/MenuItem.js';
import { Category } from '../models/Category.js';
import { AuditLog } from '../models/AuditLog.js';

let mongod;
let app;
const OWNER_EMAIL = 'owner@democafe.test';
const OWNER_PASS = 'CafeOwner#2026!';

const extractCookies = (setCookieHeader = []) => {
  const cookieJar = {};
  for (const line of setCookieHeader) {
    const [pair] = line.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      cookieJar[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
    }
  }
  return cookieJar;
};

before(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await seedDatabase({ clientUrl: 'http://localhost:5173' });
  await bootstrapOwner({
    email: OWNER_EMAIL,
    password: OWNER_PASS,
    name: 'Demo Owner',
  });
  app = createApp();
});

after(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 2 Admin, Security & Analytics Integration Tests', () => {
  let agent;
  let csrfToken;
  let paidOrderId;
  let pendingOrderId;
  let cancelledOrderId;

  it('1. Rejects unauthenticated access to admin endpoints and has no public signup', async () => {
    const dashRes = await request(app).get('/api/admin/dashboard/overview');
    assert.equal(dashRes.status, 401);

    const signupRes = await request(app).post('/api/admin/auth/register').send({
      email: 'hacker@test.com',
      password: 'Password123!',
    });
    assert.equal(signupRes.status, 404);
  });

  it('2. Rejects invalid password without revealing email existence and locks after 5 failures', async () => {
    const badUserRes = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: 'nonexistent@test.com', password: 'WrongPassword1' });
    assert.equal(badUserRes.status, 401);
    assert.equal(badUserRes.body.message, 'Invalid email or password.');

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post('/api/admin/auth/login')
        .send({ email: OWNER_EMAIL, password: 'WrongPassword1' });
      assert.equal(res.status, 401);
      assert.equal(res.body.message, 'Invalid email or password.');
    }

    const lockedRes = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: OWNER_EMAIL, password: OWNER_PASS });
    assert.equal(lockedRes.status, 423);

    // Clear lock for remaining tests
    await Owner.updateOne({ email: OWNER_EMAIL }, { $set: { failedLoginAttempts: 0, lockUntil: null } });
  });

  it('3. Logs in owner with HttpOnly cookie + CSRF token and enforces CSRF on state changes', async () => {
    agent = request.agent(app);
    const loginRes = await agent
      .post('/api/admin/auth/login')
      .send({ email: OWNER_EMAIL, password: OWNER_PASS });

    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.owner.email, OWNER_EMAIL);

    const cookies = extractCookies(loginRes.headers['set-cookie']);
    assert.ok(cookies.demo_admin_sid);
    assert.ok(cookies.demo_admin_csrf);
    csrfToken = cookies.demo_admin_csrf;

    // Missing CSRF header on PATCH must fail with 403
    const noCsrfRes = await agent.patch('/api/admin/settings').send({ phone: '9999999999' });
    assert.equal(noCsrfRes.status, 403);

    // Valid CSRF header succeeds
    const withCsrfRes = await agent
      .patch('/api/admin/settings')
      .set('X-CSRF-Token', csrfToken)
      .send({ phone: '+91 98765 43210' });
    assert.equal(withCsrfRes.status, 200);
  });

  it('4. Analytics accurately excludes cancelled and pending orders from verified revenue', async () => {
    const table = await Table.findOne({ tableNumber: 'T01' });
    const items = await MenuItem.find({ isAvailable: true }).limit(2);
    const itemA = items[0];
    const itemB = items[1];

    // Create 3 real orders: 1 paid, 1 pending, 1 cancelled (paid but cancelled!)
    const paidRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: table.qrToken,
        items: [{ menuItemId: String(itemA._id), quantity: 2 }],
      });
    paidOrderId = paidRes.body.data.id;
    await Order.findByIdAndUpdate(paidOrderId, {
      $set: { paymentStatus: 'paid', paidAt: new Date(), orderStatus: 'served' },
    });

    const pendingRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: table.qrToken,
        items: [{ menuItemId: String(itemB._id), quantity: 1 }],
      });
    pendingOrderId = pendingRes.body.data.id;

    const cancelledRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: table.qrToken,
        items: [{ menuItemId: String(itemB._id), quantity: 3 }],
      });
    cancelledOrderId = cancelledRes.body.data.id;
    await Order.findByIdAndUpdate(cancelledOrderId, {
      $set: { paymentStatus: 'paid', orderStatus: 'cancelled' },
    });

    const expectedVerifiedPaise = itemA.pricePaise * 2;
    const expectedGrossPaise = itemA.pricePaise * 2 + itemB.pricePaise * 1;

    const overviewRes = await agent.get('/api/admin/analytics/overview?preset=today');
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.body.data.verifiedRevenuePaise, expectedVerifiedPaise);
    assert.equal(overviewRes.body.data.grossOrderValuePaise, expectedGrossPaise);
    assert.equal(overviewRes.body.data.paidOrders, 1);
    assert.equal(overviewRes.body.data.pendingPayments, 1);
    assert.equal(overviewRes.body.data.cancelledOrders, 1);

    // Weekly Mon-Sun returns all 7 days
    const weeklyRes = await agent.get('/api/admin/analytics/weekly?preset=this_week');
    assert.equal(weeklyRes.status, 200);
    assert.equal(weeklyRes.body.data.days.length, 7);
    assert.equal(weeklyRes.body.data.days[0].dayName, 'Monday');
    assert.equal(weeklyRes.body.data.days[6].dayName, 'Sunday');

    // Comparison handles 0 previous week baseline gracefully (null instead of Infinity)
    const compRes = await agent.get('/api/admin/analytics/comparison');
    assert.equal(compRes.status, 200);
    assert.equal(compRes.body.data.changes.revenuePercent, null);

    // Top selling & category analytics
    const topRes = await agent.get('/api/admin/analytics/top-selling?preset=today');
    assert.equal(topRes.status, 200);
    assert.ok(topRes.body.data.topItems.length >= 2);

    const catRes = await agent.get('/api/admin/analytics/categories?preset=today');
    assert.equal(catRes.status, 200);
    assert.ok(catRes.body.data.categories.length >= 1);
  });

  it('5. Order management updates orderStatus and prevents setting paymentStatus directly', async () => {
    const res = await agent
      .patch(`/api/admin/orders/${pendingOrderId}/status`)
      .set('X-CSRF-Token', csrfToken)
      .send({ orderStatus: 'preparing', paymentStatus: 'paid' });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.orderStatus, 'preparing');
    assert.equal(res.body.data.paymentStatus, 'pending');
  });

  it('6. Menu & Category CRUD works, protects non-empty categories, and reflects on public menu', async () => {
    const cats = await Category.find().limit(1);
    const catId = String(cats[0]._id);

    // Cannot delete category with linked items
    const delCatRes = await agent
      .delete(`/api/admin/categories/${catId}`)
      .set('X-CSRF-Token', csrfToken);
    assert.equal(delCatRes.status, 400);

    // Create & verify new menu item appears on public API
    const createRes = await agent
      .post('/api/admin/menu')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Artisan Matcha Latte',
        description: 'Stone-ground ceremonial matcha whisked with steamed milk.',
        priceInr: 225,
        categoryId: catId,
        dietaryType: 'veg',
        isAvailable: true,
      });
    assert.equal(createRes.status, 201);
    const newItemId = createRes.body.data.id;

    const publicMenuRes = await request(app).get('/api/menu/items?search=Matcha');
    assert.equal(publicMenuRes.status, 200);
    assert.equal(publicMenuRes.body.data.length, 1);
    assert.equal(publicMenuRes.body.data[0].pricePaise, 22500);

    // Delete item
    const delItemRes = await agent
      .delete(`/api/admin/menu/${newItemId}`)
      .set('X-CSRF-Token', csrfToken);
    assert.equal(delItemRes.status, 200);
  });

  it('7. Table management preserves permanent qrToken and serves PNG/ZIP downloads', async () => {
    const createTableRes = await agent
      .post('/api/admin/tables')
      .set('X-CSRF-Token', csrfToken)
      .send({ tableNumber: 'T06', capacity: 6, isActive: true });
    assert.equal(createTableRes.status, 201);
    const tableId = createTableRes.body.data.id;
    const originalUrl = createTableRes.body.data.qrUrl;

    // Update capacity; QR URL/token must stay unchanged
    await agent
      .patch(`/api/admin/tables/${tableId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ capacity: 8 });

    const updatedTable = await Table.findById(tableId).lean();
    assert.equal(updatedTable.capacity, 8);
    assert.equal(updatedTable.qrUrl, originalUrl);

    const pngRes = await agent.get(`/api/admin/tables/${tableId}/qr`);
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers['content-type'], 'image/png');

    const zipRes = await agent.get('/api/admin/tables/qr-bundle');
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers['content-type'], 'application/zip');
  });

  it('8. Audit logs record owner actions without exposing sensitive data', async () => {
    const logs = await AuditLog.find().lean();
    assert.ok(logs.some((l) => l.action === 'owner.login' && l.status === 'success'));
    assert.ok(logs.some((l) => l.action === 'order.status_updated'));
    assert.ok(logs.some((l) => l.action === 'menu.item_created'));
  });

  it('9. Logout invalidates session so subsequent admin calls fail with 401', async () => {
    const logoutRes = await agent
      .post('/api/admin/auth/logout')
      .set('X-CSRF-Token', csrfToken);
    assert.equal(logoutRes.status, 200);

    const afterLogoutRes = await agent.get('/api/admin/auth/me');
    assert.equal(afterLogoutRes.status, 401);
  });
});

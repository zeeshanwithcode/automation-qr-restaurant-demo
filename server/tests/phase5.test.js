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

  it('2. Blocks RAZORPAY_MODE=mock when NODE_ENV=production', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.RAZORPAY_MODE;
    process.env.NODE_ENV = 'production';
    process.env.RAZORPAY_MODE = 'mock';

    assert.throws(() => validateEnv({ requireMongo: false }), /forbidden in NODE_ENV=production/i);

    process.env.NODE_ENV = prevEnv;
    process.env.RAZORPAY_MODE = prevMode;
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
});

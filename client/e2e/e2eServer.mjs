import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../server/package.json', import.meta.url));
const { MongoMemoryServer } = require('mongodb-memory-server');

import { connectDatabase } from '../../server/config/db.js';
import { createApp } from '../../server/app.js';
import { initSocketServer } from '../../server/services/socketService.js';
import { seedDatabase } from '../../server/seeds/seedData.js';
import { bootstrapOwner } from '../../server/seeds/seedOwner.js';

process.env.NODE_ENV = 'development';
process.env.RAZORPAY_MODE = 'mock';
process.env.CLIENT_URL = 'http://127.0.0.1:5174';

const cachedBinary = path.resolve(
  'c:/Automation demo/server/node_modules/.cache/mongodb-memory-server/mongod-x64-win32-7.0.24.exe'
);

const mongod = await MongoMemoryServer.create(
  fs.existsSync(cachedBinary) ? { binary: { systemBinary: cachedBinary } } : {}
);
await connectDatabase(mongod.getUri());
const seeded = await seedDatabase({ clientUrl: 'http://127.0.0.1:5174' });
await bootstrapOwner({
  email: 'e2e-owner@democafe.test',
  password: 'E2eOwnerPassword#1',
  name: 'E2E Owner',
});

const app = createApp();
const httpServer = http.createServer(app);
initSocketServer(httpServer);

// Write T01 token to a temp JSON file for Playwright tests
const infoPath = path.resolve('c:/Automation demo/client/e2e/.e2e-state.json');
fs.writeFileSync(
  infoPath,
  JSON.stringify({
    tableT01Token: seeded.tables[0].qrToken,
    ownerEmail: 'e2e-owner@democafe.test',
    ownerPassword: 'E2eOwnerPassword#1',
  }),
  'utf-8'
);

httpServer.listen(5001, '127.0.0.1', () => {
  console.log('E2E_BACKEND_READY=5001');
});

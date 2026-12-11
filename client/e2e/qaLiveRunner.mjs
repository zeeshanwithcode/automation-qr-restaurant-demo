import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from '../../server/node_modules/dotenv/lib/main.js';
import mongoose from '../../server/node_modules/mongoose/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const SERVER_DIR = path.join(ROOT_DIR, 'server');
const CLIENT_DIR = path.join(ROOT_DIR, 'client');
const STATE_PATH = path.join(__dirname, '.qa-live-state.json');

const buildIsolatedAtlasUri = (rawUri) => {
  if (!rawUri) {
    throw new Error('MONGODB_URI missing in server/.env');
  }
  const url = new URL(rawUri);
  url.pathname = '/restaurant_automation_qa_e2e';
  return url.toString();
};

const waitForUrl = async (url, timeoutMs = 30000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Wait and retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
};

const main = async () => {
  const parsedEnv = dotenv.parse(fs.readFileSync(path.join(SERVER_DIR, '.env'), 'utf-8'));
  const qaMongoUri = buildIsolatedAtlasUri(parsedEnv.MONGODB_URI);

  process.env.MONGODB_URI = qaMongoUri;
  process.env.NODE_ENV = 'development';
  process.env.RAZORPAY_MODE = 'mock';
  process.env.CLIENT_URL = 'http://127.0.0.1:5175';

  const { connectDatabase, disconnectDatabase } = await import('../../server/config/db.js');
  const { seedDatabase } = await import('../../server/seeds/seedData.js');
  const { bootstrapOwner } = await import('../../server/seeds/seedOwner.js');
  const { Table } = await import('../../server/models/Table.js');

  await connectDatabase(qaMongoUri);
  await mongoose.connection.dropDatabase();
  await seedDatabase({ skipConnect: true });

  const ownerEmail = 'qa-owner@democafe.test';
  const ownerPassword = 'QaOwnerPass123!';
  await bootstrapOwner({
    email: ownerEmail,
    password: ownerPassword,
    name: 'QA Demo Owner',
  });

  const t01 = await Table.findOne({ tableNumber: 'T01' });
  fs.writeFileSync(
    STATE_PATH,
    JSON.stringify({
      tableT01Token: t01.qrToken,
      ownerEmail,
      ownerPassword,
    })
  );
  await disconnectDatabase();

  let backendProc;
  let frontendProc;
  let exitCode = 1;

  try {
    backendProc = spawn('node', ['server.js'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: '5002',
        NODE_ENV: 'development',
        MONGODB_URI: qaMongoUri,
        CLIENT_URL: 'http://127.0.0.1:5175',
        RAZORPAY_MODE: 'mock',
      },
      stdio: 'inherit',
    });

    frontendProc = spawn('npx', ['vite', '--port', '5175', '--host', '127.0.0.1'], {
      cwd: CLIENT_DIR,
      shell: true,
      env: {
        ...process.env,
        VITE_API_BASE_URL: 'http://127.0.0.1:5002/api',
      },
      stdio: 'inherit',
    });

    await waitForUrl('http://127.0.0.1:5002/api/health/ready');
    await waitForUrl('http://127.0.0.1:5175');

    exitCode = await new Promise((resolve) => {
      const pw = spawn(
        'npx',
        [
          'playwright',
          'test',
          'e2e/qa-comprehensive.spec.js',
          '--headed',
          '--config=e2e/qa-live.playwright.config.js',
        ],
        {
          cwd: CLIENT_DIR,
          shell: true,
          stdio: 'inherit',
        }
      );
      pw.on('close', (code) => resolve(code ?? 1));
    });
  } finally {
    if (backendProc && !backendProc.killed) {
      backendProc.kill();
    }
    if (frontendProc && !frontendProc.killed) {
      frontendProc.kill();
    }
    try {
      await connectDatabase(qaMongoUri);
      await mongoose.connection.dropDatabase();
      await disconnectDatabase();
    } catch {
      // Ignore cleanup errors
    }
    if (fs.existsSync(STATE_PATH)) {
      fs.unlinkSync(STATE_PATH);
    }
  }

  process.exit(exitCode);
};

main().catch((err) => {
  console.error('QA Live Runner failed:', err.message);
  process.exit(1);
});

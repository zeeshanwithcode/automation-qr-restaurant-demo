import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import QRCode from 'qrcode';
import { env, validateEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { Table } from '../models/Table.js';
import { Restaurant } from '../models/Restaurant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../seeds/qr-codes');

/**
 * Generates printable PNG QR code images and a print-ready HTML sheet
 * for all tables in MongoDB using their permanent qrToken.
 */
export const generateAllTableQRs = async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const tables = await Table.find().sort({ tableNumber: 1 }).lean();
  if (tables.length === 0) {
    throw new Error('No tables found in MongoDB. Run `npm run seed` first.');
  }

  const restaurant = await Restaurant.findOne({ isActive: true }).lean();
  const restaurantName = restaurant?.name || env.restaurantName;

  const manifest = [];
  const baseClientUrl = env.clientUrl.replace(/\/$/, '');

  for (const table of tables) {
    const destinationUrl = `${baseClientUrl}/menu/${table.qrToken}`;
    const fileName = `${table.tableNumber}.png`;
    const filePath = path.join(OUTPUT_DIR, fileName);

    await QRCode.toFile(filePath, destinationUrl, {
      width: 512,
      margin: 2,
      color: {
        dark: '#1C1917',
        light: '#FFFFFF',
      },
    });

    const dataUrl = await QRCode.toDataURL(destinationUrl, {
      width: 360,
      margin: 2,
      color: {
        dark: '#1C1917',
        light: '#FFFFFF',
      },
    });

    manifest.push({
      tableNumber: table.tableNumber,
      isActive: table.isActive,
      qrToken: table.qrToken,
      destinationUrl,
      qrImageFile: filePath,
      dataUrl,
    });
  }

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'qr-manifest.json'),
    JSON.stringify(
      manifest.map(({ dataUrl: _dataUrl, ...rest }) => rest),
      null,
      2
    ),
    'utf-8'
  );

  const cardsHtml = manifest
    .map(
      (entry) => `
      <div class="qr-card">
        <div class="brand">${restaurantName}</div>
        <img src="${entry.dataUrl}" alt="QR Code for ${entry.tableNumber}" />
        <div class="table-label">${entry.tableNumber}</div>
        <div class="url">${entry.destinationUrl}</div>
      </div>`
    )
    .join('\n');

  const printSheetHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${restaurantName} — Table QR Codes</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #1c1917; margin: 24px; }
    h1 { text-align: center; margin-bottom: 24px; font-size: 22px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 20px; }
    .qr-card { background: #fff; border: 1px solid #e7e5e4; border-radius: 16px; padding: 20px; text-align: center; break-inside: avoid; }
    .brand { font-size: 13px; font-weight: 600; color: #78716c; text-transform: uppercase; letter-spacing: 0.08em; }
    .qr-card img { width: 190px; height: 190px; margin: 12px auto; display: block; }
    .table-label { font-size: 22px; font-weight: 700; color: #1c1917; margin-top: 4px; }
    .url { font-size: 10px; color: #78716c; word-break: break-all; margin-top: 8px; }
    @media print { body { background: #fff; margin: 0; } }
  </style>
</head>
<body>
  <h1>${restaurantName} — Printable Table QR Codes</h1>
  <div class="grid">
    ${cardsHtml}
  </div>
</body>
</html>`;

  const printSheetPath = path.join(OUTPUT_DIR, 'qr-print-sheet.html');
  fs.writeFileSync(printSheetPath, printSheetHtml, 'utf-8');

  return manifest.map(({ dataUrl: _dataUrl, ...rest }) => ({
    ...rest,
    printSheetPath,
  }));
};

const isDirectExecution = process.argv[1] && process.argv[1].endsWith('generateTableQRs.js');
if (isDirectExecution) {
  (async () => {
    try {
      validateEnv({ requireMongo: true });
      await connectDatabase();
      const manifest = await generateAllTableQRs();
      console.log('--- Table QR Codes Generated ---');
      manifest.forEach((entry) => {
        console.log(`${entry.tableNumber} (${entry.isActive ? 'active' : 'inactive'}): ${entry.destinationUrl}`);
        console.log(`  -> Saved PNG: ${entry.qrImageFile}`);
      });
      if (manifest[0]?.printSheetPath) {
        console.log(`Print-ready sheet: ${manifest[0].printSheetPath}`);
      }
      await disconnectDatabase();
      process.exit(0);
    } catch (err) {
      console.error('QR generation failed:', err.message);
      await disconnectDatabase();
      process.exit(1);
    }
  })();
}

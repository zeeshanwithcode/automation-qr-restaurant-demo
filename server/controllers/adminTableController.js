import mongoose from 'mongoose';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { Table } from '../models/Table.js';
import { Order } from '../models/Order.js';
import { Restaurant } from '../models/Restaurant.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateTableToken } from '../utils/tokenGenerator.js';
import { logAuditEvent } from '../services/auditService.js';
import { env } from '../config/env.js';

const resolveClientBaseUrl = (req) => {
  const allowed = (process.env.CLIENT_URL || env.clientUrl || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => Boolean(o) && o !== '*');

  const rawOrigin = String(req?.headers?.origin || '').trim().replace(/\/+$/, '');
  if (rawOrigin && allowed.includes(rawOrigin) && !/localhost|127\.0\.0\.1/i.test(rawOrigin)) {
    return rawOrigin;
  }

  const publicOrigin = allowed.find((o) => !/localhost|127\.0\.0\.1/i.test(o));
  return publicOrigin || allowed[0] || 'http://localhost:5173';
};

const buildTableMenuUrl = (qrToken, req) => `${resolveClientBaseUrl(req)}/menu/${qrToken}`;

export const listAdminTables = asyncHandler(async (req, res) => {
  const { search = '' } = req.query;
  const filter = {};
  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.tableNumber = new RegExp(escaped, 'i');
  }

  const tables = await Table.find(filter).sort({ tableNumber: 1 }).lean();

  const tablesWithQr = await Promise.all(
    tables.map(async (t) => {
      const liveUrl = buildTableMenuUrl(t.qrToken, req);
      const qrDataUrl = await QRCode.toDataURL(liveUrl, {
        width: 240,
        margin: 2,
        color: { dark: '#1C1917', light: '#FFFFFF' },
      });
      return {
        id: String(t._id),
        tableNumber: t.tableNumber,
        capacity: t.capacity,
        isActive: t.isActive,
        hasPermanentToken: Boolean(t.qrToken),
        qrUrl: liveUrl,
        qrDataUrl,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      };
    })
  );

  res.status(200).json({
    success: true,
    data: tablesWithQr,
  });
});

export const createAdminTable = asyncHandler(async (req, res) => {
  const { tableNumber, capacity, isActive } = req.body;
  const existing = await Table.findOne({ tableNumber }).lean();
  if (existing) {
    throw new ApiError(409, `Table ${tableNumber} already exists.`);
  }

  const qrToken = generateTableToken();
  const qrUrl = buildTableMenuUrl(qrToken, req);

  const table = await Table.create({
    tableNumber,
    qrToken,
    qrUrl,
    capacity,
    isActive,
  });

  await logAuditEvent({
    action: 'table.created',
    actorEmail: req.owner.email,
    resourceType: 'Table',
    resourceId: table._id,
    status: 'success',
    details: `Created table ${table.tableNumber}`,
    req,
  });

  res.status(201).json({
    success: true,
    data: {
      id: String(table._id),
      tableNumber: table.tableNumber,
      qrUrl: table.qrUrl,
      isActive: table.isActive,
    },
  });
});

export const updateAdminTable = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid table ID.');
  }

  const table = await Table.findById(id);
  if (!table) {
    throw new ApiError(404, 'Table not found.');
  }

  const { tableNumber, capacity, isActive } = req.body;
  if (tableNumber !== undefined && tableNumber !== table.tableNumber) {
    const duplicate = await Table.findOne({ tableNumber, _id: { $ne: id } }).lean();
    if (duplicate) {
      throw new ApiError(409, `Table ${tableNumber} already exists.`);
    }
    table.tableNumber = tableNumber;
  }
  if (capacity !== undefined) table.capacity = capacity;
  if (isActive !== undefined) table.isActive = isActive;

  // Never regenerate qrToken on edit
  await table.save();

  await logAuditEvent({
    action: 'table.updated',
    actorEmail: req.owner.email,
    resourceType: 'Table',
    resourceId: table._id,
    status: 'success',
    details: `Updated table ${table.tableNumber} (active=${table.isActive})`,
    req,
  });

  res.status(200).json({
    success: true,
    data: {
      id: String(table._id),
      tableNumber: table.tableNumber,
      capacity: table.capacity,
      isActive: table.isActive,
    },
  });
});

export const deleteAdminTable = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid table ID.');
  }

  const orderCount = await Order.countDocuments({ table: id });
  if (orderCount > 0) {
    throw new ApiError(
      400,
      `Table has ${orderCount} historical order(s). Deactivate it instead of deleting to preserve order history.`
    );
  }

  const deleted = await Table.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Table not found.');
  }

  await logAuditEvent({
    action: 'table.deleted',
    actorEmail: req.owner.email,
    resourceType: 'Table',
    resourceId: deleted._id,
    status: 'success',
    details: `Deleted table ${deleted.tableNumber}`,
    req,
  });

  res.status(200).json({
    success: true,
    message: `Table ${deleted.tableNumber} deleted.`,
  });
});

export const downloadTableQrPng = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid table ID.');
  }

  const table = await Table.findById(id).lean();
  if (!table) {
    throw new ApiError(404, 'Table not found.');
  }

  const liveUrl = buildTableMenuUrl(table.qrToken, req);
  const pngBuffer = await QRCode.toBuffer(liveUrl, {
    width: 600,
    margin: 2,
    color: { dark: '#1C1917', light: '#FFFFFF' },
  });

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="${table.tableNumber}-QR.png"`);
  res.send(pngBuffer);
});

export const downloadAllTableQrsZip = asyncHandler(async (req, res) => {
  const tables = await Table.find().sort({ tableNumber: 1 }).lean();
  if (tables.length === 0) {
    throw new ApiError(404, 'No tables found.');
  }

  const restaurant = await Restaurant.findOne({ isActive: true }).lean();
  const restaurantName = restaurant?.name || env.restaurantName;

  const zip = new JSZip();
  const cardsHtml = [];

  for (const table of tables) {
    const liveUrl = buildTableMenuUrl(table.qrToken, req);
    const pngBuffer = await QRCode.toBuffer(liveUrl, {
      width: 600,
      margin: 2,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    });
    zip.file(`${table.tableNumber}-QR.png`, pngBuffer);

    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
    cardsHtml.push(`
      <div class="qr-card">
        <div class="brand">${restaurantName}</div>
        <img src="${dataUrl}" alt="${table.tableNumber} QR" />
        <div class="table-label">${table.tableNumber}</div>
        <div class="url">${liveUrl}</div>
      </div>`);
  }

  const printSheet = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${restaurantName} — Table QR Print Sheet</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #faf8f5; color: #1c1917; margin: 24px; }
    h1 { text-align: center; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 20px; }
    .qr-card { background: #fff; border: 1px solid #e7e5e4; border-radius: 16px; padding: 20px; text-align: center; break-inside: avoid; }
    .brand { font-size: 12px; font-weight: 600; color: #78716c; text-transform: uppercase; letter-spacing: 0.08em; }
    .qr-card img { width: 180px; height: 180px; margin: 12px auto; display: block; }
    .table-label { font-size: 22px; font-weight: 700; }
    .url { font-size: 10px; color: #78716c; word-break: break-all; margin-top: 8px; }
    @media print { body { background: #fff; margin: 0; } }
  </style>
</head>
<body>
  <h1>${restaurantName} — Printable Table QR Codes</h1>
  <div class="grid">${cardsHtml.join('\n')}</div>
</body>
</html>`;

  zip.file('qr-print-sheet.html', printSheet);

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="table-qr-codes.zip"');
  res.send(zipBuffer);
});

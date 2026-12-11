import { Table } from '../models/Table.js';
import { TableSession } from '../models/TableSession.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  ACTIVE_SESSION_STATUSES,
  getOrCreateActiveSessionForTable,
} from '../services/tableSessionService.js';

export const validateTableToken = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const trimmedToken = String(token || '').trim();

  if (!trimmedToken || trimmedToken.length < 16) {
    throw new ApiError(400, 'Invalid table QR token format.');
  }

  const table = await Table.findOne({ qrToken: trimmedToken }).lean();
  if (!table) {
    throw new ApiError(404, 'Table QR code is invalid or expired.');
  }

  if (!table.isActive) {
    throw new ApiError(403, `Table ${table.tableNumber} is currently inactive.`);
  }

  const incomingSessionToken = String(
    req.query.sessionToken || req.headers['x-table-session'] || ''
  ).trim();

  let activeSession = null;

  if (incomingSessionToken) {
    const existing = await TableSession.findOne({ sessionToken: incomingSessionToken });
    if (!existing || String(existing.table) !== String(table._id)) {
      throw new ApiError(401, 'Invalid session. Please scan the table QR code again.');
    }
    if (!ACTIVE_SESSION_STATUSES.includes(existing.status) || existing.expiresAt <= new Date()) {
      throw new ApiError(
        401,
        'Your session has expired after payment. Please scan the table QR code again.'
      );
    }
    activeSession = existing;
  } else {
    const { session, blockedUnresolved } = await getOrCreateActiveSessionForTable(table);
    if (blockedUnresolved) {
      throw new ApiError(
        403,
        `Table ${table.tableNumber} has an unresolved unpaid session. Please contact restaurant staff.`
      );
    }
    activeSession = session;
  }

  res.status(200).json({
    success: true,
    data: {
      id: String(table._id),
      tableNumber: table.tableNumber,
      capacity: table.capacity,
      isActive: table.isActive,
      sessionToken: activeSession.sessionToken,
      sessionStatus: activeSession.status,
      sessionExpiresAt: activeSession.expiresAt,
      outstandingBalancePaise: activeSession.outstandingBalancePaise || 0,
    },
  });
});

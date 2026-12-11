import { TableSession } from '../models/TableSession.js';
import { Order } from '../models/Order.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const validateSession = asyncHandler(async (req, res) => {
  const { sessionToken } = req.params;
  const session = await TableSession.findOne({ sessionToken }).lean();

  if (!session) {
    throw new ApiError(404, 'Session not found.');
  }

  if (session.status !== 'active' || new Date(session.expiresAt) <= new Date()) {
    throw new ApiError(401, 'Your session has expired. Please scan the table QR code again.');
  }

  res.status(200).json({
    success: true,
    data: {
      sessionToken: session.sessionToken,
      tableNumber: session.tableNumber,
      status: session.status,
      expiresAt: session.expiresAt,
    },
  });
});

/**
 * Expires a customer's TableSession immediately once online payment is confirmed.
 */
export const expireSessionOnPayment = asyncHandler(async (req, res) => {
  const { sessionToken, orderId, paymentReference } = req.body;

  if (!sessionToken || !orderId) {
    throw new ApiError(400, 'sessionToken and orderId are required.');
  }

  const session = await TableSession.findOne({ sessionToken });
  if (!session) {
    throw new ApiError(404, 'Table session not found.');
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw new ApiError(404, 'Order not found.');
  }

  if (String(order.table) !== String(session.table)) {
    throw new ApiError(403, 'Order does not belong to this table session.');
  }

  if (order.tableSessionId && order.tableSessionId !== sessionToken) {
    throw new ApiError(403, 'Order belongs to a different session.');
  }

  order.paymentStatus = 'paid';
  order.paidAt = new Date();
  if (paymentReference) {
    order.paymentReference = String(paymentReference).trim();
  }
  await order.save();

  session.status = 'expired';
  session.expiredAt = new Date();
  session.expiredReason = 'payment_completed';
  session.paidOrder = order._id;
  await session.save();

  res.status(200).json({
    success: true,
    message: 'Payment recorded and table session expired.',
    data: {
      sessionToken: session.sessionToken,
      sessionStatus: session.status,
      expiredAt: session.expiredAt,
      orderNumber: order.orderNumber,
      paymentStatus: order.paymentStatus,
    },
  });
});

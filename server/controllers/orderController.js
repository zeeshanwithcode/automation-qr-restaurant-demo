import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createCustomerOrder,
  getOrderById,
  getOrderByNumber,
} from '../services/orderService.js';

export const placeOrder = asyncHandler(async (req, res) => {
  const { order, isDuplicate } = await createCustomerOrder(req.body);

  res.status(isDuplicate ? 200 : 201).json({
    success: true,
    message: isDuplicate ? 'Order already received.' : 'Order placed successfully.',
    data: order,
  });
});

export const fetchOrderById = asyncHandler(async (req, res) => {
  const order = await getOrderById(req.params.id);
  res.status(200).json({
    success: true,
    data: order,
  });
});

export const fetchOrderByNumber = asyncHandler(async (req, res) => {
  const order = await getOrderByNumber(req.params.orderNumber);
  res.status(200).json({
    success: true,
    data: order,
  });
});

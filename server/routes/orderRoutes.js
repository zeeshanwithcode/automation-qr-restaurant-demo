import { Router } from 'express';
import {
  placeOrder,
  fetchOrderById,
  fetchOrderByNumber,
} from '../controllers/orderController.js';
import { validateBody } from '../middleware/validateRequest.js';
import { createOrderSchema } from '../validators/orderValidator.js';
import { orderCreationLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/', orderCreationLimiter, validateBody(createOrderSchema), placeOrder);
router.get('/number/:orderNumber', fetchOrderByNumber);
router.get('/:id', fetchOrderById);

export default router;

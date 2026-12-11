import { Router } from 'express';
import { getRestaurantInfo } from '../controllers/restaurantController.js';

const router = Router();
router.get('/', getRestaurantInfo);

export default router;

import { Router } from 'express';
import { validateTableToken } from '../controllers/tableController.js';

const router = Router();
router.get('/validate/:token', validateTableToken);

export default router;

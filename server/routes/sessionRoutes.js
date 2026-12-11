import { Router } from 'express';
import { validateSession, expireSessionOnPayment } from '../controllers/sessionController.js';

const router = Router();

router.get('/validate/:sessionToken', validateSession);
router.post('/complete-payment', expireSessionOnPayment);

export default router;

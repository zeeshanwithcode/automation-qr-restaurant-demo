import { Router } from 'express';
import { getAdminSettings, updateAdminSettings } from '../controllers/adminSettingsController.js';
import {
  createKitchenPairingCode,
  listKitchenDevices,
  revokeKitchenDevice,
} from '../controllers/kitchenController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { validateBody } from '../middleware/validateRequest.js';
import { updateSettingsSchema } from '../validators/adminValidator.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/', getAdminSettings);
router.patch('/', requireCsrf, validateBody(updateSettingsSchema), updateAdminSettings);
router.get('/kitchen-devices', listKitchenDevices);
router.post('/kitchen-devices', requireCsrf, createKitchenPairingCode);
router.delete('/kitchen-devices/:id', requireCsrf, revokeKitchenDevice);

export default router;

import { Router } from 'express';
import {
  createAdminTable,
  deleteAdminTable,
  downloadAllTableQrsZip,
  downloadTableQrPng,
  listAdminTables,
  updateAdminTable,
} from '../controllers/adminTableController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { validateBody } from '../middleware/validateRequest.js';
import { tablePayloadSchema } from '../validators/adminValidator.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/', listAdminTables);
router.get('/qr-bundle', downloadAllTableQrsZip);
router.get('/:id/qr', downloadTableQrPng);
router.post('/', requireCsrf, validateBody(tablePayloadSchema), createAdminTable);
router.patch('/:id', requireCsrf, validateBody(tablePayloadSchema.partial()), updateAdminTable);
router.delete('/:id', requireCsrf, deleteAdminTable);

export default router;

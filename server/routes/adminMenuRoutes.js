import { Router } from 'express';
import {
  createAdminMenuItem,
  deleteAdminMenuItem,
  listAdminMenu,
  updateAdminMenuItem,
} from '../controllers/adminMenuController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { validateBody } from '../middleware/validateRequest.js';
import { menuItemPayloadSchema } from '../validators/adminValidator.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/', listAdminMenu);
router.post('/', requireCsrf, validateBody(menuItemPayloadSchema), createAdminMenuItem);
router.patch('/:id', requireCsrf, validateBody(menuItemPayloadSchema.partial()), updateAdminMenuItem);
router.delete('/:id', requireCsrf, deleteAdminMenuItem);

export default router;

import { Router } from 'express';
import {
  createAdminCategory,
  deleteAdminCategory,
  listAdminCategories,
  updateAdminCategory,
} from '../controllers/adminCategoryController.js';
import { requireCsrf, requireOwnerAuth } from '../middleware/adminAuth.js';
import { validateBody } from '../middleware/validateRequest.js';
import { categoryPayloadSchema } from '../validators/adminValidator.js';

const router = Router();
router.use(requireOwnerAuth);

router.get('/', listAdminCategories);
router.post('/', requireCsrf, validateBody(categoryPayloadSchema), createAdminCategory);
router.patch('/:id', requireCsrf, validateBody(categoryPayloadSchema.partial()), updateAdminCategory);
router.delete('/:id', requireCsrf, deleteAdminCategory);

export default router;

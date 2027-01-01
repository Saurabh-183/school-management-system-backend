import { Router } from 'express';
import { UploadController } from '../controllers/upload.controller.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { presignDownloadQuerySchema, presignUploadSchema } from '../schemas/upload.schema.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

router.post(
  '/presign',
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT),
  validateRequest({ body: presignUploadSchema }),
  UploadController.createPresignedUpload
);

router.get(
  '/presign-download',
  validateRequest({ query: presignDownloadQuerySchema }),
  UploadController.createPresignedDownload
);

export default router;

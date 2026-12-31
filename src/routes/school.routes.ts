import { Router } from 'express';
import { SchoolController } from '../controllers/school.controller.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { assignPrincipalSchema, createSchoolSchema, idParamSchema } from '../schemas/erp.schema.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN),
  validateRequest({ body: createSchoolSchema }),
  SchoolController.createSchool
);

router.get('/', SchoolController.listSchools);

router.get(
  '/:id',
  validateRequest({ params: idParamSchema }),
  SchoolController.getSchoolById
);

router.post(
  '/assign-principal',
  requireRole(ROLES.SUPER_ADMIN),
  validateRequest({ body: assignPrincipalSchema }),
  SchoolController.assignPrincipal
);

export default router;

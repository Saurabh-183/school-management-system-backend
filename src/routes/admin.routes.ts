import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import {
  activityLogsQuerySchema,
  adminCreateStudentSchema,
  adminCreateTeacherSchema,
  adminOverviewQuerySchema,
  createAdminSchema,
} from '../schemas/admin.schema.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

router.get(
  '/overview',
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ query: adminOverviewQuerySchema }),
  AdminController.getOverview
);

router.get(
  '/super-overview',
  requireRole(ROLES.SUPER_ADMIN),
  AdminController.getSuperOverview
);

router.post(
  '/create-admin',
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL),
  validateRequest({ body: createAdminSchema }),
  AdminController.createAdmin
);

router.get(
  '/school-overview',
  requireRole(ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validateRequest({ query: adminOverviewQuerySchema }),
  AdminController.getSchoolOverview
);

router.get(
  '/activity-logs',
  requireRole(ROLES.SUPER_ADMIN),
  validateRequest({ query: activityLogsQuerySchema }),
  AdminController.getActivityLogs
);

router.get(
  '/audit-logs',
  requireRole(ROLES.SUPER_ADMIN),
  AdminController.getAuditLogs
);

router.post(
  '/create-teacher',
  requireRole(ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validateRequest({ body: adminCreateTeacherSchema }),
  AdminController.createTeacher
);

router.post(
  '/create-student',
  requireRole(ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN),
  validateRequest({ body: adminCreateStudentSchema }),
  AdminController.createStudent
);

export default router;

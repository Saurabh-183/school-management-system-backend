import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.js';
import { authenticateUser, optionalAuth, requireRole } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.get('/overview', optionalAuth, AdminController.getOverview);
router.get('/super-overview', authenticateUser, requireRole(ROLES.SUPER_ADMIN), AdminController.getSuperOverview);
router.post('/create-admin', authenticateUser, requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL), AdminController.createAdmin);
router.get('/school-overview', authenticateUser, requireRole(ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN), AdminController.getSchoolOverview);
router.get('/activity-logs', authenticateUser, requireRole(ROLES.SUPER_ADMIN), AdminController.getActivityLogs);
router.post('/create-teacher', authenticateUser, requireRole(ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN), AdminController.createTeacher);
router.post('/create-student', authenticateUser, requireRole(ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.SUPER_ADMIN), AdminController.createStudent);

export default router;

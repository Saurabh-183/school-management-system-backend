import { Router } from 'express';
import { TeacherController } from '../controllers/teacher.controller.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { createTeacherSchema, teacherIdParamSchema } from '../schemas/teacher.schema.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

// Create teacher (RBAC: Only ADMIN, PRINCIPAL, or SUPER_ADMIN)
router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createTeacherSchema }),
  TeacherController.createTeacher
);

// Get all teachers scoped by schoolId
router.get('/', TeacherController.getAllTeachers);

// Get teacher by ID (scoped by schoolId)
router.get(
  '/:id',
  validateRequest({ params: teacherIdParamSchema }),
  TeacherController.getTeacherById
);

// Get sessions for a teacher (scoped by schoolId)
router.get(
  '/:id/sessions',
  validateRequest({ params: teacherIdParamSchema }),
  TeacherController.getTeacherSessions
);

export default router;

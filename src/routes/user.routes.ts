import { Router } from 'express';
import { UserController } from '../controllers/user.controller.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { createUserSchema, userIdParamSchema } from '../schemas/user.schema.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

// API 1 - Create User (RBAC: TEACHER, ADMIN, PRINCIPAL, SUPER_ADMIN)
router.post(
  '/',
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: createUserSchema }),
  UserController.createUser
);

// API 6 - User Session List (enforces role + ownership + schoolId isolation)
router.get(
  '/:id/sessions',
  validateRequest({ params: userIdParamSchema }),
  UserController.getUserSessions
);

// List users scoped strictly by schoolId and role
router.get('/', UserController.getAllUsers);

// Get user by ID (enforces role + ownership + schoolId isolation)
router.get(
  '/:id',
  validateRequest({ params: userIdParamSchema }),
  UserController.getUserById
);

export default router;

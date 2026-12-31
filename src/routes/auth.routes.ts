import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import {
  loginSchema,
  registerSchema,
  impersonateSchema,
  googleLoginSchema,
  refreshTokenSchema,
} from '../schemas/auth.schema.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.post('/login', validateRequest({ body: loginSchema }), AuthController.login);
router.post('/google', validateRequest({ body: googleLoginSchema }), AuthController.googleLogin);
router.post('/register', validateRequest({ body: registerSchema }), AuthController.register);
router.post('/refresh', validateRequest({ body: refreshTokenSchema }), AuthController.refresh);
router.post('/revoke-other-sessions', authenticateUser, AuthController.revokeOtherSessions);
router.post('/logout', authenticateUser, AuthController.logout);
router.get('/me', authenticateUser, AuthController.getMe);

// Audited Super Admin impersonation login (writes AuditLog without mutating target user lastLoginAt)
router.post(
  '/impersonate-login',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN),
  validateRequest({ body: impersonateSchema }),
  AuthController.impersonateLogin
);

export default router;

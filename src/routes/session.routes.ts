import { Router } from 'express';
import { SessionController } from '../controllers/session.controller.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import {
  createSessionSchema,
  getAvailableSessionsQuerySchema,
  bookSessionParamSchema,
  bookSessionBodySchema,
  completeSessionParamSchema,
  sessionIdParamSchema,
  createLectureNoteSchema,
  createVideoLectureSchema,
  createSubjectDocumentSchema,
} from '../schemas/session.schema.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { ROLES } from '../constants/index.js';

const router = Router();

router.use(authenticateUser);

// API 2 - Create Session (RBAC: TEACHER, ADMIN, PRINCIPAL, SUPER_ADMIN)
router.post(
  '/',
  requireRole(ROLES.TEACHER, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  validateRequest({ body: createSessionSchema }),
  SessionController.createSession
);

// API 3 - Available Sessions for Booking (strictly scoped by schoolId & school.timezone)
router.get(
  '/available',
  validateRequest({ query: getAvailableSessionsQuerySchema }),
  SessionController.getAvailableSessions
);

// API 4 - Book Session (RBAC: STUDENT, ADMIN, PRINCIPAL, SUPER_ADMIN)
router.post(
  '/:id/book',
  requireRole(ROLES.STUDENT, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  (req, _res, next) => {
    if (req.user && !req.body?.userId) {
      req.body = { ...req.body, userId: req.user.userId };
    }
    next();
  },
  validateRequest({ params: bookSessionParamSchema, body: bookSessionBodySchema }),
  SessionController.bookSession
);

// API 5 - Mark Session Complete (RBAC: TEACHER, ADMIN, PRINCIPAL, SUPER_ADMIN)
router.patch(
  '/:id/complete',
  requireRole(ROLES.TEACHER, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  validateRequest({ params: completeSessionParamSchema }),
  SessionController.completeSession
);

// Learning Resources: Get Resources (Notes, Videos, Documents) - tenant scoped
router.get(
  '/:id/resources',
  validateRequest({ params: sessionIdParamSchema }),
  SessionController.getSessionResources
);

// Learning Resources: Add Lecture Note
router.post(
  '/:id/notes',
  requireRole(ROLES.TEACHER, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  validateRequest({ params: sessionIdParamSchema, body: createLectureNoteSchema }),
  SessionController.addLectureNote
);

// Learning Resources: Add Video Lecture
router.post(
  '/:id/videos',
  requireRole(ROLES.TEACHER, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  validateRequest({ params: sessionIdParamSchema, body: createVideoLectureSchema }),
  SessionController.addVideoLecture
);

// Learning Resources: Upload Subject Document
router.post(
  '/:id/documents',
  requireRole(ROLES.TEACHER, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.SUPER_ADMIN),
  validateRequest({ params: sessionIdParamSchema, body: createSubjectDocumentSchema }),
  SessionController.addSubjectDocument
);

export default router;

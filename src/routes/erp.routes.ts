import { Router } from 'express';
import { ErpController } from '../controllers/erp.controller.js';
import { authenticateUser, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import {
  createAnnouncementSchema,
  createClassroomSchema,
  createFeeInvoiceSchema,
  createParentSchema,
  createSubjectSchema,
  idParamSchema,
  linkParentStudentsSchema,
  markAttendanceSchema,
  recordGradeSchema,
  updateFeePaymentSchema,
} from '../schemas/erp.schema.js';
import { ROLES } from '../constants/index.js';

const router = Router();

// Classrooms & Subjects
router.post(
  '/academics/classrooms',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createClassroomSchema }),
  ErpController.createClassroom
);
router.get('/academics/classrooms', authenticateUser, ErpController.listClassrooms);

router.post(
  '/academics/subjects',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createSubjectSchema }),
  ErpController.createSubject
);
router.get('/academics/subjects', authenticateUser, ErpController.listSubjects);

// Attendance
router.post(
  '/attendance',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: markAttendanceSchema }),
  ErpController.markAttendance
);
router.get('/attendance', authenticateUser, ErpController.getAttendance);

// Grades
router.post(
  '/grades',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: recordGradeSchema }),
  ErpController.recordGrade
);
router.get('/grades', authenticateUser, ErpController.getGrades);

// Fees
router.post(
  '/fees',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createFeeInvoiceSchema }),
  ErpController.createFeeInvoice
);
router.get('/fees', authenticateUser, ErpController.listFeeInvoices);
router.patch(
  '/fees/:id/payment',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ params: idParamSchema, body: updateFeePaymentSchema }),
  ErpController.updateFeePayment
);

// Announcements
router.post(
  '/announcements',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: createAnnouncementSchema }),
  ErpController.createAnnouncement
);
router.get('/announcements', authenticateUser, ErpController.listAnnouncements);

// Principal & Parent Portals
router.get(
  '/principal/overview',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL),
  ErpController.getPrincipalOverview
);

router.post(
  '/parents',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createParentSchema }),
  ErpController.createParent
);
router.post(
  '/parents/link-students',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: linkParentStudentsSchema }),
  ErpController.linkParentStudents
);
router.get(
  '/parents/overview',
  authenticateUser,
  requireRole(ROLES.PARENT),
  ErpController.getParentOverview
);

export default router;

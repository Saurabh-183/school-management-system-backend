import { Router } from 'express';
import { OperationsController } from '../controllers/operations.controller.js';
import { authenticateUser, requirePermission, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../constants/index.js';
import {
  bulkAttendanceSchema,
  createLeaveRequestSchema,
  createResourceSchema,
  createTimetableSlotSchema,
  opIdParamSchema,
  reviewLeaveRequestSchema,
  updateTimetableSlotSchema,
} from '../schemas/operations.schema.js';

const router = Router();

// Timetable Slots
router.get(
  '/timetable',
  authenticateUser,
  requirePermission(PERMISSIONS.ACADEMICS_READ),
  OperationsController.listTimetableSlots
);
router.post(
  '/timetable',
  authenticateUser,
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ body: createTimetableSlotSchema }),
  OperationsController.createTimetableSlot
);
router.patch(
  '/timetable/:id',
  authenticateUser,
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: opIdParamSchema, body: updateTimetableSlotSchema }),
  OperationsController.updateTimetableSlot
);
router.delete(
  '/timetable/:id',
  authenticateUser,
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: opIdParamSchema }),
  OperationsController.deleteTimetableSlot
);

// Phase 2 Attendance Endpoints
router.post(
  '/attendance/bulk',
  authenticateUser,
  requirePermission(PERMISSIONS.ATTENDANCE_WRITE),
  validateRequest({ body: bulkAttendanceSchema }),
  OperationsController.markBulkAttendance
);
router.get(
  '/attendance/student/:id/summary',
  authenticateUser,
  requirePermission(PERMISSIONS.ATTENDANCE_READ),
  validateRequest({ params: opIdParamSchema }),
  OperationsController.getStudentAttendanceSummary
);
router.get(
  '/attendance/school-daily',
  authenticateUser,
  requirePermission(PERMISSIONS.ATTENDANCE_READ),
  OperationsController.getSchoolDailyAttendance
);

// Leave Requests
router.get('/leaves', authenticateUser, OperationsController.listLeaveRequests);
router.post(
  '/leaves',
  authenticateUser,
  requireRole(ROLES.STUDENT, ROLES.TEACHER),
  validateRequest({ body: createLeaveRequestSchema }),
  OperationsController.submitLeaveRequest
);
router.patch(
  '/leaves/:id/review',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ params: opIdParamSchema, body: reviewLeaveRequestSchema }),
  OperationsController.reviewLeaveRequest
);

// Decoupled Resources
router.get('/resources', authenticateUser, OperationsController.listResources);
router.post(
  '/resources',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: createResourceSchema }),
  OperationsController.createResource
);
router.delete(
  '/resources/:id',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ params: opIdParamSchema }),
  OperationsController.deleteResource
);

export default router;

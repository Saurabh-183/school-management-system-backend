import { Router } from 'express';
import { Phase34Controller } from '../controllers/phase34.controller.js';
import { authenticateUser, requirePermission, requireRole } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../constants/index.js';
import {
  bulkExamMarksSchema,
  createAssignmentSchema,
  createExamSchema,
  createFeeStructureSchema,
  createPaymentOrderSchema,
  gradeSubmissionSchema,
  p34IdParamSchema,
  reviewExamWorkflowSchema,
  sendMessageSchema,
  startConversationSchema,
  submitAssignmentSchema,
  submitExamMarksSchema,
  verifyPaymentSchema,
} from '../schemas/phase34.schema.js';

const router = Router();

// Coursework: Assignments & Submissions
router.get('/assignments', authenticateUser, Phase34Controller.listAssignments);
router.post(
  '/assignments',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ body: createAssignmentSchema }),
  Phase34Controller.createAssignment
);
router.post(
  '/assignments/:id/submit',
  authenticateUser,
  requireRole(ROLES.STUDENT),
  validateRequest({ params: p34IdParamSchema, body: submitAssignmentSchema }),
  Phase34Controller.submitAssignment
);
router.get(
  '/assignments/:id/submissions',
  authenticateUser,
  validateRequest({ params: p34IdParamSchema }),
  Phase34Controller.listSubmissions
);
router.patch(
  '/submissions/:id/grade',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ params: p34IdParamSchema, body: gradeSubmissionSchema }),
  Phase34Controller.gradeSubmission
);

// Exams, Marks Entry & Report Cards
router.get('/exams', authenticateUser, Phase34Controller.listExams);
router.post(
  '/exams',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  validateRequest({ body: createExamSchema }),
  Phase34Controller.createExam
);
router.get('/exams/results', authenticateUser, Phase34Controller.listExamResults);
router.post(
  '/exams/:id/marks',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ params: p34IdParamSchema, body: bulkExamMarksSchema }),
  Phase34Controller.bulkUpsertMarks
);
router.post(
  '/exams/:id/submit',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER),
  validateRequest({ params: p34IdParamSchema, body: submitExamMarksSchema }),
  Phase34Controller.submitMarks
);
router.patch(
  '/exams/:id/workflow',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL),
  validateRequest({ params: p34IdParamSchema, body: reviewExamWorkflowSchema }),
  Phase34Controller.reviewAndPublishExam
);

router.get('/report-cards', authenticateUser, Phase34Controller.listReportCards);
router.get(
  '/report-cards/:id/pdf',
  authenticateUser,
  validateRequest({ params: p34IdParamSchema }),
  Phase34Controller.downloadReportCardPdf
);

// Fee Structures, Razorpay Orders, Webhook & PDF Receipts
router.get(
  '/fees/structures',
  authenticateUser,
  requirePermission(PERMISSIONS.FEES_READ),
  Phase34Controller.listFeeStructures
);
router.post(
  '/fees/structures',
  authenticateUser,
  requirePermission(PERMISSIONS.FEES_MANAGE),
  validateRequest({ body: createFeeStructureSchema }),
  Phase34Controller.createFeeStructure
);
router.get(
  '/fees/collection-overview',
  authenticateUser,
  requireRole(ROLES.SUPER_ADMIN, ROLES.PRINCIPAL, ROLES.ADMIN),
  Phase34Controller.getFeeCollectionOverview
);
router.get(
  '/fees/:id/receipt',
  authenticateUser,
  validateRequest({ params: p34IdParamSchema }),
  Phase34Controller.downloadFeeReceiptPdf
);

router.post(
  '/payments/razorpay/order',
  authenticateUser,
  validateRequest({ body: createPaymentOrderSchema }),
  Phase34Controller.createPaymentOrder
);
router.post(
  '/payments/razorpay/verify',
  authenticateUser,
  validateRequest({ body: verifyPaymentSchema }),
  Phase34Controller.verifyClientPayment
);
// Public webhook verified via HMAC-SHA256 x-razorpay-signature
router.post('/payments/razorpay/webhook', Phase34Controller.handleRazorpayWebhook);

// Moderated School-Scoped Messaging
router.get('/conversations', authenticateUser, Phase34Controller.listConversations);
router.post(
  '/conversations',
  authenticateUser,
  validateRequest({ body: startConversationSchema }),
  Phase34Controller.startConversation
);
router.get(
  '/conversations/:id/messages',
  authenticateUser,
  validateRequest({ params: p34IdParamSchema }),
  Phase34Controller.listMessages
);
router.post(
  '/conversations/:id/messages',
  authenticateUser,
  validateRequest({ params: p34IdParamSchema, body: sendMessageSchema }),
  Phase34Controller.sendMessage
);

export default router;

import { z } from 'zod';
import { objectIdRegex } from './user.schema.js';

const oid = z.string().regex(objectIdRegex, 'Invalid MongoDB ObjectId format');

export const p34IdParamSchema = z.object({ id: oid });

// 1. Coursework (Assignment & Submission)
export const createAssignmentSchema = z.object({
  classSectionId: oid,
  subjectId: oid,
  teacherId: oid.optional(),
  title: z.string().trim().min(2, 'Title is required').max(160),
  description: z.string().trim().max(3000).optional().default(''),
  dueDate: z.string().min(8, 'Due date is required'),
  maxMarks: z.number().min(1).max(1000).optional().default(100),
  attachmentKey: z.string().trim().max(500).optional().nullable(),
  allowLateSubmission: z.boolean().optional().default(true),
  schoolId: oid.optional(),
});

export const submitAssignmentSchema = z.object({
  objectKey: z.string().trim().min(5, 'Uploaded S3/R2 objectKey is required').max(500),
  fileName: z.string().trim().min(1).max(200).optional().default('submission.pdf'),
  mimeType: z.string().trim().max(120).optional().default('application/pdf'),
  fileSizeBytes: z.number().int().min(0).optional().default(0),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const gradeSubmissionSchema = z.object({
  marksAwarded: z.number().min(0),
  feedback: z.string().trim().max(1000).optional().default(''),
});

// 2. Exams, Marks Entry & Report Cards
export const createExamSchema = z.object({
  academicYearId: oid.optional(),
  classSectionId: oid,
  name: z.string().trim().min(2, 'Exam name is required').max(120),
  term: z.string().trim().min(2).max(60).optional().default('Term 1'),
  examDate: z.string().min(8, 'Exam date is required'),
  schoolId: oid.optional(),
});

export const bulkExamMarksSchema = z.object({
  subjectId: oid,
  maxMarks: z.number().min(1).max(1000).optional().default(100),
  records: z
    .array(
      z.object({
        studentId: oid,
        marksObtained: z.number().min(0),
        remarks: z.string().trim().max(300).optional().default(''),
      })
    )
    .min(1, 'At least one student mark record is required'),
});

export const submitExamMarksSchema = z.object({
  subjectId: oid,
});

export const reviewExamWorkflowSchema = z.object({
  action: z.enum(['APPROVE', 'PUBLISH', 'RETURN_DRAFT']),
  subjectId: oid.optional(),
  principalRemarks: z.string().trim().max(500).optional().default(''),
});

// 3. Fee Structures & Razorpay Payments
export const createFeeStructureSchema = z.object({
  academicYearId: oid.optional(),
  classSectionId: oid.optional().nullable(),
  name: z.string().trim().min(2).max(140),
  category: z.enum(['TUITION', 'EXAM', 'LAB', 'TRANSPORT', 'OTHER']).optional().default('TUITION'),
  amount: z.number().min(1),
  frequency: z.enum(['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'ANNUAL']).optional().default('QUARTERLY'),
  dueDay: z.number().int().min(1).max(28).optional().default(10),
  generateInvoicesForSection: z.boolean().optional().default(false),
  schoolId: oid.optional(),
});

export const createPaymentOrderSchema = z.object({
  invoiceId: oid,
});

export const verifyPaymentSchema = z.object({
  invoiceId: oid,
  razorpayOrderId: z.string().trim().min(4),
  razorpayPaymentId: z.string().trim().min(4),
  razorpaySignature: z.string().trim().min(10),
});

// 4. Moderated Messaging
export const startConversationSchema = z.object({
  teacherId: oid.optional(),
  teacherUserId: oid.optional(),
  studentId: oid,
  subjectLabel: z.string().trim().max(120).optional().default('Academic Mentorship'),
  initialMessage: z.string().trim().min(1).max(2000).optional(),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type SubmitAssignmentInput = z.infer<typeof submitAssignmentSchema>;
export type GradeSubmissionInput = z.infer<typeof gradeSubmissionSchema>;
export type CreateExamInput = z.infer<typeof createExamSchema>;
export type BulkExamMarksInput = z.infer<typeof bulkExamMarksSchema>;
export type SubmitExamMarksInput = z.infer<typeof submitExamMarksSchema>;
export type ReviewExamWorkflowInput = z.infer<typeof reviewExamWorkflowSchema>;
export type CreateFeeStructureInput = z.infer<typeof createFeeStructureSchema>;
export type CreatePaymentOrderInput = z.infer<typeof createPaymentOrderSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type StartConversationInput = z.infer<typeof startConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

import { z } from 'zod';
import { ATTENDANCE_STATUS, FEE_STATUS, ROLES } from '../constants/index.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z.string().regex(objectIdRegex, 'Invalid MongoDB ObjectId format');

export const createSchoolSchema = z.object({
  name: z.string().trim().min(2, 'School name must be at least 2 characters').max(150),
  code: z.string().trim().min(2, 'School code must be at least 2 characters').max(24),
  board: z.string().trim().min(2).max(60).optional().default('CBSE'),
  timezone: z.string().trim().min(2).max(80).optional().default('Asia/Kolkata'),
  logoUrl: z.string().trim().url('Invalid logoUrl format').optional().or(z.literal('')),
  plan: z.enum(['FREE', 'STARTER', 'PRO', 'ENTERPRISE']).optional().default('STARTER'),
  currentAcademicYearId: objectIdSchema.optional().nullable(),
  address: z.string().trim().optional().default(''),
  phone: z.string().trim().optional().default(''),
  email: z.string().trim().email('Invalid school email').optional().or(z.literal('')),
});

export const assignPrincipalSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).default('+919876543201'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  schoolId: objectIdSchema,
});

export const createClassroomSchema = z.object({
  name: z.string().trim().min(1, 'Classroom name is required').max(80),
  section: z.string().trim().min(1).max(20).optional().default('A'),
  academicYear: z.string().trim().min(4).max(20).optional().default('2026-2027'),
  classTeacherId: objectIdSchema.optional().nullable(),
  capacity: z.number().int().min(1).max(500).optional().default(40),
  schoolId: objectIdSchema.optional(),
});

export const createSubjectSchema = z.object({
  name: z.string().trim().min(2, 'Subject name is required').max(100),
  code: z.string().trim().min(2, 'Subject code is required').max(24),
  classroomId: objectIdSchema.optional().nullable(),
  teacherId: objectIdSchema.optional().nullable(),
  credits: z.number().int().min(1).max(20).optional().default(4),
  schoolId: objectIdSchema.optional(),
});

export const markAttendanceSchema = z.object({
  date: z.string().min(8, 'Date is required (YYYY-MM-DD or ISO)'),
  classroomId: objectIdSchema.optional().nullable(),
  subjectId: objectIdSchema.optional().nullable(),
  sessionId: objectIdSchema.optional().nullable(),
  schoolId: objectIdSchema.optional(),
  records: z
    .array(
      z.object({
        studentId: objectIdSchema,
        status: z.enum([
          ATTENDANCE_STATUS.PRESENT,
          ATTENDANCE_STATUS.ABSENT,
          ATTENDANCE_STATUS.LATE,
          ATTENDANCE_STATUS.EXCUSED,
        ]),
        remarks: z.string().trim().max(250).optional().default(''),
      })
    )
    .min(1, 'At least one student attendance record is required'),
});

export const recordGradeSchema = z.object({
  studentId: objectIdSchema,
  subjectId: objectIdSchema,
  classroomId: objectIdSchema.optional().nullable(),
  title: z.string().trim().min(2, 'Assessment title is required').max(120),
  assessmentType: z.enum(['EXAM', 'QUIZ', 'ASSIGNMENT', 'PROJECT']).optional().default('EXAM'),
  score: z.number().min(0),
  maxScore: z.number().min(1).default(100),
  remarks: z.string().trim().max(300).optional().default(''),
  term: z.string().trim().min(2).max(60).optional().default('Term 1 (2026-27)'),
  schoolId: objectIdSchema.optional(),
});

export const createFeeInvoiceSchema = z.object({
  studentId: objectIdSchema,
  title: z.string().trim().min(2, 'Invoice title is required').max(140),
  category: z.enum(['TUITION', 'EXAM', 'LAB', 'TRANSPORT', 'OTHER']).optional().default('TUITION'),
  amount: z.number().min(1, 'Amount must be greater than 0'),
  dueDate: z.string().min(8, 'Due date is required'),
  schoolId: objectIdSchema.optional(),
});

export const updateFeePaymentSchema = z.object({
  status: z.enum([FEE_STATUS.PENDING, FEE_STATUS.PAID, FEE_STATUS.OVERDUE]),
  paymentReference: z.string().trim().max(120).optional().nullable(),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(2, 'Announcement title is required').max(160),
  content: z.string().trim().min(2, 'Announcement content is required').max(2000),
  priority: z.enum(['NORMAL', 'IMPORTANT', 'URGENT']).optional().default('NORMAL'),
  targetRoles: z
    .array(
      z.enum([
        ROLES.PRINCIPAL,
        ROLES.ADMIN,
        ROLES.TEACHER,
        ROLES.STUDENT,
        ROLES.PARENT,
      ])
    )
    .optional()
    .default([ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT]),
  classroomId: objectIdSchema.optional().nullable(),
  schoolId: objectIdSchema.optional(),
});

export const createParentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).default('+919876543299'),
  password: z.string().min(6),
  studentIds: z.array(objectIdSchema).optional().default([]),
  schoolId: objectIdSchema.optional(),
});

export const linkParentStudentsSchema = z.object({
  parentId: objectIdSchema,
  studentIds: z.array(objectIdSchema).min(1, 'At least one studentId is required'),
});

export const idParamSchema = z.object({
  id: objectIdSchema,
});

export type CreateSchoolInput = z.infer<typeof createSchoolSchema>;
export type AssignPrincipalInput = z.infer<typeof assignPrincipalSchema>;
export type CreateClassroomInput = z.infer<typeof createClassroomSchema>;
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
export type RecordGradeInput = z.infer<typeof recordGradeSchema>;
export type CreateFeeInvoiceInput = z.infer<typeof createFeeInvoiceSchema>;
export type UpdateFeePaymentInput = z.infer<typeof updateFeePaymentSchema>;
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type CreateParentInput = z.infer<typeof createParentSchema>;
export type LinkParentStudentsInput = z.infer<typeof linkParentStudentsSchema>;

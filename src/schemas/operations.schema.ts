import { z } from 'zod';
import { ATTENDANCE_STATUS } from '../constants/index.js';
import { objectIdRegex } from './user.schema.js';
import { DAYS_OF_WEEK } from '../models/timetableSlot.model.js';

const oid = z.string().regex(objectIdRegex, 'Invalid MongoDB ObjectId format');
const timeHHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm format (00:00 - 23:59)');

export const opIdParamSchema = z.object({ id: oid });

// 1. Timetable Slot Schemas
export const createTimetableSlotSchema = z
  .object({
    academicYearId: oid.optional(),
    classSectionId: oid,
    subjectId: oid,
    teacherId: oid,
    substituteTeacherId: oid.optional().nullable(),
    dayOfWeek: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as [
      (typeof DAYS_OF_WEEK)[number],
      ...(typeof DAYS_OF_WEEK)[number][]
    ]),
    periodNo: z.number().int().min(1).max(12),
    startTime: timeHHmm,
    endTime: timeHHmm,
    room: z.string().trim().max(40).optional().default(''),
    schoolId: oid.optional(),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: 'endTime must be after startTime',
    path: ['endTime'],
  });

export const updateTimetableSlotSchema = z.object({
  subjectId: oid.optional(),
  teacherId: oid.optional(),
  substituteTeacherId: oid.optional().nullable(),
  dayOfWeek: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']).optional(),
  periodNo: z.number().int().min(1).max(12).optional(),
  startTime: timeHHmm.optional(),
  endTime: timeHHmm.optional(),
  room: z.string().trim().max(40).optional(),
});

// 2. Bulk Attendance Schemas
export const bulkAttendanceSchema = z.object({
  date: z.string().min(8, 'Valid date (YYYY-MM-DD or ISO) is required'),
  classSectionId: oid,
  periodNo: z.number().int().min(0).max(12).optional().default(0),
  subjectId: oid.optional().nullable(),
  schoolId: oid.optional(),
  records: z
    .array(
      z.object({
        studentId: oid,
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

// 3. Leave Request Schemas
export const createLeaveRequestSchema = z
  .object({
    classSectionId: oid.optional().nullable(),
    fromDate: z.string().min(8, 'fromDate is required'),
    toDate: z.string().min(8, 'toDate is required'),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500),
    markAbsentOnApproval: z.boolean().optional().default(true),
    schoolId: oid.optional(),
  })
  .refine((d) => new Date(d.toDate).getTime() >= new Date(d.fromDate).getTime(), {
    message: 'toDate must be on or after fromDate',
    path: ['toDate'],
  });

export const reviewLeaveRequestSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewComment: z.string().trim().max(300).optional().default(''),
  markAbsentOnApproval: z.boolean().optional(),
});

// 4. Decoupled Resource Schemas
export const createResourceSchema = z.object({
  classSectionId: oid.optional().nullable(),
  subjectId: oid.optional().nullable(),
  sessionId: oid.optional().nullable(),
  resourceType: z.enum(['NOTE', 'VIDEO', 'DOCUMENT']),
  title: z.string().trim().min(2, 'Title is required').max(160),
  description: z.string().trim().max(2000).optional().default(''),
  content: z.string().max(20000).optional().default(''),
  objectKey: z.string().trim().max(500).optional().nullable(),
  externalUrl: z.string().trim().max(1000).optional().default(''),
  mimeType: z.string().trim().max(120).optional().default(''),
  fileSizeBytes: z.number().int().min(0).optional().default(0),
  duration: z.string().trim().max(40).optional().default(''),
  schoolId: oid.optional(),
});

export type CreateTimetableSlotInput = z.infer<typeof createTimetableSlotSchema>;
export type UpdateTimetableSlotInput = z.infer<typeof updateTimetableSlotSchema>;
export type BulkAttendanceInput = z.infer<typeof bulkAttendanceSchema>;
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;
export type CreateResourceInput = z.infer<typeof createResourceSchema>;

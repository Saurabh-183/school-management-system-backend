import { z } from 'zod';
import { objectIdRegex } from './user.schema.js';

export const academicObjectIdSchema = z.string().regex(objectIdRegex, 'Invalid MongoDB ObjectId format');

export const academicIdParamSchema = z.object({
  id: academicObjectIdSchema,
});

export const academicYearCreateSchema = z
  .object({
    label: z.string().trim().min(4, 'Academic year label must be at least 4 characters').max(40),
    startDate: z.string().min(8, 'startDate is required'),
    endDate: z.string().min(8, 'endDate is required'),
    isActive: z.boolean().optional().default(false),
    schoolId: academicObjectIdSchema.optional(),
  })
  .refine((data) => new Date(data.endDate).getTime() > new Date(data.startDate).getTime(), {
    message: 'endDate must be after startDate',
    path: ['endDate'],
  });

export const academicYearUpdateSchema = z.object({
  label: z.string().trim().min(4).max(40).optional(),
  startDate: z.string().min(8).optional(),
  endDate: z.string().min(8).optional(),
  isActive: z.boolean().optional(),
});

export const classSectionCreateSchema = z.object({
  academicYearId: academicObjectIdSchema,
  grade: z.string().trim().min(1, 'Grade is required').max(60),
  section: z.string().trim().min(1, 'Section is required').max(20),
  classTeacherId: academicObjectIdSchema.optional().nullable(),
  room: z.string().trim().max(40).optional().default(''),
  capacity: z.number().int().min(1).max(500).optional().default(40),
  schoolId: academicObjectIdSchema.optional(),
});

export const classSectionUpdateSchema = z.object({
  grade: z.string().trim().min(1).max(60).optional(),
  section: z.string().trim().min(1).max(20).optional(),
  classTeacherId: academicObjectIdSchema.optional().nullable(),
  room: z.string().trim().max(40).optional(),
  capacity: z.number().int().min(1).max(500).optional(),
});

export const subjectCatalogCreateSchema = z.object({
  name: z.string().trim().min(2, 'Subject name is required').max(100),
  code: z.string().trim().min(2, 'Subject code is required').max(24),
  department: z.string().trim().min(2, 'Department is required').max(80).optional().default('General'),
  classroomId: academicObjectIdSchema.optional().nullable(),
  teacherId: academicObjectIdSchema.optional().nullable(),
  credits: z.number().int().min(1).max(20).optional().default(4),
  schoolId: academicObjectIdSchema.optional(),
});

export const subjectCatalogUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  code: z.string().trim().min(2).max(24).optional(),
  department: z.string().trim().min(2).max(80).optional(),
  credits: z.number().int().min(1).max(20).optional(),
});

export const subjectAllocationCreateSchema = z.object({
  academicYearId: academicObjectIdSchema.optional().nullable(),
  classSectionId: academicObjectIdSchema,
  subjectId: academicObjectIdSchema,
  teacherId: academicObjectIdSchema,
  weeklyPeriods: z.number().int().min(1).max(40).optional().default(5),
  schoolId: academicObjectIdSchema.optional(),
});

export const subjectAllocationUpdateSchema = z.object({
  teacherId: academicObjectIdSchema.optional(),
  weeklyPeriods: z.number().int().min(1).max(40).optional(),
});

export const enrollmentCreateSchema = z.object({
  academicYearId: academicObjectIdSchema,
  classSectionId: academicObjectIdSchema,
  studentId: academicObjectIdSchema,
  rollNo: z.string().trim().min(1, 'rollNo is required').max(32),
  admissionNo: z.string().trim().min(2, 'admissionNo is required').max(40),
  parentIds: z.array(academicObjectIdSchema).optional().default([]),
  status: z.enum(['ACTIVE', 'PROMOTED', 'TRANSFERRED', 'WITHDRAWN']).optional().default('ACTIVE'),
  schoolId: academicObjectIdSchema.optional(),
});

export const enrollmentUpdateSchema = z.object({
  classSectionId: academicObjectIdSchema.optional(),
  rollNo: z.string().trim().min(1).max(32).optional(),
  parentIds: z.array(academicObjectIdSchema).optional(),
  status: z.enum(['ACTIVE', 'PROMOTED', 'TRANSFERRED', 'WITHDRAWN']).optional(),
});

export const csvImportStudentsSchema = z.object({
  csvText: z.string().trim().min(5, 'CSV content is required').max(500000),
  dryRun: z.boolean().optional().default(true),
  academicYearId: academicObjectIdSchema.optional(),
  classSectionId: academicObjectIdSchema.optional(),
  defaultPassword: z.string().min(6).max(60).optional().default('Password@123'),
  schoolId: academicObjectIdSchema.optional(),
});

export type AcademicYearCreateInput = z.infer<typeof academicYearCreateSchema>;
export type AcademicYearUpdateInput = z.infer<typeof academicYearUpdateSchema>;
export type ClassSectionCreateInput = z.infer<typeof classSectionCreateSchema>;
export type ClassSectionUpdateInput = z.infer<typeof classSectionUpdateSchema>;
export type SubjectCatalogCreateInput = z.infer<typeof subjectCatalogCreateSchema>;
export type SubjectCatalogUpdateInput = z.infer<typeof subjectCatalogUpdateSchema>;
export type SubjectAllocationCreateInput = z.infer<typeof subjectAllocationCreateSchema>;
export type SubjectAllocationUpdateInput = z.infer<typeof subjectAllocationUpdateSchema>;
export type EnrollmentCreateInput = z.infer<typeof enrollmentCreateSchema>;
export type EnrollmentUpdateInput = z.infer<typeof enrollmentUpdateSchema>;
export type CsvImportStudentsInput = z.infer<typeof csvImportStudentsSchema>;

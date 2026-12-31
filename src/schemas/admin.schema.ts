import { z } from 'zod';
import { objectIdRegex } from './user.schema.js';

export const createAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address format'),
  phone: z.string().trim().min(7).max(20).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  organization: z.string().trim().max(150).optional(),
  schoolId: z.string().regex(objectIdRegex, 'Invalid schoolId ObjectId format').optional(),
});

export const adminCreateTeacherSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address format'),
  phone: z.string().trim().min(7).max(20).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  specialization: z.string().trim().min(2).max(120).optional(),
  experienceYears: z.union([z.number().min(0).max(80), z.string().regex(/^\d+$/).transform(Number)]).optional(),
  assignedClasses: z.array(z.string().trim().min(1).max(60)).optional(),
  schoolId: z.string().regex(objectIdRegex, 'Invalid schoolId ObjectId format').optional(),
});

export const adminCreateStudentSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address format'),
  phone: z.string().trim().min(7).max(20).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  classGrade: z.string().trim().min(1).max(60).optional(),
  schoolId: z.string().regex(objectIdRegex, 'Invalid schoolId ObjectId format').optional(),
});

export const adminOverviewQuerySchema = z.object({
  schoolId: z.string().regex(objectIdRegex, 'Invalid schoolId ObjectId format').optional(),
});

export const activityLogsQuerySchema = z.object({
  status: z.enum(['all', 'online', 'trial', 'deleted', 'expired', 'active']).optional(),
  search: z.string().trim().max(120).optional(),
});

export type CreateAdminInput = z.infer<typeof createAdminSchema>;
export type AdminCreateTeacherInput = z.infer<typeof adminCreateTeacherSchema>;
export type AdminCreateStudentInput = z.infer<typeof adminCreateStudentSchema>;

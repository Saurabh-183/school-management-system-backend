import { z } from 'zod';
import { ROLES } from '../constants/index.js';
import { objectIdRegex } from './user.schema.js';

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address format'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  deviceName: z.string().trim().max(200).optional(),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid email address format'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  phone: z.string().trim().min(7, 'Phone number must be at least 7 characters'),
  role: z.literal(ROLES.STUDENT).optional().default(ROLES.STUDENT),
  teacherId: z.string().regex(objectIdRegex, 'Invalid teacherId ObjectId format').optional(),
  organization: z.string().trim().max(150).optional(),
  classGrade: z.string().trim().max(60).optional(),
  specialization: z.string().trim().max(120).optional(),
  experience: z.union([z.number().min(0), z.string().regex(/^\d+$/).transform(Number)]).optional(),
  deviceName: z.string().trim().max(200).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

export const impersonateSchema = z
  .object({
    targetUserId: z.string().regex(objectIdRegex, 'Invalid targetUserId ObjectId format').optional(),
    email: z.string().trim().email('Invalid email address format').optional(),
    password: z.string().min(4).optional(),
    reason: z.string().trim().min(3, 'Impersonation reason must be at least 3 characters').max(300).optional().default('Super Admin support access'),
  })
  .refine((data) => data.targetUserId || (data.email && data.password), {
    message: 'Must provide either targetUserId or email and password',
  });

export type ImpersonateInput = z.infer<typeof impersonateSchema>;

export const googleLoginSchema = z
  .object({
    idToken: z.string().min(10, 'Invalid Google ID token').optional(),
    accessToken: z.string().min(10, 'Invalid Google access token').optional(),
    deviceName: z.string().trim().max(200).optional(),
  })
  .refine((data) => Boolean(data.idToken || data.accessToken), {
    message: 'Either idToken or accessToken must be provided for Google authentication',
  });

export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(20, 'Valid refreshToken is required'),
  deviceName: z.string().trim().max(200).optional(),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

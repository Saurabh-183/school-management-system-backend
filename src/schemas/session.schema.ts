import { z } from 'zod';
import { objectIdRegex } from './user.schema.js';

export const sessionIdParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Invalid Session ObjectId format'),
});

export const createSessionSchema = z
  .object({
    teacherId: z
      .string()
      .regex(objectIdRegex, 'Invalid teacherId ObjectId format'),
    startTime: z
      .string()
      .datetime({ message: 'startTime must be a valid ISO 8601 datetime string' }),
    endTime: z
      .string()
      .datetime({ message: 'endTime must be a valid ISO 8601 datetime string' }),
  })
  .refine(
    (data) => {
      const start = new Date(data.startTime).getTime();
      const end = new Date(data.endTime).getTime();
      return end > start;
    },
    {
      message: 'endTime must be greater than startTime',
      path: ['endTime'],
    }
  );

export const getAvailableSessionsQuerySchema = z.object({
  dateTimestamp: z
    .string()
    .refine(
      (val) => {
        if (/^\d+$/.test(val)) {
          const num = Number(val);
          return !isNaN(new Date(num > 1e11 ? num : num * 1000).getTime());
        }
        return !isNaN(new Date(val).getTime());
      },
      { message: 'dateTimestamp must be a valid timestamp (ms/seconds) or ISO date string' }
    ),
  page: z
    .string()
    .optional()
    .refine((val) => !val || (!isNaN(Number(val)) && Number(val) > 0), {
      message: 'page must be a positive integer',
    }),
  limit: z
    .string()
    .optional()
    .refine((val) => !val || (!isNaN(Number(val)) && Number(val) > 0), {
      message: 'limit must be a positive integer',
    }),
  search: z.string().trim().max(100).optional(),
  schoolId: z.string().regex(objectIdRegex, 'Invalid schoolId ObjectId format').optional(),
  timezone: z.string().trim().max(80).optional(),
});

export const bookSessionParamSchema = sessionIdParamSchema;
export const completeSessionParamSchema = sessionIdParamSchema;

export const bookSessionBodySchema = z.object({
  userId: z
    .string()
    .regex(objectIdRegex, 'Invalid userId ObjectId format'),
});

export const createLectureNoteSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(160),
  content: z.string().trim().min(2, 'Note content is required').max(10000),
  authorName: z.string().trim().max(100).optional(),
});

export const createVideoLectureSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(160),
  videoUrl: z.string().trim().min(5, 'Valid video URL or object key is required').max(1000),
  duration: z.string().trim().max(40).optional(),
  description: z.string().trim().max(2000).optional(),
});

export const createSubjectDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(160),
  fileUrl: z.string().trim().min(5, 'Valid file URL or object key is required').max(1000),
  fileType: z.string().trim().max(40).optional(),
  fileSize: z.string().trim().max(40).optional(),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type BookSessionBodyInput = z.infer<typeof bookSessionBodySchema>;
export type CreateLectureNoteInput = z.infer<typeof createLectureNoteSchema>;
export type CreateVideoLectureInput = z.infer<typeof createVideoLectureSchema>;
export type CreateSubjectDocumentInput = z.infer<typeof createSubjectDocumentSchema>;

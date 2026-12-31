import { z } from 'zod';

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

export const ALLOWED_UPLOAD_FOLDERS = [
  'notes',
  'videos',
  'documents',
  'avatars',
  'school-logos',
  'assignments',
] as const;

export const presignUploadSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'fileName is required')
    .max(200, 'fileName cannot exceed 200 characters'),
  mimeType: z.enum(ALLOWED_UPLOAD_MIME_TYPES, {
    errorMap: () => ({
      message: `Unsupported MIME type. Allowed types: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}`,
    }),
  }),
  fileSizeBytes: z
    .number()
    .int('fileSizeBytes must be an integer')
    .min(1, 'File size must be at least 1 byte')
    .max(MAX_UPLOAD_BYTES, 'File size cannot exceed 200 MB (209715200 bytes)'),
  folder: z.enum(ALLOWED_UPLOAD_FOLDERS).optional().default('documents'),
});

export const presignDownloadQuerySchema = z.object({
  key: z.string().trim().min(5, 'Object key is required').max(500),
});

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type PresignDownloadQuery = z.infer<typeof presignDownloadQuerySchema>;

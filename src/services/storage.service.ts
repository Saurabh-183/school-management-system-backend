import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import path from 'path';
import { config } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { ROLES, Role } from '../constants/index.js';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  PresignUploadInput,
} from '../schemas/upload.schema.js';

export interface PresignedUploadResult {
  uploadUrl: string;
  key: string;
  bucket: string;
  expiresInSeconds: number;
  maxFileSizeBytes: number;
  mimeType: string;
}

export interface PresignedDownloadResult {
  downloadUrl: string;
  key: string;
  bucket: string;
  expiresInSeconds: number;
}

function sanitizeFileName(rawName: string): string {
  const baseName = path.basename(rawName).trim();
  const sanitized = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return sanitized.slice(0, 120) || 'file';
}

export class StorageService {
  private static client: S3Client | null = null;

  private static assertConfigured(): void {
    if (!config.s3.bucket || !config.s3.accessKeyId || !config.s3.secretAccessKey) {
      throw new AppError(
        'Object storage (S3/Cloudflare R2) is not configured on the server. Set S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.',
        503
      );
    }
  }

  private static getClient(): S3Client {
    StorageService.assertConfigured();

    if (!StorageService.client) {
      StorageService.client = new S3Client({
        region: config.s3.region || 'auto',
        endpoint: config.s3.endpoint || undefined,
        forcePathStyle: config.s3.forcePathStyle,
        credentials: {
          accessKeyId: config.s3.accessKeyId,
          secretAccessKey: config.s3.secretAccessKey,
        },
      });
    }

    return StorageService.client;
  }

  static validateUploadInput(input: PresignUploadInput): void {
    if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
      throw AppError.badRequest(
        `Unsupported MIME type '${input.mimeType}'. Allowed types: ${ALLOWED_UPLOAD_MIME_TYPES.join(', ')}`
      );
    }

    if (input.fileSizeBytes < 1 || input.fileSizeBytes > MAX_UPLOAD_BYTES) {
      throw AppError.badRequest(
        `Invalid fileSizeBytes (${input.fileSizeBytes}). Must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes (200 MB).`
      );
    }
  }

  static buildTenantObjectKey(params: {
    schoolId: string | null;
    userId: string;
    folder: string;
    fileName: string;
  }): string {
    const tenantPrefix = params.schoolId ? `schools/${params.schoolId}` : 'schools/global';
    const cleanFolder = params.folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'documents';
    const safeFile = sanitizeFileName(params.fileName);
    const uniquePrefix = crypto.randomUUID();
    return `${tenantPrefix}/${cleanFolder}/${params.userId}/${uniquePrefix}-${safeFile}`;
  }

  static async createPresignedUploadUrl(params: {
    input: PresignUploadInput;
    schoolId: string | null;
    userId: string;
  }): Promise<PresignedUploadResult> {
    StorageService.validateUploadInput(params.input);
    const client = StorageService.getClient();

    const key = StorageService.buildTenantObjectKey({
      schoolId: params.schoolId,
      userId: params.userId,
      folder: params.input.folder || 'documents',
      fileName: params.input.fileName,
    });

    const expiresInSeconds = Math.min(900, Math.max(30, config.s3.presignPutExpiresSeconds));
    const command = new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: key,
      ContentType: params.input.mimeType,
      ContentLength: params.input.fileSizeBytes,
      Metadata: {
        uploadedBy: params.userId,
        schoolId: params.schoolId || 'global',
      },
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });

    return {
      uploadUrl,
      key,
      bucket: config.s3.bucket,
      expiresInSeconds,
      maxFileSizeBytes: MAX_UPLOAD_BYTES,
      mimeType: params.input.mimeType,
    };
  }

  static async createPresignedDownloadUrl(params: {
    key: string;
    actorRole: Role;
    actorSchoolId: string | null;
  }): Promise<PresignedDownloadResult> {
    const normalizedKey = params.key.replace(/^\/+/, '');
    if (normalizedKey.includes('..')) {
      throw AppError.badRequest('Invalid object key path');
    }

    if (params.actorRole !== ROLES.SUPER_ADMIN) {
      if (!params.actorSchoolId) {
        throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school');
      }
      const expectedPrefix = `schools/${params.actorSchoolId}/`;
      if (!normalizedKey.startsWith(expectedPrefix)) {
        throw AppError.forbidden('Tenant isolation error: Cannot access files belonging to another school');
      }
    }

    const client = StorageService.getClient();
    const expiresInSeconds = Math.min(300, Math.max(30, config.s3.presignGetExpiresSeconds));
    const command = new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: normalizedKey,
    });

    const downloadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSeconds });

    return {
      downloadUrl,
      key: normalizedKey,
      bucket: config.s3.bucket,
      expiresInSeconds,
    };
  }
}

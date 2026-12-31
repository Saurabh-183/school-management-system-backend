import { Request, Response } from 'express';
import { StorageService } from '../services/storage.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS, ROLES } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';
import { resolveTenantSchoolId } from '../middlewares/auth.middleware.js';
import { PresignUploadInput } from '../schemas/upload.schema.js';

export class UploadController {
  static createPresignedUpload = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const scopedSchoolId = resolveTenantSchoolId(actor);
    const input = req.body as PresignUploadInput;

    const result = await StorageService.createPresignedUploadUrl({
      input,
      schoolId: scopedSchoolId ? scopedSchoolId.toString() : null,
      userId: actor.userId,
    });

    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('Presigned upload URL generated successfully', result)
    );
  });

  static createPresignedDownload = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const scopedSchoolId = actor.role === ROLES.SUPER_ADMIN ? null : resolveTenantSchoolId(actor);
    const key = req.query.key as string;

    const result = await StorageService.createPresignedDownloadUrl({
      key,
      actorRole: actor.role,
      actorSchoolId: scopedSchoolId ? scopedSchoolId.toString() : null,
    });

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Presigned download URL generated successfully', result)
    );
  });
}

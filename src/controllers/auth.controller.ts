import { Request, Response } from 'express';
import { AuthService } from '../services/auth.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';
import { AppError } from '../errors/app-error.js';

function extractDeviceMeta(req: Request) {
  const userAgentHeader = req.headers['user-agent'];
  const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : '';
  const bodyDeviceName =
    typeof (req.body as { deviceName?: unknown })?.deviceName === 'string'
      ? (req.body as { deviceName: string }).deviceName
      : undefined;

  return {
    deviceName: bodyDeviceName || userAgent || 'Web Client',
    ipAddress: req.ip || '',
    userAgent,
  };
}

export class AuthController {
  static login = asyncHandler(async (req: Request, res: Response) => {
    const result = await AuthService.login(req.body, {
      deviceMeta: extractDeviceMeta(req),
    });
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Login successful', result)
    );
  });

  static googleLogin = asyncHandler(async (req: Request, res: Response) => {
    const result = await AuthService.googleLogin(req.body, extractDeviceMeta(req));
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Google login successful', result)
    );
  });

  static register = asyncHandler(async (req: Request, res: Response) => {
    const result = await AuthService.register(req.body, extractDeviceMeta(req));
    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('Registration successful', result)
    );
  });

  static refresh = asyncHandler(async (req: Request, res: Response) => {
    const { refreshToken } = req.body as { refreshToken: string };
    const result = await AuthService.refreshAccessToken(refreshToken, extractDeviceMeta(req));
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Access token refreshed successfully', result)
    );
  });

  static revokeOtherSessions = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const meta = extractDeviceMeta(req);
    const result = await AuthService.revokeOtherSessions(actor.userId, actor.sessionId, {
      actorEmail: actor.email,
      actorRole: actor.role,
      schoolId: actor.schoolId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Other active sessions revoked successfully', result)
    );
  });

  static getMe = asyncHandler(async (req: Request, res: Response) => {
    const user = await AuthService.getCurrentUser(req.user!.userId);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Current user profile retrieved', user)
    );
  });

  static logout = asyncHandler(async (req: Request, res: Response) => {
    if (req.user?.userId) {
      await AuthService.logout(req.user.userId, req.user.sessionId);
    }
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Logged out successfully', null)
    );
  });

  static impersonateLogin = asyncHandler(async (req: Request, res: Response) => {
    const meta = extractDeviceMeta(req);
    const actor = req.user!;
    const impersonationContext = {
      actorId: actor.userId,
      actorEmail: actor.email,
      actorRole: actor.role,
      reason: (req.body as { reason?: string }).reason,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    };

    if (req.body.targetUserId) {
      const result = await AuthService.impersonateUser(req.body.targetUserId, impersonationContext);
      res.status(HTTP_STATUS.OK).json(
        ApiResponse.success('Audited impersonation login successful', result)
      );
      return;
    }

    if (req.body.email && req.body.password) {
      const result = await AuthService.login(req.body, { impersonationContext });
      res.status(HTTP_STATUS.OK).json(
        ApiResponse.success('Audited impersonation login successful', result)
      );
      return;
    }

    throw AppError.badRequest('targetUserId or email/password is required');
  });
}

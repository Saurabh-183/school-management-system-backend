import { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { verifyAccessToken, TokenPayload } from '../utils/token.js';
import { AppError } from '../errors/app-error.js';
import { Permission, Role, ROLE_PERMISSIONS, ROLES } from '../constants/index.js';
import { User } from '../models/user.model.js';
import { RefreshToken } from '../models/refreshToken.model.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

async function verifyUserAndSession(decoded: TokenPayload): Promise<TokenPayload> {
  const dbUser = await User.findById(decoded.userId).select('currentSessionId schoolId role accountStatus');
  if (!dbUser) {
    throw new AppError('Authentication invalid: Account no longer exists', 401);
  }

  if (dbUser.accountStatus === 'DELETED') {
    throw new AppError('Authentication invalid: Account is archived or deleted', 401);
  }

  if (!decoded.isImpersonation && decoded.sessionId) {
    const tokenRecord = await RefreshToken.findOne({
      userId: dbUser._id,
      sessionId: decoded.sessionId,
    }).select('isRevoked expiresAt');

    if (tokenRecord) {
      if (tokenRecord.isRevoked || tokenRecord.expiresAt <= new Date()) {
        throw new AppError(
          'Session Terminated: Your session was revoked or expired. Please log in again.',
          401
        );
      }
    } else if (dbUser.currentSessionId && dbUser.currentSessionId !== decoded.sessionId) {
      throw new AppError(
        'Session Terminated: This account exceeded active device limits or was revoked.',
        401
      );
    }
  }

  return {
    ...decoded,
    role: dbUser.role,
    schoolId: dbUser.schoolId ? dbUser.schoolId.toString() : decoded.schoolId ?? null,
  };
}

export const authenticateUser = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError('Authentication required: Missing or invalid Bearer token', 401));
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyAccessToken(token);
    req.user = await verifyUserAndSession(decoded);
    next();
  } catch (err: unknown) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      next(new AppError('Token has expired. Please refresh your session or log in again.', 401));
      return;
    }
    next(new AppError('Invalid authentication token', 401));
  }
};

export const requireRole = (...allowedRoles: Role[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          `Access forbidden: Requires one of [${allowedRoles.join(', ')}] role(s). Current role: '${req.user.role}'`,
          403
        )
      );
      return;
    }

    next();
  };
};

export const hasPermission = (role: Role, permission: Permission): boolean => {
  const granted = ROLE_PERMISSIONS[role] || [];
  return granted.includes(permission);
};

export const requirePermission = (...requiredPermissions: Permission[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    const granted = ROLE_PERMISSIONS[req.user.role] || [];
    const missing = requiredPermissions.filter((perm) => !granted.includes(perm));

    if (missing.length > 0) {
      next(
        new AppError(
          `Access forbidden: Missing permission(s) [${missing.join(', ')}] for role '${req.user.role}'`,
          403
        )
      );
      return;
    }

    next();
  };
};

/**
 * Multi-tenant helper:
 * - For SUPER_ADMIN: allows optional explicit schoolId override (or null for global).
 * - For all scoped roles (PRINCIPAL, ADMIN, TEACHER, STUDENT, PARENT):
 *   ALWAYS enforces req.user.schoolId and never trusts client-supplied schoolId.
 */
export const resolveTenantSchoolId = (
  user: TokenPayload,
  requestedSchoolId?: string
): Types.ObjectId | null => {
  if (user.role === ROLES.SUPER_ADMIN) {
    if (requestedSchoolId) {
      if (!Types.ObjectId.isValid(requestedSchoolId)) {
        throw AppError.badRequest('Invalid schoolId ObjectId format');
      }
      return new Types.ObjectId(requestedSchoolId);
    }
    return null;
  }

  if (!user.schoolId || !Types.ObjectId.isValid(user.schoolId)) {
    throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school.');
  }

  if (requestedSchoolId && requestedSchoolId !== user.schoolId) {
    throw AppError.forbidden('Tenant isolation error: Cross-school access is not permitted.');
  }

  return new Types.ObjectId(user.schoolId);
};

export const requireTenantSchoolId = (
  user: TokenPayload,
  requestedSchoolId?: string
): Types.ObjectId => {
  const scoped = resolveTenantSchoolId(user, requestedSchoolId);
  if (!scoped) {
    throw AppError.badRequest('schoolId is required for this operation.');
  }
  return scoped;
};

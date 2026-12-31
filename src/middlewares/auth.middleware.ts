import { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { verifyAccessToken, TokenPayload } from '../utils/token.js';
import { AppError } from '../errors/app-error.js';
import { Role, ROLES } from '../constants/index.js';
import { User } from '../models/user.model.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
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

    // Single Active Session Verification + authoritative schoolId hydration
    const dbUser = await User.findById(decoded.userId).select('currentSessionId schoolId role');
    if (!dbUser) {
      next(new AppError('Authentication invalid: Account no longer exists', 401));
      return;
    }

    if (decoded.sessionId && dbUser.currentSessionId && dbUser.currentSessionId !== decoded.sessionId) {
      next(
        new AppError(
          'Session Terminated: This account has been logged in from another location/device. Concurrent sessions are disabled for security.',
          401
        )
      );
      return;
    }

    req.user = {
      ...decoded,
      role: dbUser.role,
      schoolId: dbUser.schoolId ? dbUser.schoolId.toString() : decoded.schoolId ?? null,
    };
    next();
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      next(new AppError('Token has expired. Please log in again.', 401));
      return;
    }
    next(new AppError('Invalid authentication token', 401));
  }
};

export const optionalAuth = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyAccessToken(token);
    const dbUser = await User.findById(decoded.userId).select('currentSessionId schoolId role');
    if (dbUser) {
      if (decoded.sessionId && dbUser.currentSessionId && dbUser.currentSessionId !== decoded.sessionId) {
        next(
          new AppError(
            'Session Terminated: This account has been logged in from another location/device. Concurrent sessions are disabled for security.',
            401
          )
        );
        return;
      }
      req.user = {
        ...decoded,
        role: dbUser.role,
        schoolId: dbUser.schoolId ? dbUser.schoolId.toString() : decoded.schoolId ?? null,
      };
    }
  } catch {
    // Ignore invalid token in optionalAuth
  }
  next();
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
    if (requestedSchoolId && Types.ObjectId.isValid(requestedSchoolId)) {
      return new Types.ObjectId(requestedSchoolId);
    }
    return null;
  }

  if (!user.schoolId || !Types.ObjectId.isValid(user.schoolId)) {
    throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school.');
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

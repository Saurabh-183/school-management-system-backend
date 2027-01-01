import { OAuth2Client } from 'google-auth-library';
import { Types } from 'mongoose';
import { User, IUser } from '../models/user.model.js';
import { School } from '../models/school.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { RefreshToken } from '../models/refreshToken.model.js';
import { AppError } from '../errors/app-error.js';
import { GoogleLoginInput, LoginInput, RegisterInput } from '../schemas/auth.schema.js';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../utils/token.js';
import { ROLES, Role } from '../constants/index.js';
import { EmailService } from './email.service.js';
import { config } from '../config/env.js';

interface GoogleUserProfile {
  googleId: string;
  email: string;
  fullName: string;
  avatar: string | null;
}

export interface RequestDeviceMeta {
  deviceName?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface ImpersonationActorContext {
  actorId: string;
  actorEmail: string;
  actorRole: string;
  reason?: string;
  ipAddress?: string;
  userAgent?: string;
}

function getMaxActiveDevicesForRole(role: Role): number {
  if (role === ROLES.STUDENT) {
    return Math.max(1, config.maxActiveDevicesStudent);
  }
  if (role === ROLES.PARENT) {
    return Math.max(1, config.maxActiveDevicesParent);
  }
  return Math.max(1, config.maxActiveDevicesStaff);
}

async function resolveSchoolForOrg(orgName: string): Promise<{ schoolId: Types.ObjectId; schoolName: string }> {
  const trimmed = orgName.trim() || 'Delhi Public School (DPS Campus)';
  let school = await School.findOne({ name: trimmed });
  if (!school) {
    school = await School.findOne({ name: 'Delhi Public School (DPS Campus)' });
  }
  if (!school) {
    const code =
      trimmed
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 8)
        .toUpperCase() || 'DPSMAIN';
    school = await School.create({
      name: trimmed,
      code: `${code}${Date.now().toString().slice(-3)}`,
      board: 'CBSE',
      timezone: 'Asia/Kolkata',
      status: 'ACTIVE',
      plan: 'STARTER',
    });
  }
  return { schoolId: school._id, schoolName: school.name };
}

function serializeAuthUser(user: IUser) {
  return {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    schoolId: user.schoolId || null,
    teacherId: user.teacherId || null,
    studentIds: user.studentIds || [],
    organization: user.organization,
    classGrade: user.classGrade,
    avatar: user.avatar || null,
    authProvider: user.authProvider || 'local',
    isTrial: Boolean(user.isTrial),
    trialExpiresAt: user.trialExpiresAt,
    accountStatus: user.accountStatus,
  };
}

export class AuthService {
  /**
   * Issue access token (+ refresh token for regular sessions) and enforce per-role active device caps.
   * Super Admin impersonation writes an append-only AuditLog entry and NEVER mutates target user's lastLoginAt.
   */
  private static async issueUserSession(
    user: IUser,
    options?: {
      deviceMeta?: RequestDeviceMeta;
      impersonationContext?: ImpersonationActorContext;
    }
  ) {
    if (user.isTrial && user.trialExpiresAt && new Date() > user.trialExpiresAt) {
      user.accountStatus = 'DELETED';
      user.isOnline = false;
      await user.save();
      throw AppError.forbidden(
        'Your 72-Hour Student Trial access has expired and this account has been archived. Please contact institutional administration to unlock permanent access.'
      );
    }

    if (options?.impersonationContext) {
      const ctx = options.impersonationContext;
      await AuditLog.create({
        action: 'IMPERSONATE_LOGIN',
        actorId: new Types.ObjectId(ctx.actorId),
        actorEmail: ctx.actorEmail,
        actorRole: ctx.actorRole,
        targetUserId: user._id,
        targetEmail: user.email,
        schoolId: user.schoolId || null,
        reason: ctx.reason || 'Super Admin support impersonation',
        ipAddress: ctx.ipAddress || '',
        userAgent: ctx.userAgent || '',
        timestamp: new Date(),
      });

      const accessToken = signAccessToken(
        {
          userId: user._id.toString(),
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          schoolId: user.schoolId ? user.schoolId.toString() : null,
          teacherId: user.teacherId ? user.teacherId.toString() : null,
          isImpersonation: true,
          impersonatedBy: ctx.actorId,
        },
        '15m'
      );

      return {
        accessToken,
        refreshToken: null,
        user: serializeAuthUser(user),
      };
    }

    const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
    const { rawToken, tokenHash } = generateRefreshToken();
    const expiresAt = new Date(Date.now() + config.refreshTokenExpiresInDays * 24 * 60 * 60 * 1000);

    const maxDevices = getMaxActiveDevicesForRole(user.role);
    const activeTokens = await RefreshToken.find({
      userId: user._id,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: 1 })
      .select('_id');

    if (activeTokens.length >= maxDevices) {
      const excessCount = activeTokens.length - maxDevices + 1;
      const toRevokeIds = activeTokens.slice(0, excessCount).map((t) => t._id);
      await RefreshToken.updateMany(
        { _id: { $in: toRevokeIds } },
        { $set: { isRevoked: true, revokedAt: new Date() } }
      );
    }

    await RefreshToken.create({
      userId: user._id,
      schoolId: user.schoolId || null,
      tokenHash,
      sessionId,
      role: user.role,
      deviceName:
        options?.deviceMeta?.deviceName ||
        options?.deviceMeta?.userAgent ||
        'Web Browser Session',
      ipAddress: options?.deviceMeta?.ipAddress || '',
      lastUsedAt: new Date(),
      isRevoked: false,
      expiresAt,
    });

    user.currentSessionId = sessionId;
    user.lastLoginAt = new Date();
    user.lastActiveAt = new Date();
    user.isOnline = true;
    if (user.accountStatus === 'DELETED') {
      user.accountStatus = 'ACTIVE';
    }
    await user.save();

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      schoolId: user.schoolId ? user.schoolId.toString() : null,
      teacherId: user.teacherId ? user.teacherId.toString() : null,
      sessionId,
    });

    return {
      accessToken,
      refreshToken: rawToken,
      sessionId,
      user: serializeAuthUser(user),
    };
  }

  /**
   * Verify Google OAuth ID token or Access Token with Google
   */
  private static async verifyGoogleIdentity(input: GoogleLoginInput): Promise<GoogleUserProfile> {
    if (!config.googleClientId) {
      throw new AppError(
        'Google OAuth is not configured on the server. Please set GOOGLE_CLIENT_ID in backend/.env.',
        503
      );
    }

    if (input.idToken) {
      try {
        const client = new OAuth2Client(config.googleClientId);
        const ticket = await client.verifyIdToken({
          idToken: input.idToken,
          audience: config.googleClientId,
        });
        const payload = ticket.getPayload();
        if (!payload?.email || !payload.sub) {
          throw AppError.unauthorized('Google token is missing required account details');
        }
        if (!payload.email_verified) {
          throw AppError.unauthorized('Your Google email address is not verified');
        }
        return {
          googleId: payload.sub,
          email: payload.email.toLowerCase(),
          fullName: payload.name?.trim() || payload.email.split('@')[0],
          avatar: payload.picture || null,
        };
      } catch (err: unknown) {
        if (err instanceof AppError) throw err;
        throw AppError.unauthorized('Invalid or expired Google ID token');
      }
    }

    if (input.accessToken) {
      try {
        const tokenInfoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(input.accessToken)}`
        );
        if (!tokenInfoRes.ok) {
          throw AppError.unauthorized('Invalid or expired Google access token');
        }
        const tokenInfo = (await tokenInfoRes.json()) as {
          aud?: string;
          azp?: string;
          email_verified?: string | boolean;
        };

        const tokenAudience = tokenInfo.aud || tokenInfo.azp;
        if (tokenAudience !== config.googleClientId) {
          throw AppError.unauthorized('Google access token was not issued for this application');
        }

        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${input.accessToken}` },
        });
        if (!userInfoRes.ok) {
          throw AppError.unauthorized('Failed to fetch Google user profile');
        }

        const profile = (await userInfoRes.json()) as {
          sub?: string;
          email?: string;
          email_verified?: boolean;
          name?: string;
          picture?: string;
        };

        if (!profile.email || !profile.sub) {
          throw AppError.unauthorized('Google profile is missing email or user identifier');
        }
        if (!profile.email_verified) {
          throw AppError.unauthorized('Your Google email address is not verified');
        }

        return {
          googleId: profile.sub,
          email: profile.email.toLowerCase(),
          fullName: profile.name?.trim() || profile.email.split('@')[0],
          avatar: profile.picture || null,
        };
      } catch (err: unknown) {
        if (err instanceof AppError) throw err;
        throw AppError.unauthorized('Google authentication verification failed');
      }
    }

    throw AppError.badRequest('Either idToken or accessToken is required for Google login');
  }

  /**
   * User Login with email & password
   */
  static async login(
    input: LoginInput,
    options?: {
      deviceMeta?: RequestDeviceMeta;
      impersonationContext?: ImpersonationActorContext;
    }
  ) {
    const user = await User.findOne({ email: input.email.toLowerCase() }).select('+password');
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const isMatch = await user.comparePassword(input.password);
    if (!isMatch) {
      throw new AppError('Invalid email or password', 401);
    }

    return AuthService.issueUserSession(user, options);
  }

  /**
   * Direct Login / Sign-up via Google OAuth
   */
  static async googleLogin(input: GoogleLoginInput, deviceMeta?: RequestDeviceMeta) {
    const googleProfile = await AuthService.verifyGoogleIdentity(input);

    let user = await User.findOne({ email: googleProfile.email });

    if (user) {
      if (!user.googleId) {
        user.googleId = googleProfile.googleId;
      }
      if (googleProfile.avatar) {
        user.avatar = googleProfile.avatar;
      }
      if (!user.authProvider) {
        user.authProvider = 'google';
      }
      return AuthService.issueUserSession(user, { deviceMeta });
    }

    const trialExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const safeFullName =
      googleProfile.fullName.length >= 2
        ? googleProfile.fullName.slice(0, 100)
        : 'Mentora Student';
    const { schoolId, schoolName } = await resolveSchoolForOrg('Delhi Public School (DPS Campus)');

    user = await User.create({
      fullName: safeFullName,
      email: googleProfile.email,
      phone: '',
      plainPassword: 'Signed in via Google OAuth',
      role: ROLES.STUDENT,
      schoolId,
      teacherId: null,
      organization: schoolName,
      classGrade: 'Class 12-A',
      googleId: googleProfile.googleId,
      avatar: googleProfile.avatar,
      authProvider: 'google',
      isTrial: true,
      trialExpiresAt: trialExpiry,
      accountStatus: 'TRIAL',
      createdByName: 'Google OAuth (Public 72hr Trial)',
      createdByRole: 'STUDENT',
    });

    await EmailService.sendWelcomeEmail({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || 'Not provided (Google OAuth)',
      role: 'STUDENT',
      organization: schoolName,
      classGrade: user.classGrade,
      temporaryPassword: 'Signed in via Google OAuth',
      isTrial: true,
    });

    return AuthService.issueUserSession(user, { deviceMeta });
  }

  /**
   * Audited Super Admin Impersonation Login (never mutates target user's lastLoginAt).
   */
  static async impersonateUser(targetUserId: string, impersonationContext: ImpersonationActorContext) {
    const user = await User.findById(targetUserId);
    if (!user) {
      throw AppError.notFound('Target account not found');
    }

    return AuthService.issueUserSession(user, { impersonationContext });
  }

  /**
   * Refresh Access Token and rotate RefreshToken hash safely.
   */
  static async refreshAccessToken(rawRefreshToken: string, deviceMeta?: RequestDeviceMeta) {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const tokenRecord = await RefreshToken.findOne({ tokenHash });

    if (!tokenRecord || tokenRecord.isRevoked || tokenRecord.expiresAt <= new Date()) {
      throw AppError.unauthorized('Refresh token is invalid, revoked, or expired');
    }

    const user = await User.findById(tokenRecord.userId);
    if (!user || user.accountStatus === 'DELETED') {
      throw AppError.unauthorized('Account is no longer active');
    }

    const { rawToken: nextRawToken, tokenHash: nextHash } = generateRefreshToken();
    tokenRecord.tokenHash = nextHash;
    tokenRecord.lastUsedAt = new Date();
    tokenRecord.expiresAt = new Date(
      Date.now() + config.refreshTokenExpiresInDays * 24 * 60 * 60 * 1000
    );
    if (deviceMeta?.ipAddress) tokenRecord.ipAddress = deviceMeta.ipAddress;
    if (deviceMeta?.deviceName) tokenRecord.deviceName = deviceMeta.deviceName;
    await tokenRecord.save();

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      schoolId: user.schoolId ? user.schoolId.toString() : null,
      teacherId: user.teacherId ? user.teacherId.toString() : null,
      sessionId: tokenRecord.sessionId,
    });

    return {
      accessToken,
      refreshToken: nextRawToken,
      sessionId: tokenRecord.sessionId,
      user: serializeAuthUser(user),
    };
  }

  /**
   * Revoke all other active sessions/devices for the current user except the active sessionId.
   */
  static async revokeOtherSessions(
    userId: string,
    currentSessionId: string | undefined,
    meta?: { actorEmail: string; actorRole: string; schoolId: string | null; ipAddress?: string; userAgent?: string }
  ) {
    const query: Record<string, unknown> = {
      userId: new Types.ObjectId(userId),
      isRevoked: false,
    };
    if (currentSessionId) {
      query.sessionId = { $ne: currentSessionId };
    }

    const updateResult = await RefreshToken.updateMany(query, {
      $set: { isRevoked: true, revokedAt: new Date() },
    });

    await AuditLog.create({
      action: 'SESSION_REVOKED_OTHERS',
      actorId: new Types.ObjectId(userId),
      actorEmail: meta?.actorEmail || 'unknown@mentora.edu',
      actorRole: meta?.actorRole || ROLES.STUDENT,
      targetUserId: new Types.ObjectId(userId),
      targetEmail: meta?.actorEmail || null,
      schoolId: meta?.schoolId && Types.ObjectId.isValid(meta.schoolId) ? new Types.ObjectId(meta.schoolId) : null,
      reason: `User revoked ${updateResult.modifiedCount} other active device session(s)`,
      ipAddress: meta?.ipAddress || '',
      userAgent: meta?.userAgent || '',
      timestamp: new Date(),
    });

    return {
      revokedCount: updateResult.modifiedCount,
      keptSessionId: currentSessionId || null,
    };
  }

  /**
   * User Registration (Public self-registration strictly for Students with 72-Hour Trial)
   */
  static async register(input: RegisterInput, deviceMeta?: RequestDeviceMeta) {
    if (input.role && input.role !== ROLES.STUDENT) {
      throw AppError.forbidden(
        'Forbidden: Public registration is strictly reserved for Students (72-Hour Free Trial). Teachers must be created by their School Admin, and Admins by Super Admin.'
      );
    }

    const existingUser = await User.findOne({ email: input.email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${input.email}' already exists`);
    }

    const orgName = input.organization?.trim() || 'Delhi Public School (DPS Campus)';
    const { schoolId, schoolName } = await resolveSchoolForOrg(orgName);
    const trialExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const newUser = await User.create({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      password: input.password,
      plainPassword: input.password,
      role: ROLES.STUDENT,
      schoolId,
      teacherId: null,
      organization: schoolName,
      classGrade: input.classGrade?.trim() || 'Class 12-A',
      isTrial: true,
      trialExpiresAt: trialExpiry,
      accountStatus: 'TRIAL',
      createdByName: 'Self-Registered (Public 72hr Trial)',
      createdByRole: 'STUDENT',
    });

    await EmailService.sendWelcomeEmail({
      fullName: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      role: 'STUDENT',
      organization: schoolName,
      classGrade: newUser.classGrade,
      temporaryPassword: input.password,
      isTrial: true,
    });

    return AuthService.issueUserSession(newUser, { deviceMeta });
  }

  /**
   * User Logout (revokes current session RefreshToken and updates online state)
   */
  static async logout(userId: string, sessionId?: string) {
    if (sessionId) {
      await RefreshToken.updateMany(
        { userId: new Types.ObjectId(userId), sessionId, isRevoked: false },
        { $set: { isRevoked: true, revokedAt: new Date() } }
      );
    }

    const remainingActive = await RefreshToken.findOne({
      userId: new Types.ObjectId(userId),
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .select('sessionId');

    const user = await User.findById(userId);
    if (user) {
      user.lastLogoutAt = new Date();
      user.lastActiveAt = new Date();
      user.isOnline = Boolean(remainingActive);
      user.currentSessionId = remainingActive ? remainingActive.sessionId : null;
      await user.save();
    }
    return { success: true };
  }

  /**
   * Get authenticated user profile
   */
  static async getCurrentUser(userId: string) {
    const user = await User.findById(userId).populate('teacherId');
    if (!user) {
      throw AppError.notFound('User profile not found');
    }
    return user;
  }
}

import { OAuth2Client } from 'google-auth-library';
import { User, IUser } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { AppError } from '../errors/app-error.js';
import { GoogleLoginInput, LoginInput, RegisterInput } from '../schemas/auth.schema.js';
import { signAccessToken } from '../utils/token.js';
import { ROLES } from '../constants/index.js';
import { EmailService } from './email.service.js';
import { config } from '../config/env.js';

interface GoogleUserProfile {
  googleId: string;
  email: string;
  fullName: string;
  avatar: string | null;
}

export class AuthService {
  /**
   * Validate trial status, update active session, and return signed JWT + sanitized user payload
   */
  private static async issueUserSession(
    user: IUser,
    options?: { isSuperAdminImpersonation?: boolean }
  ) {
    if (user.isTrial && user.trialExpiresAt && new Date() > user.trialExpiresAt) {
      user.accountStatus = 'DELETED';
      user.isOnline = false;
      await user.save();
      throw AppError.forbidden(
        'Your 72-Hour Student Trial access has expired and this account has been archived. Please contact institutional administration to unlock permanent access.'
      );
    }

    let sessionId = user.currentSessionId;
    if (!options?.isSuperAdminImpersonation) {
      sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
      user.currentSessionId = sessionId;
      user.lastLoginAt = new Date();
      user.lastActiveAt = new Date();
      user.isOnline = true;
      if (user.accountStatus === 'DELETED') {
        user.accountStatus = 'ACTIVE';
      }
      await user.save();
    }

    const tokenPayload = {
      userId: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      teacherId: user.teacherId ? user.teacherId.toString() : null,
      sessionId: sessionId || undefined,
    };

    const accessToken = signAccessToken(tokenPayload);

    return {
      accessToken,
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        teacherId: user.teacherId,
        organization: user.organization,
        classGrade: user.classGrade,
        avatar: user.avatar || null,
        authProvider: user.authProvider || 'local',
        isTrial: Boolean(user.isTrial),
        trialExpiresAt: user.trialExpiresAt,
        accountStatus: user.accountStatus,
      },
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
      } catch (err: any) {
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
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        throw AppError.unauthorized('Google authentication verification failed');
      }
    }

    throw AppError.badRequest('Either idToken or accessToken is required for Google login');
  }

  /**
   * User Login with email & password
   */
  static async login(input: LoginInput, options?: { isSuperAdminImpersonation?: boolean }) {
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
   * Matches existing user by Google email (any role), or provisions a new 72-Hour Student Trial account.
   */
  static async googleLogin(input: GoogleLoginInput) {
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
      return AuthService.issueUserSession(user);
    }

    const trialExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const safeFullName =
      googleProfile.fullName.length >= 2
        ? googleProfile.fullName.slice(0, 100)
        : 'Mentora Student';

    user = await User.create({
      fullName: safeFullName,
      email: googleProfile.email,
      phone: '',
      plainPassword: 'Signed in via Google OAuth',
      role: ROLES.STUDENT,
      teacherId: null,
      organization: 'Delhi Public School (DPS Campus)',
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
      organization: user.organization || 'Delhi Public School (DPS Campus)',
      classGrade: user.classGrade,
      temporaryPassword: 'Signed in via Google OAuth',
      isTrial: true,
    });

    return AuthService.issueUserSession(user);
  }

  /**
   * Super Admin Stealth Direct Login:
   * Direct login by user ID without recording login time or modifying active sessions.
   */
  static async impersonateUser(targetUserId: string) {
    const user = await User.findById(targetUserId);
    if (!user) {
      throw AppError.notFound('Target account not found');
    }

    const tokenPayload = {
      userId: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      teacherId: user.teacherId ? user.teacherId.toString() : null,
      sessionId: user.currentSessionId || undefined,
    };

    const accessToken = signAccessToken(tokenPayload);

    return {
      accessToken,
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        teacherId: user.teacherId,
        organization: user.organization,
        classGrade: user.classGrade,
        isTrial: Boolean(user.isTrial),
        trialExpiresAt: user.trialExpiresAt,
        accountStatus: user.accountStatus,
      },
    };
  }

  /**
   * User Registration (Public self-registration strictly for Students with 72-Hour Trial)
   */
  static async register(input: RegisterInput) {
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
    const trialExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72 hours from now

    const newUser = await User.create({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      password: input.password,
      plainPassword: input.password,
      role: ROLES.STUDENT,
      teacherId: null,
      organization: orgName,
      classGrade: input.classGrade?.trim() || 'Class 12-A',
      isTrial: true,
      trialExpiresAt: trialExpiry,
      accountStatus: 'TRIAL',
      createdByName: 'Self-Registered (Public 72hr Trial)',
      createdByRole: 'STUDENT',
      lastLoginAt: new Date(),
      lastActiveAt: new Date(),
      isOnline: true,
    });

    const sessionId = Math.random().toString(36).substring(2) + Date.now().toString(36);
    newUser.currentSessionId = sessionId;
    await newUser.save();

    // Send professional onboarding credentials email
    await EmailService.sendWelcomeEmail({
      fullName: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      role: 'STUDENT',
      organization: orgName,
      classGrade: newUser.classGrade,
      temporaryPassword: input.password,
      isTrial: true,
    });

    const tokenPayload = {
      userId: newUser._id.toString(),
      email: newUser.email,
      fullName: newUser.fullName,
      role: newUser.role,
      teacherId: null,
      sessionId,
    };

    const accessToken = signAccessToken(tokenPayload);

    return {
      accessToken,
      user: {
        _id: newUser._id,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        teacherId: newUser.teacherId,
        organization: newUser.organization,
        classGrade: newUser.classGrade,
        isTrial: newUser.isTrial,
        trialExpiresAt: newUser.trialExpiresAt,
        accountStatus: newUser.accountStatus,
      },
    };
  }

  /**
   * User Logout
   */
  static async logout(userId: string) {
    const user = await User.findById(userId);
    if (user) {
      user.isOnline = false;
      user.lastLogoutAt = new Date();
      user.lastActiveAt = new Date();
      user.currentSessionId = null;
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

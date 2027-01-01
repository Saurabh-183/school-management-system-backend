import jwt, { SignOptions } from 'jsonwebtoken';
import crypto from 'crypto';
import { config } from '../config/env.js';
import { Role } from '../constants/index.js';

export interface TokenPayload {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  schoolId: string | null;
  teacherId?: string | null;
  sessionId?: string;
  isImpersonation?: boolean;
  impersonatedBy?: string;
}

export const signAccessToken = (payload: TokenPayload, expiresIn?: SignOptions['expiresIn']): string => {
  const options: SignOptions = {
    expiresIn: (expiresIn ?? config.jwtExpiresIn) as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.jwtSecret, options);
};

export const verifyAccessToken = (token: string): TokenPayload => {
  return jwt.verify(token, config.jwtSecret) as TokenPayload;
};

export const generateRefreshToken = (): { rawToken: string; tokenHash: string } => {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  return { rawToken, tokenHash };
};

export const hashRefreshToken = (rawToken: string): string => {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

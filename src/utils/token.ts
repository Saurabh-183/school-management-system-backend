import jwt, { SignOptions } from 'jsonwebtoken';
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
}

export const signAccessToken = (payload: TokenPayload): string => {
  const options: SignOptions = {
    expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, config.jwtSecret, options);
};

export const verifyAccessToken = (token: string): TokenPayload => {
  return jwt.verify(token, config.jwtSecret) as TokenPayload;
};

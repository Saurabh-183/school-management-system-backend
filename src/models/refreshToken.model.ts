import { Schema, model, Document, Types } from 'mongoose';
import { Role, ROLES } from '../constants/index.js';

export interface IRefreshToken extends Document {
  userId: Types.ObjectId;
  schoolId?: Types.ObjectId | null;
  tokenHash: string;
  sessionId: string;
  role: Role;
  deviceName: string;
  ipAddress: string;
  lastUsedAt: Date;
  isRevoked: boolean;
  revokedAt?: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
    },
    deviceName: {
      type: String,
      default: 'Unknown Device',
      trim: true,
      maxlength: 200,
    },
    ipAddress: {
      type: String,
      default: '',
      trim: true,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_, ret) => {
        delete (ret as Record<string, unknown>).__v;
        delete (ret as Record<string, unknown>).tokenHash;
        return ret;
      },
    },
  }
);

// MongoDB TTL index automatically purges expired refresh tokens
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ userId: 1, isRevoked: 1, createdAt: 1 });

export const RefreshToken = model<IRefreshToken>('RefreshToken', refreshTokenSchema);

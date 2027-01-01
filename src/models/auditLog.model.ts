import { Schema, model, Document, Types } from 'mongoose';
import { AppError } from '../errors/app-error.js';

export interface IAuditLog extends Document {
  action: string;
  actorId: Types.ObjectId;
  actorEmail: string;
  actorRole: string;
  targetUserId?: Types.ObjectId | null;
  targetEmail?: string | null;
  schoolId?: Types.ObjectId | null;
  reason: string;
  ipAddress: string;
  userAgent: string;
  metadata?: Record<string, unknown>;
  timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
      immutable: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
      immutable: true,
    },
    actorEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      immutable: true,
    },
    actorRole: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
      immutable: true,
    },
    targetEmail: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
      immutable: true,
    },
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
      immutable: true,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Reason cannot exceed 300 characters'],
      immutable: true,
    },
    ipAddress: {
      type: String,
      default: '',
      trim: true,
      immutable: true,
    },
    userAgent: {
      type: String,
      default: '',
      trim: true,
      immutable: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
      immutable: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
      immutable: true,
    },
  },
  {
    versionKey: false,
    toJSON: {
      virtuals: true,
    },
  }
);

auditLogSchema.index({ schoolId: 1, timestamp: -1 });
auditLogSchema.index({ actorId: 1, timestamp: -1 });

const rejectMutation = function () {
  throw AppError.forbidden('AuditLog is strictly append-only and cannot be modified or deleted.');
};

auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('replaceOne', rejectMutation);
auditLogSchema.pre('deleteOne', { document: true, query: true }, rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);
auditLogSchema.pre('findOneAndDelete', rejectMutation);

export const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);

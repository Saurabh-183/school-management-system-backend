import { Schema, model, Document, Types } from 'mongoose';

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type LeaveApplicantRole = 'STUDENT' | 'TEACHER';
export type LeaveApproverRole = 'TEACHER' | 'PRINCIPAL';

export interface ILeaveRequest extends Document {
  schoolId: Types.ObjectId;
  applicantId: Types.ObjectId;
  applicantRole: LeaveApplicantRole;
  classSectionId?: Types.ObjectId | null;
  approverId?: Types.ObjectId | null;
  approverRole: LeaveApproverRole;
  fromDate: Date;
  toDate: Date;
  reason: string;
  status: LeaveStatus;
  markAbsentOnApproval: boolean;
  reviewComment: string;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const leaveRequestSchema = new Schema<ILeaveRequest>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    applicantId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'applicantId is required'],
      index: true,
    },
    applicantRole: {
      type: String,
      enum: ['STUDENT', 'TEACHER'],
      required: true,
      index: true,
    },
    classSectionId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassSection',
      default: null,
      index: true,
    },
    approverId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    approverRole: {
      type: String,
      enum: ['TEACHER', 'PRINCIPAL'],
      required: true,
    },
    fromDate: {
      type: Date,
      required: [true, 'fromDate is required'],
    },
    toDate: {
      type: Date,
      required: [true, 'toDate is required'],
    },
    reason: {
      type: String,
      required: [true, 'Leave reason is required'],
      trim: true,
      minlength: [3, 'Reason must be at least 3 characters'],
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    markAbsentOnApproval: {
      type: Boolean,
      default: true,
    },
    reviewComment: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Review comment cannot exceed 300 characters'],
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_, ret) => {
        delete (ret as Record<string, unknown>).__v;
        return ret;
      },
    },
  }
);

leaveRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });
leaveRequestSchema.index({ schoolId: 1, approverId: 1, status: 1 });
leaveRequestSchema.index({ schoolId: 1, applicantId: 1, createdAt: -1 });

export const LeaveRequest = model<ILeaveRequest>('LeaveRequest', leaveRequestSchema);

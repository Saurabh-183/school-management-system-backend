import { Schema, model, Document, Types } from 'mongoose';

export type SchoolPlan = 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';
export type SchoolStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface ISchool extends Document {
  name: string;
  code: string;
  board: string;
  timezone: string;
  logoUrl: string;
  address?: string;
  phone?: string;
  email?: string;
  principalId?: Types.ObjectId | null;
  status: SchoolStatus;
  plan: SchoolPlan;
  currentAcademicYearId?: Types.ObjectId | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const schoolSchema = new Schema<ISchool>(
  {
    name: {
      type: String,
      required: [true, 'School name is required'],
      trim: true,
      minlength: [2, 'School name must be at least 2 characters'],
      maxlength: [150, 'School name cannot exceed 150 characters'],
      unique: true,
    },
    code: {
      type: String,
      required: [true, 'School code is required'],
      trim: true,
      uppercase: true,
      unique: true,
      index: true,
    },
    board: {
      type: String,
      default: 'CBSE',
      trim: true,
      maxlength: [60, 'Board name cannot exceed 60 characters'],
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
      trim: true,
    },
    logoUrl: {
      type: String,
      default: '',
      trim: true,
    },
    address: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },
    principalId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    plan: {
      type: String,
      enum: ['FREE', 'STARTER', 'PRO', 'ENTERPRISE'],
      default: 'STARTER',
      index: true,
    },
    currentAcademicYearId: {
      type: Schema.Types.ObjectId,
      default: null,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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

export const School = model<ISchool>('School', schoolSchema);

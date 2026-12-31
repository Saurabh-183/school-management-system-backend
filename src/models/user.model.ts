import { Schema, model, Document, Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES, Role } from '../constants/index.js';

export interface IUser extends Document {
  fullName: string;
  email: string;
  phone: string;
  password?: string;
  plainPassword?: string;
  role: Role;
  schoolId?: Types.ObjectId | null;
  teacherId?: Types.ObjectId | null;
  classroomId?: Types.ObjectId | null;
  studentIds?: Types.ObjectId[];
  organization?: string;
  classGrade?: string;
  currentSessionId?: string | null;
  createdBy?: Types.ObjectId | null;
  createdByName?: string;
  createdByRole?: string;
  isTrial?: boolean;
  trialExpiresAt?: Date | null;
  accountStatus?: 'ACTIVE' | 'EXPIRED' | 'DELETED' | 'TRIAL';
  lastLoginAt?: Date | null;
  lastLogoutAt?: Date | null;
  lastActiveAt?: Date | null;
  isOnline?: boolean;
  googleId?: string | null;
  avatar?: string | null;
  authProvider?: 'local' | 'google';
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters long'],
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
      index: true,
    },
    phone: {
      type: String,
      required: [
        function (this: IUser) {
          return !this.googleId;
        },
        'Phone number is required',
      ],
      default: '',
      trim: true,
    },
    password: {
      type: String,
      default: '$2a$10$vI8aWBnW3fID.ZQ4/zo1G.q1lR5J6q87K8uB/3F2p1k78YtP12Syy', // default: Password@123
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: Object.values(ROLES),
        message: 'Role must be SUPER_ADMIN, PRINCIPAL, ADMIN, TEACHER, STUDENT, or PARENT',
      },
      default: ROLES.STUDENT,
      index: true,
    },
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
    },
    classroomId: {
      type: Schema.Types.ObjectId,
      ref: 'Classroom',
      default: null,
      index: true,
    },
    studentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    organization: {
      type: String,
      default: 'Delhi Public School (DPS Campus)',
      trim: true,
    },
    classGrade: {
      type: String,
      default: 'Class 12-A',
      trim: true,
    },
    currentSessionId: {
      type: String,
      default: null,
    },
    plainPassword: {
      type: String,
      default: 'Password@123',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdByName: {
      type: String,
      default: 'System Administrator',
    },
    createdByRole: {
      type: String,
      default: 'SUPER_ADMIN',
    },
    isTrial: {
      type: Boolean,
      default: false,
    },
    trialExpiresAt: {
      type: Date,
      default: null,
    },
    accountStatus: {
      type: String,
      enum: ['ACTIVE', 'EXPIRED', 'DELETED', 'TRIAL'],
      default: 'ACTIVE',
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastLogoutAt: {
      type: Date,
      default: null,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    googleId: {
      type: String,
      default: null,
      index: true,
    },
    avatar: {
      type: String,
      default: null,
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_, ret) => {
        delete (ret as Record<string, unknown>).__v;
        delete (ret as Record<string, unknown>).password;
        return ret;
      },
    },
  }
);

// Hash password before saving if modified
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.password) return false;
  return await bcrypt.compare(candidatePassword, this.password);
};

export const User = model<IUser>('User', userSchema);

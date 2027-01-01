import { Schema, model, Document, Types } from 'mongoose';

export type EnrollmentStatus = 'ACTIVE' | 'PROMOTED' | 'TRANSFERRED' | 'WITHDRAWN';

export interface IEnrollment extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  studentId: Types.ObjectId;
  rollNo: string;
  admissionNo: string;
  parentIds: Types.ObjectId[];
  status: EnrollmentStatus;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const enrollmentSchema = new Schema<IEnrollment>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicYear',
      required: [true, 'academicYearId is required'],
      index: true,
    },
    classSectionId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassSection',
      required: [true, 'classSectionId is required'],
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'studentId is required'],
      index: true,
    },
    rollNo: {
      type: String,
      required: [true, 'rollNo is required'],
      trim: true,
      maxlength: [32, 'rollNo cannot exceed 32 characters'],
    },
    admissionNo: {
      type: String,
      required: [true, 'admissionNo is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'admissionNo cannot exceed 40 characters'],
    },
    parentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PROMOTED', 'TRANSFERRED', 'WITHDRAWN'],
      default: 'ACTIVE',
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

enrollmentSchema.index({ schoolId: 1, academicYearId: 1, studentId: 1 }, { unique: true });
enrollmentSchema.index({ schoolId: 1, admissionNo: 1 }, { unique: true });
enrollmentSchema.index({ schoolId: 1, classSectionId: 1, rollNo: 1 }, { unique: true });

export const Enrollment = model<IEnrollment>('Enrollment', enrollmentSchema);

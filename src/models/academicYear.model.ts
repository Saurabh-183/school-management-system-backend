import { Schema, model, Document, Types } from 'mongoose';

export interface IAcademicYear extends Document {
  schoolId: Types.ObjectId;
  label: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const academicYearSchema = new Schema<IAcademicYear>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    label: {
      type: String,
      required: [true, 'Academic year label is required'],
      trim: true,
      maxlength: [40, 'Academic year label cannot exceed 40 characters'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
    isActive: {
      type: Boolean,
      default: false,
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

academicYearSchema.index({ schoolId: 1, label: 1 }, { unique: true });
academicYearSchema.index({ schoolId: 1, isActive: 1 });

export const AcademicYear = model<IAcademicYear>('AcademicYear', academicYearSchema);

import { Schema, model, Document, Types } from 'mongoose';

export interface IClassSection extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  grade: string;
  section: string;
  classTeacherId?: Types.ObjectId | null;
  room: string;
  capacity: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const classSectionSchema = new Schema<IClassSection>(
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
    grade: {
      type: String,
      required: [true, 'Grade level is required'],
      trim: true,
      maxlength: [60, 'Grade cannot exceed 60 characters'],
    },
    section: {
      type: String,
      required: [true, 'Section is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Section cannot exceed 20 characters'],
    },
    classTeacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
      index: true,
    },
    room: {
      type: String,
      default: '',
      trim: true,
      maxlength: [40, 'Room cannot exceed 40 characters'],
    },
    capacity: {
      type: Number,
      default: 40,
      min: [1, 'Capacity must be at least 1'],
      max: [500, 'Capacity cannot exceed 500'],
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

classSectionSchema.index(
  { schoolId: 1, academicYearId: 1, grade: 1, section: 1 },
  { unique: true }
);

export const ClassSection = model<IClassSection>('ClassSection', classSectionSchema);

import { Schema, model, Document, Types } from 'mongoose';

export interface ISubjectAllocation extends Document {
  schoolId: Types.ObjectId;
  academicYearId?: Types.ObjectId | null;
  classSectionId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId: Types.ObjectId;
  weeklyPeriods: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const subjectAllocationSchema = new Schema<ISubjectAllocation>(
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
      default: null,
      index: true,
    },
    classSectionId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassSection',
      required: [true, 'classSectionId is required'],
      index: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'subjectId is required'],
      index: true,
    },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'teacherId is required'],
      index: true,
    },
    weeklyPeriods: {
      type: Number,
      default: 5,
      min: [1, 'weeklyPeriods must be at least 1'],
      max: [40, 'weeklyPeriods cannot exceed 40'],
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

subjectAllocationSchema.index(
  { schoolId: 1, classSectionId: 1, subjectId: 1, teacherId: 1 },
  { unique: true }
);

export const SubjectAllocation = model<ISubjectAllocation>('SubjectAllocation', subjectAllocationSchema);

import { Schema, model, Document, Types } from 'mongoose';

export interface IExam extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  name: string;
  term: string;
  examDate: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const examSchema = new Schema<IExam>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true, index: true },
    classSectionId: { type: Schema.Types.ObjectId, ref: 'ClassSection', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    term: { type: String, default: 'Term 1', trim: true, maxlength: 60 },
    examDate: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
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

examSchema.index({ schoolId: 1, academicYearId: 1, classSectionId: 1, name: 1 }, { unique: true });

export const Exam = model<IExam>('Exam', examSchema);

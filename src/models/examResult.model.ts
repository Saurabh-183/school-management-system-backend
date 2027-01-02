import { Schema, model, Document, Types } from 'mongoose';

export type ExamWorkflowStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED';

export interface IExamResult extends Document {
  schoolId: Types.ObjectId;
  examId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  subjectId: Types.ObjectId;
  studentId: Types.ObjectId;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  letterGrade: string;
  remarks: string;
  workflowStatus: ExamWorkflowStatus;
  enteredBy: Types.ObjectId;
  submittedAt?: Date | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const examResultSchema = new Schema<IExamResult>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    classSectionId: { type: Schema.Types.ObjectId, ref: 'ClassSection', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    marksObtained: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 1, default: 100 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    letterGrade: { type: String, required: true, trim: true },
    remarks: { type: String, default: '', trim: true, maxlength: 300 },
    workflowStatus: {
      type: String,
      enum: ['DRAFT', 'SUBMITTED', 'APPROVED', 'PUBLISHED'],
      default: 'DRAFT',
      index: true,
    },
    enteredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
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

examResultSchema.index({ schoolId: 1, examId: 1, subjectId: 1, studentId: 1 }, { unique: true });

export const ExamResult = model<IExamResult>('ExamResult', examResultSchema);

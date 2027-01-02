import { Schema, model, Document, Types } from 'mongoose';

export type SubmissionStatus = 'SUBMITTED' | 'LATE' | 'GRADED';

export interface ISubmission extends Document {
  schoolId: Types.ObjectId;
  assignmentId: Types.ObjectId;
  studentId: Types.ObjectId;
  objectKey: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  notes: string;
  submittedAt: Date;
  isLate: boolean;
  status: SubmissionStatus;
  marksAwarded?: number | null;
  feedback: string;
  gradedBy?: Types.ObjectId | null;
  gradedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const submissionSchema = new Schema<ISubmission>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    objectKey: { type: String, required: true, trim: true },
    fileName: { type: String, default: 'submission.pdf', trim: true },
    mimeType: { type: String, default: 'application/pdf', trim: true },
    fileSizeBytes: { type: Number, default: 0, min: 0 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    submittedAt: { type: Date, default: Date.now },
    isLate: { type: Boolean, default: false, index: true },
    status: { type: String, enum: ['SUBMITTED', 'LATE', 'GRADED'], default: 'SUBMITTED', index: true },
    marksAwarded: { type: Number, default: null, min: 0 },
    feedback: { type: String, default: '', trim: true, maxlength: 1000 },
    gradedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    gradedAt: { type: Date, default: null },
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

submissionSchema.index({ schoolId: 1, assignmentId: 1, studentId: 1 }, { unique: true });

export const Submission = model<ISubmission>('Submission', submissionSchema);

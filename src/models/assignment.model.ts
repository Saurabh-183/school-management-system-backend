import { Schema, model, Document, Types } from 'mongoose';

export interface IAssignment extends Document {
  schoolId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId: Types.ObjectId;
  title: string;
  description: string;
  dueDate: Date;
  maxMarks: number;
  attachmentKey?: string | null;
  allowLateSubmission: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const assignmentSchema = new Schema<IAssignment>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    classSectionId: { type: Schema.Types.ObjectId, ref: 'ClassSection', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 3000 },
    dueDate: { type: Date, required: true, index: true },
    maxMarks: { type: Number, default: 100, min: 1, max: 1000 },
    attachmentKey: { type: String, default: null, trim: true },
    allowLateSubmission: { type: Boolean, default: true },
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

assignmentSchema.index({ schoolId: 1, classSectionId: 1, dueDate: 1 });

export const Assignment = model<IAssignment>('Assignment', assignmentSchema);

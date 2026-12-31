import { Schema, model, Document, Types } from 'mongoose';

export type AssessmentType = 'EXAM' | 'QUIZ' | 'ASSIGNMENT' | 'PROJECT';

export interface IGrade extends Document {
  schoolId: Types.ObjectId;
  studentId: Types.ObjectId;
  subjectId: Types.ObjectId;
  classroomId?: Types.ObjectId | null;
  title: string;
  assessmentType: AssessmentType;
  score: number;
  maxScore: number;
  letterGrade: string;
  remarks?: string;
  term: string;
  gradedBy: Types.ObjectId;
  gradedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const gradeSchema = new Schema<IGrade>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'studentId is required'],
      index: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'subjectId is required'],
      index: true,
    },
    classroomId: {
      type: Schema.Types.ObjectId,
      ref: 'Classroom',
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Assessment title is required'],
      trim: true,
      maxlength: [120, 'Title cannot exceed 120 characters'],
    },
    assessmentType: {
      type: String,
      enum: ['EXAM', 'QUIZ', 'ASSIGNMENT', 'PROJECT'],
      default: 'EXAM',
    },
    score: {
      type: Number,
      required: [true, 'Score is required'],
      min: [0, 'Score cannot be negative'],
    },
    maxScore: {
      type: Number,
      required: [true, 'Max score is required'],
      min: [1, 'Max score must be positive'],
      default: 100,
    },
    letterGrade: {
      type: String,
      required: true,
      trim: true,
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Remarks cannot exceed 300 characters'],
    },
    term: {
      type: String,
      default: 'Term 1 (2026-27)',
      trim: true,
    },
    gradedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    gradedAt: {
      type: Date,
      default: Date.now,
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

gradeSchema.index({ schoolId: 1, studentId: 1, subjectId: 1, title: 1 }, { unique: true });

export const Grade = model<IGrade>('Grade', gradeSchema);

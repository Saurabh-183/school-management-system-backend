import { Schema, model, Document, Types } from 'mongoose';

export interface ISubject extends Document {
  schoolId: Types.ObjectId;
  name: string;
  code: string;
  department: string;
  classroomId?: Types.ObjectId | null;
  teacherId?: Types.ObjectId | null;
  credits: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const subjectSchema = new Schema<ISubject>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
      maxlength: [100, 'Subject name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Subject code is required'],
      trim: true,
      uppercase: true,
      maxlength: [24, 'Subject code cannot exceed 24 characters'],
    },
    department: {
      type: String,
      default: 'General',
      trim: true,
      maxlength: [80, 'Department cannot exceed 80 characters'],
      index: true,
    },
    classroomId: {
      type: Schema.Types.ObjectId,
      ref: 'Classroom',
      default: null,
      index: true,
    },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
      index: true,
    },
    credits: {
      type: Number,
      default: 4,
      min: [1, 'Credits must be at least 1'],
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

subjectSchema.index({ schoolId: 1, code: 1 }, { unique: true });

export const Subject = model<ISubject>('Subject', subjectSchema);

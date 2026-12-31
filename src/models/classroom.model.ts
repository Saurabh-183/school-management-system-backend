import { Schema, model, Document, Types } from 'mongoose';

export interface IClassroom extends Document {
  schoolId: Types.ObjectId;
  name: string;
  section: string;
  academicYear: string;
  classTeacherId?: Types.ObjectId | null;
  capacity: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const classroomSchema = new Schema<IClassroom>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Classroom name is required'],
      trim: true,
      maxlength: [80, 'Classroom name cannot exceed 80 characters'],
    },
    section: {
      type: String,
      default: 'A',
      trim: true,
      maxlength: [20, 'Section cannot exceed 20 characters'],
    },
    academicYear: {
      type: String,
      default: '2026-2027',
      trim: true,
    },
    classTeacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
      index: true,
    },
    capacity: {
      type: Number,
      default: 40,
      min: [1, 'Capacity must be at least 1'],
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

classroomSchema.index({ schoolId: 1, name: 1, section: 1, academicYear: 1 }, { unique: true });

export const Classroom = model<IClassroom>('Classroom', classroomSchema);

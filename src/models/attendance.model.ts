import { Schema, model, Document, Types } from 'mongoose';
import { ATTENDANCE_STATUS, AttendanceStatus } from '../constants/index.js';

export interface IAttendance extends Document {
  schoolId: Types.ObjectId;
  studentId: Types.ObjectId;
  classroomId?: Types.ObjectId | null;
  classSectionId?: Types.ObjectId | null;
  subjectId?: Types.ObjectId | null;
  sessionId?: Types.ObjectId | null;
  periodNo: number;
  date: Date;
  status: AttendanceStatus;
  remarks?: string;
  markedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<IAttendance>(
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
    classroomId: {
      type: Schema.Types.ObjectId,
      ref: 'Classroom',
      default: null,
      index: true,
    },
    classSectionId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassSection',
      default: null,
      index: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
      index: true,
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'Session',
      default: null,
    },
    periodNo: {
      type: Number,
      default: 0,
      min: 0,
      max: 12,
      index: true,
    },
    date: {
      type: Date,
      required: [true, 'Attendance date is required'],
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(ATTENDANCE_STATUS),
      required: [true, 'Attendance status is required'],
      default: ATTENDANCE_STATUS.PRESENT,
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: [250, 'Remarks cannot exceed 250 characters'],
    },
    markedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

attendanceSchema.index(
  { schoolId: 1, studentId: 1, date: 1, classSectionId: 1, periodNo: 1, subjectId: 1 },
  { unique: true }
);
attendanceSchema.index({ schoolId: 1, date: 1, status: 1 });

export const Attendance = model<IAttendance>('Attendance', attendanceSchema);
export const AttendanceRecord = Attendance;
export type IAttendanceRecord = IAttendance;

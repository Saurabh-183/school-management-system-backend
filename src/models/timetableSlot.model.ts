import { Schema, model, Document, Types } from 'mongoose';

export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT';
export const DAYS_OF_WEEK: readonly DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export interface ITimetableSlot extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId: Types.ObjectId;
  substituteTeacherId?: Types.ObjectId | null;
  dayOfWeek: DayOfWeek;
  periodNo: number;
  startTime: string;
  endTime: string;
  room: string;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const timetableSlotSchema = new Schema<ITimetableSlot>(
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
    substituteTeacherId: {
      type: Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
      index: true,
    },
    dayOfWeek: {
      type: String,
      enum: DAYS_OF_WEEK,
      required: [true, 'dayOfWeek is required'],
      index: true,
    },
    periodNo: {
      type: Number,
      required: [true, 'periodNo is required'],
      min: [1, 'periodNo must be at least 1'],
      max: [12, 'periodNo cannot exceed 12'],
    },
    startTime: {
      type: String,
      required: [true, 'startTime is required (HH:mm)'],
      trim: true,
    },
    endTime: {
      type: String,
      required: [true, 'endTime is required (HH:mm)'],
      trim: true,
    },
    room: {
      type: String,
      default: '',
      trim: true,
      maxlength: [40, 'Room cannot exceed 40 characters'],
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

// Prevent double-booking a class section, teacher, or room in the same period
timetableSlotSchema.index(
  { schoolId: 1, academicYearId: 1, classSectionId: 1, dayOfWeek: 1, periodNo: 1 },
  { unique: true }
);
timetableSlotSchema.index(
  { schoolId: 1, academicYearId: 1, teacherId: 1, dayOfWeek: 1, periodNo: 1 },
  { unique: true }
);
timetableSlotSchema.index(
  { schoolId: 1, academicYearId: 1, room: 1, dayOfWeek: 1, periodNo: 1 },
  { unique: true, partialFilterExpression: { room: { $gt: '' } } }
);

export const TimetableSlot = model<ITimetableSlot>('TimetableSlot', timetableSlotSchema);

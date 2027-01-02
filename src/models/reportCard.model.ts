import { Schema, model, Document, Types } from 'mongoose';

export interface IReportCardSubjectEntry {
  subjectId: Types.ObjectId;
  subjectName: string;
  subjectCode: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  letterGrade: string;
  remarks: string;
}

export interface IReportCard extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  classSectionId: Types.ObjectId;
  studentId: Types.ObjectId;
  subjects: IReportCardSubjectEntry[];
  totalMarksObtained: number;
  totalMaxMarks: number;
  overallPercentage: number;
  overallGrade: string;
  classRank: number;
  attendanceSummary: {
    totalRecords: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    attendanceRate: number;
  };
  workflowStatus: 'APPROVED' | 'PUBLISHED';
  principalRemarks: string;
  generatedBy: Types.ObjectId;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const reportCardSchema = new Schema<IReportCard>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    classSectionId: { type: Schema.Types.ObjectId, ref: 'ClassSection', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjects: [
      {
        subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
        subjectName: { type: String, required: true },
        subjectCode: { type: String, required: true },
        marksObtained: { type: Number, required: true },
        maxMarks: { type: Number, required: true },
        percentage: { type: Number, required: true },
        letterGrade: { type: String, required: true },
        remarks: { type: String, default: '' },
      },
    ],
    totalMarksObtained: { type: Number, required: true },
    totalMaxMarks: { type: Number, required: true },
    overallPercentage: { type: Number, required: true },
    overallGrade: { type: String, required: true },
    classRank: { type: Number, required: true, min: 1 },
    attendanceSummary: {
      totalRecords: { type: Number, default: 0 },
      present: { type: Number, default: 0 },
      absent: { type: Number, default: 0 },
      late: { type: Number, default: 0 },
      excused: { type: Number, default: 0 },
      attendanceRate: { type: Number, default: 0 },
    },
    workflowStatus: { type: String, enum: ['APPROVED', 'PUBLISHED'], default: 'APPROVED', index: true },
    principalRemarks: { type: String, default: '' },
    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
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

reportCardSchema.index({ schoolId: 1, examId: 1, studentId: 1 }, { unique: true });

export const ReportCard = model<IReportCard>('ReportCard', reportCardSchema);

import { Schema, model, Document, Types } from 'mongoose';
import { FEE_STATUS, FeeStatus } from '../constants/index.js';

export interface IFeeInvoice extends Document {
  schoolId: Types.ObjectId;
  studentId: Types.ObjectId;
  feeStructureId?: Types.ObjectId | null;
  academicYearId?: Types.ObjectId | null;
  title: string;
  category: 'TUITION' | 'EXAM' | 'LAB' | 'TRANSPORT' | 'OTHER';
  amount: number;
  dueDate: Date;
  status: FeeStatus;
  paidAt?: Date | null;
  paymentReference?: string | null;
  receiptNumber?: string | null;
  razorpayOrderId?: string | null;
  issuedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const feeInvoiceSchema = new Schema<IFeeInvoice>(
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
    feeStructureId: {
      type: Schema.Types.ObjectId,
      ref: 'FeeStructure',
      default: null,
      index: true,
    },
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicYear',
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Invoice title is required'],
      trim: true,
      maxlength: [140, 'Title cannot exceed 140 characters'],
    },
    category: {
      type: String,
      enum: ['TUITION', 'EXAM', 'LAB', 'TRANSPORT', 'OTHER'],
      default: 'TUITION',
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [1, 'Amount must be greater than 0'],
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(FEE_STATUS),
      default: FEE_STATUS.PENDING,
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    paymentReference: {
      type: String,
      default: null,
      trim: true,
    },
    receiptNumber: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    razorpayOrderId: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    issuedBy: {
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

feeInvoiceSchema.index({ schoolId: 1, studentId: 1, status: 1, dueDate: 1 });

export const FeeInvoice = model<IFeeInvoice>('FeeInvoice', feeInvoiceSchema);

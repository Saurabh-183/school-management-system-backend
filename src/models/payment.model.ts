import { Schema, model, Document, Types } from 'mongoose';

export type PaymentStatus = 'CREATED' | 'PAID' | 'FAILED';

export interface IPayment extends Document {
  schoolId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  studentId: Types.ObjectId;
  amount: number;
  currency: string;
  provider: 'RAZORPAY' | 'MANUAL';
  razorpayOrderId: string;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  webhookEventId?: string | null;
  status: PaymentStatus;
  receiptNumber?: string | null;
  paidAt?: Date | null;
  rawPayload?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'FeeInvoice', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR', uppercase: true },
    provider: { type: String, enum: ['RAZORPAY', 'MANUAL'], default: 'RAZORPAY' },
    razorpayOrderId: { type: String, required: true, index: true },
    razorpayPaymentId: { type: String, default: null },
    razorpaySignature: { type: String, default: null },
    webhookEventId: { type: String, default: null },
    status: { type: String, enum: ['CREATED', 'PAID', 'FAILED'], default: 'CREATED', index: true },
    receiptNumber: { type: String, default: null },
    paidAt: { type: Date, default: null },
    rawPayload: { type: Schema.Types.Mixed, default: {} },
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

paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);
paymentSchema.index(
  { webhookEventId: 1 },
  { unique: true, partialFilterExpression: { webhookEventId: { $type: 'string' } } }
);

export const Payment = model<IPayment>('Payment', paymentSchema);

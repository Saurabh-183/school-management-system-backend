import { Schema, model, Document, Types } from 'mongoose';

export type FeeFrequency = 'ONE_TIME' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export interface IFeeStructure extends Document {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classSectionId?: Types.ObjectId | null;
  name: string;
  category: 'TUITION' | 'EXAM' | 'LAB' | 'TRANSPORT' | 'OTHER';
  amount: number;
  frequency: FeeFrequency;
  dueDay: number;
  isActive: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const feeStructureSchema = new Schema<IFeeStructure>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true, index: true },
    classSectionId: { type: Schema.Types.ObjectId, ref: 'ClassSection', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, enum: ['TUITION', 'EXAM', 'LAB', 'TRANSPORT', 'OTHER'], default: 'TUITION' },
    amount: { type: Number, required: true, min: 1 },
    frequency: { type: String, enum: ['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'ANNUAL'], default: 'QUARTERLY' },
    dueDay: { type: Number, default: 10, min: 1, max: 28 },
    isActive: { type: Boolean, default: true, index: true },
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

feeStructureSchema.index({ schoolId: 1, academicYearId: 1, name: 1 }, { unique: true });

export const FeeStructure = model<IFeeStructure>('FeeStructure', feeStructureSchema);

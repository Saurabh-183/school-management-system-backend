import { Schema, model, Document, Types } from 'mongoose';

export type ResourceKind = 'NOTE' | 'VIDEO' | 'DOCUMENT';

export interface IResource extends Document {
  schoolId: Types.ObjectId;
  classSectionId?: Types.ObjectId | null;
  subjectId?: Types.ObjectId | null;
  sessionId?: Types.ObjectId | null;
  resourceType: ResourceKind;
  title: string;
  description: string;
  content: string;
  objectKey?: string | null;
  externalUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  duration: string;
  uploadedBy: Types.ObjectId;
  authorName: string;
  createdAt: Date;
  updatedAt: Date;
}

const resourceSchema = new Schema<IResource>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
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
      index: true,
    },
    resourceType: {
      type: String,
      enum: ['NOTE', 'VIDEO', 'DOCUMENT'],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Resource title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    content: {
      type: String,
      default: '',
    },
    objectKey: {
      type: String,
      default: null,
      trim: true,
    },
    externalUrl: {
      type: String,
      default: '',
      trim: true,
    },
    mimeType: {
      type: String,
      default: '',
      trim: true,
    },
    fileSizeBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    duration: {
      type: String,
      default: '',
      trim: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    authorName: {
      type: String,
      default: 'Assigned Mentor',
      trim: true,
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

resourceSchema.index({ schoolId: 1, sessionId: 1, createdAt: -1 });
resourceSchema.index({ schoolId: 1, classSectionId: 1, subjectId: 1, createdAt: -1 });

export const Resource = model<IResource>('Resource', resourceSchema);

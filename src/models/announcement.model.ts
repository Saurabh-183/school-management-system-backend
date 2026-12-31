import { Schema, model, Document, Types } from 'mongoose';
import { ROLES, Role } from '../constants/index.js';

export interface IAnnouncement extends Document {
  schoolId: Types.ObjectId;
  title: string;
  content: string;
  priority: 'NORMAL' | 'IMPORTANT' | 'URGENT';
  targetRoles: Role[];
  classroomId?: Types.ObjectId | null;
  authorId: Types.ObjectId;
  authorName: string;
  authorRole: Role;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      required: [true, 'schoolId is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Announcement title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    content: {
      type: String,
      required: [true, 'Announcement content is required'],
      trim: true,
      maxlength: [2000, 'Content cannot exceed 2000 characters'],
    },
    priority: {
      type: String,
      enum: ['NORMAL', 'IMPORTANT', 'URGENT'],
      default: 'NORMAL',
    },
    targetRoles: {
      type: [{ type: String, enum: Object.values(ROLES) }],
      default: [ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT],
    },
    classroomId: {
      type: Schema.Types.ObjectId,
      ref: 'Classroom',
      default: null,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorName: {
      type: String,
      required: true,
      trim: true,
    },
    authorRole: {
      type: String,
      enum: Object.values(ROLES),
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

announcementSchema.index({ schoolId: 1, createdAt: -1 });

export const Announcement = model<IAnnouncement>('Announcement', announcementSchema);

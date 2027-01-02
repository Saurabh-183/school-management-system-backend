import { Schema, model, Document, Types } from 'mongoose';

export interface IConversation extends Document {
  schoolId: Types.ObjectId;
  teacherUserId: Types.ObjectId;
  teacherId: Types.ObjectId;
  studentId: Types.ObjectId;
  participantIds: Types.ObjectId[];
  subjectLabel: string;
  lastMessageAt: Date;
  lastMessagePreview: string;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    teacherUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    participantIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [], index: true },
    subjectLabel: { type: String, default: 'Academic Mentorship', trim: true, maxlength: 120 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastMessagePreview: { type: String, default: '', trim: true, maxlength: 200 },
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

conversationSchema.index({ schoolId: 1, teacherUserId: 1, studentId: 1 }, { unique: true });

export const Conversation = model<IConversation>('Conversation', conversationSchema);

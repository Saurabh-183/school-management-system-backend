import { Schema, model, Document, Types } from 'mongoose';
import { Role, ROLES } from '../constants/index.js';

export interface IMessage extends Document {
  schoolId: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderName: string;
  senderRole: Role;
  body: string;
  moderationFlag: boolean;
  moderationNote: string;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    senderName: { type: String, required: true, trim: true },
    senderRole: { type: String, enum: Object.values(ROLES), required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    moderationFlag: { type: Boolean, default: false, index: true },
    moderationNote: { type: String, default: '', trim: true },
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

messageSchema.index({ schoolId: 1, conversationId: 1, createdAt: 1 });

export const Message = model<IMessage>('Message', messageSchema);

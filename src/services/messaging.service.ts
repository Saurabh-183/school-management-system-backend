import { Types } from 'mongoose';
import { Conversation, IConversation } from '../models/conversation.model.js';
import { Message, IMessage } from '../models/message.model.js';
import { User } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { SubjectAllocation } from '../models/subjectAllocation.model.js';
import { TimetableSlot } from '../models/timetableSlot.model.js';
import { Session } from '../models/session.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import { NotificationService } from './notification.service.js';
import { RealtimeService } from './realtime.service.js';
import { StartConversationInput } from '../schemas/phase34.schema.js';

const BLOCKED_TERMS = ['abuse_placeholder', 'spam_scam_link'];

function evaluateModeration(body: string): { flagged: boolean; note: string } {
  const lower = body.toLowerCase();
  const hit = BLOCKED_TERMS.find((w) => lower.includes(w));
  if (hit) {
    return { flagged: true, note: `Flagged by automated school moderation filter` };
  }
  return { flagged: false, note: '' };
}

async function isTeacherAssignedToStudent(
  schoolId: Types.ObjectId,
  teacherId: Types.ObjectId,
  studentId: Types.ObjectId
): Promise<boolean> {
  const [enrollments, directSession] = await Promise.all([
    Enrollment.find({ schoolId, studentId, status: 'ACTIVE' }).select('classSectionId'),
    Session.exists({ schoolId, teacherId, userId: studentId }),
  ]);

  if (directSession) return true;
  const sectionIds = enrollments.map((e) => e.classSectionId);
  if (sectionIds.length === 0) return false;

  const [classTeacherMatch, allocMatch, slotMatch] = await Promise.all([
    ClassSection.exists({ _id: { $in: sectionIds }, schoolId, classTeacherId: teacherId }),
    SubjectAllocation.exists({ classSectionId: { $in: sectionIds }, schoolId, teacherId }),
    TimetableSlot.exists({
      classSectionId: { $in: sectionIds },
      schoolId,
      $or: [{ teacherId }, { substituteTeacherId: teacherId }],
    }),
  ]);

  return Boolean(classTeacherMatch || allocMatch || slotMatch);
}

export class MessagingService {
  static async startOrGetConversation(
    input: StartConversationInput,
    actor: TokenPayload
  ): Promise<IConversation> {
    const schoolId = requireTenantSchoolId(actor);
    const studentObjId = new Types.ObjectId(input.studentId);

    const student = await User.findOne({ _id: studentObjId, schoolId, role: ROLES.STUDENT }).select(
      '_id fullName'
    );
    if (!student) {
      throw AppError.notFound('Enrolled student not found in your school');
    }

    if (actor.role === ROLES.STUDENT && actor.userId !== input.studentId) {
      throw AppError.forbidden('Students can only open conversations for their own profile');
    }

    if (actor.role === ROLES.PARENT) {
      const parentDoc = await User.findOne({ _id: new Types.ObjectId(actor.userId), schoolId }).select('studentIds');
      const isLinked = Boolean(parentDoc?.studentIds?.some((id) => id.toString() === input.studentId));
      if (!isLinked) {
        throw AppError.forbidden('Parent is not linked to this student');
      }
    }

    let teacherDoc = null;
    let teacherUserDoc = null;

    if (input.teacherId) {
      teacherDoc = await Teacher.findOne({ _id: new Types.ObjectId(input.teacherId), schoolId });
      if (teacherDoc) {
        teacherUserDoc = await User.findOne({
          schoolId,
          teacherId: teacherDoc._id,
          role: ROLES.TEACHER,
        });
      }
    } else if (input.teacherUserId) {
      teacherUserDoc = await User.findOne({
        _id: new Types.ObjectId(input.teacherUserId),
        schoolId,
        role: ROLES.TEACHER,
      });
      if (teacherUserDoc?.teacherId) {
        teacherDoc = await Teacher.findOne({ _id: teacherUserDoc.teacherId, schoolId });
      }
    } else if (actor.role === ROLES.TEACHER) {
      teacherUserDoc = await User.findOne({ _id: new Types.ObjectId(actor.userId), schoolId });
      if (teacherUserDoc?.teacherId) {
        teacherDoc = await Teacher.findOne({ _id: teacherUserDoc.teacherId, schoolId });
      }
    }

    if (!teacherDoc || !teacherUserDoc) {
      throw AppError.notFound('Assigned teacher account not found in your school');
    }

    if (actor.role === ROLES.TEACHER && teacherUserDoc._id.toString() !== actor.userId) {
      throw AppError.forbidden('Teachers can only start conversations for their own teaching assignments');
    }

    const assigned = await isTeacherAssignedToStudent(schoolId, teacherDoc._id, studentObjId);
    if (!assigned && actor.role !== ROLES.PRINCIPAL && actor.role !== ROLES.ADMIN && actor.role !== ROLES.SUPER_ADMIN) {
      throw AppError.forbidden(
        'Messaging restricted: Conversations are only allowed between assigned teachers and their enrolled students/parents'
      );
    }

    const linkedParents = await User.find({
      schoolId,
      role: ROLES.PARENT,
      studentIds: studentObjId,
    }).select('_id');

    const participantIds = [
      teacherUserDoc._id,
      studentObjId,
      ...linkedParents.map((p) => p._id),
    ];

    let conversation = await Conversation.findOne({
      schoolId,
      teacherUserId: teacherUserDoc._id,
      studentId: studentObjId,
    });

    if (!conversation) {
      conversation = await Conversation.create({
        schoolId,
        teacherUserId: teacherUserDoc._id,
        teacherId: teacherDoc._id,
        studentId: studentObjId,
        participantIds,
        subjectLabel: input.subjectLabel || 'Academic Mentorship',
        lastMessageAt: new Date(),
        lastMessagePreview: input.initialMessage ? input.initialMessage.slice(0, 120) : '',
      });
    }

    if (input.initialMessage) {
      await MessagingService.sendMessage(conversation._id.toString(), input.initialMessage, actor);
    }

    return Conversation.findById(conversation._id)
      .populate('teacherUserId', 'fullName email role')
      .populate('studentId', 'fullName email classGrade')
      .populate('participantIds', 'fullName email role') as Promise<IConversation>;
  }

  static async listConversations(actor: TokenPayload): Promise<IConversation[]> {
    const schoolId = requireTenantSchoolId(actor);
    const query =
      actor.role === ROLES.PRINCIPAL || actor.role === ROLES.ADMIN || actor.role === ROLES.SUPER_ADMIN
        ? { schoolId }
        : { schoolId, participantIds: new Types.ObjectId(actor.userId) };

    return Conversation.find(query)
      .populate('teacherUserId', 'fullName email role')
      .populate('studentId', 'fullName email classGrade')
      .populate('participantIds', 'fullName email role')
      .sort({ lastMessageAt: -1 });
  }

  static async listMessages(conversationId: string, actor: TokenPayload): Promise<IMessage[]> {
    const schoolId = requireTenantSchoolId(actor);
    const conv = await Conversation.findOne({
      _id: new Types.ObjectId(conversationId),
      schoolId,
    });
    if (!conv) throw AppError.notFound('Conversation not found in your school');

    const isModerator =
      actor.role === ROLES.PRINCIPAL || actor.role === ROLES.ADMIN || actor.role === ROLES.SUPER_ADMIN;
    const isParticipant = conv.participantIds.some((id) => id.toString() === actor.userId);
    if (!isModerator && !isParticipant) {
      throw AppError.forbidden('Access denied: You are not a participant in this conversation');
    }

    return Message.find({ schoolId, conversationId: conv._id }).sort({ createdAt: 1 }).limit(200);
  }

  static async sendMessage(conversationId: string, body: string, actor: TokenPayload): Promise<IMessage> {
    const schoolId = requireTenantSchoolId(actor);
    const conv = await Conversation.findOne({
      _id: new Types.ObjectId(conversationId),
      schoolId,
    });
    if (!conv) throw AppError.notFound('Conversation not found in your school');

    const isModerator =
      actor.role === ROLES.PRINCIPAL || actor.role === ROLES.ADMIN || actor.role === ROLES.SUPER_ADMIN;
    const isParticipant = conv.participantIds.some((id) => id.toString() === actor.userId);
    if (!isModerator && !isParticipant) {
      throw AppError.forbidden('Access denied: You cannot post in this conversation');
    }

    const moderation = evaluateModeration(body);
    const msg = await Message.create({
      schoolId,
      conversationId: conv._id,
      senderId: new Types.ObjectId(actor.userId),
      senderName: actor.fullName,
      senderRole: actor.role,
      body: body.trim(),
      moderationFlag: moderation.flagged,
      moderationNote: moderation.note,
    });

    conv.lastMessageAt = msg.createdAt;
    conv.lastMessagePreview = body.trim().slice(0, 120);
    await conv.save();

    for (const pid of conv.participantIds) {
      const pidStr = pid.toString();
      if (pidStr !== actor.userId) {
        RealtimeService.emitToUser(pidStr, 'message:new', msg.toJSON());
        void NotificationService.createNotification({
          schoolId,
          recipientId: pidStr,
          senderId: actor.userId,
          senderName: `${actor.fullName} (${actor.role})`,
          senderRole: actor.role,
          title: `New Message from ${actor.fullName}`,
          message: body.trim().slice(0, 140),
          type: 'ADMIN_UPDATE',
          targetTab: 'messages',
          metadata: { conversationId: conv._id.toString() },
        });
      }
    }

    return msg;
  }
}

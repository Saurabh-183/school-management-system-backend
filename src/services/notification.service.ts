import { FilterQuery, Types } from 'mongoose';
import { Notification, NotificationType } from '../models/notification.model.js';
import { User, IUser } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { ROLES } from '../constants/index.js';
import { RealtimeService } from './realtime.service.js';

interface PopulatedTeacherRef {
  _id: Types.ObjectId;
  fullName?: string;
  email?: string;
  specialization?: string;
  organization?: string;
  schoolId?: Types.ObjectId | null;
}

export class NotificationService {
  static async getUserNotifications(userId: string, limit = 30) {
    if (!Types.ObjectId.isValid(userId)) {
      return { notifications: [], unreadCount: 0 };
    }

    const userObjectId = new Types.ObjectId(userId);

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientId: userObjectId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Notification.countDocuments({ recipientId: userObjectId, isRead: false }),
    ]);

    return {
      notifications,
      unreadCount,
    };
  }

  static async markAsRead(notificationId: string, userId: string) {
    if (!Types.ObjectId.isValid(notificationId)) {
      return null;
    }

    return Notification.findOneAndUpdate(
      {
        _id: new Types.ObjectId(notificationId),
        recipientId: new Types.ObjectId(userId),
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      },
      { new: true }
    );
  }

  static async markAllAsRead(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      return { modifiedCount: 0 };
    }

    const result = await Notification.updateMany(
      {
        recipientId: new Types.ObjectId(userId),
        isRead: false,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      }
    );

    return { modifiedCount: result.modifiedCount };
  }

  static async createNotification(data: {
    schoolId?: Types.ObjectId | string | null;
    recipientId: Types.ObjectId | string;
    senderId?: Types.ObjectId | string | null;
    senderName?: string;
    senderRole?: string;
    title: string;
    message: string;
    type?: NotificationType;
    relatedSessionId?: Types.ObjectId | string | null;
    relatedResourceType?: 'notes' | 'video' | 'document' | 'session' | 'teacher' | null;
    targetTab?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    try {
      const created = await Notification.create({
        schoolId: data.schoolId ? new Types.ObjectId(data.schoolId) : null,
        recipientId: new Types.ObjectId(data.recipientId),
        senderId: data.senderId ? new Types.ObjectId(data.senderId) : null,
        senderName: data.senderName || 'System Notification',
        senderRole: data.senderRole || 'SYSTEM',
        title: data.title,
        message: data.message,
        type: data.type || 'SYSTEM',
        relatedSessionId: data.relatedSessionId ? new Types.ObjectId(data.relatedSessionId) : null,
        relatedResourceType: data.relatedResourceType || null,
        targetTab: data.targetTab || null,
        metadata: data.metadata || {},
        isRead: false,
      });

      RealtimeService.emitToUser(data.recipientId.toString(), 'notification:new', created.toJSON());
      return created;
    } catch (err: unknown) {
      console.error('[NotificationService Error] Failed to create notification:', err);
      return null;
    }
  }

  static async notifyStudentsForTeacherUpload(params: {
    sessionId: string;
    resourceType: 'notes' | 'video' | 'document';
    resourceTitle: string;
    authorName?: string;
    authorUserId?: string;
  }) {
    try {
      const session = await Session.findById(params.sessionId).populate('teacherId');
      if (!session) return;

      const teacherObj = session.teacherId as unknown as PopulatedTeacherRef | null;
      const teacherName = params.authorName || teacherObj?.fullName || 'Assigned Mentor';
      const specialization = teacherObj?.specialization || 'Course';
      const schoolId = session.schoolId || teacherObj?.schoolId || null;

      let icon = '📝';
      let typeLabel = 'Lecture Notes';
      let tabKey = 'notes';

      if (params.resourceType === 'video') {
        icon = '📹';
        typeLabel = 'Video Lecture';
        tabKey = 'videos';
      } else if (params.resourceType === 'document') {
        icon = '📑';
        typeLabel = 'Subject Document';
        tabKey = 'documents';
      }

      const notifTitle = `${icon} New ${typeLabel}: ${params.resourceTitle}`;
      const notifMessage = `Mentor ${teacherName} uploaded new ${typeLabel.toLowerCase()} for "${specialization}". Click to access in-app study materials.`;

      const studentQuery: FilterQuery<IUser> = { role: ROLES.STUDENT, accountStatus: 'ACTIVE' };
      if (schoolId) {
        studentQuery.schoolId = schoolId;
      }

      const targetStudents = await User.find(studentQuery).limit(50).select('_id fullName email');

      const notificationsToInsert = targetStudents.map((st) => ({
        schoolId,
        recipientId: st._id,
        senderId: params.authorUserId ? new Types.ObjectId(params.authorUserId) : null,
        senderName: `${teacherName} (Teacher)`,
        senderRole: 'TEACHER',
        title: notifTitle,
        message: notifMessage,
        type: 'ACADEMIC_RESOURCE' as NotificationType,
        relatedSessionId: session._id,
        relatedResourceType: params.resourceType,
        targetTab: tabKey,
        metadata: {
          sessionId: session._id.toString(),
          specialization,
          resourceTitle: params.resourceTitle,
        },
        isRead: false,
      }));

      if (notificationsToInsert.length > 0) {
        await Notification.insertMany(notificationsToInsert);
      }
    } catch (err: unknown) {
      console.error('[NotificationService Error] notifyStudentsForTeacherUpload failed:', err);
    }
  }

  static async notifyTeacherForAdminUpdate(params: {
    schoolId?: Types.ObjectId | string | null;
    teacherUserId: string;
    adminName: string;
    adminUserId?: string;
    adminRole?: string;
    title: string;
    message: string;
    targetTab?: string;
    metadata?: Record<string, unknown>;
  }) {
    try {
      return await this.createNotification({
        schoolId: params.schoolId,
        recipientId: params.teacherUserId,
        senderId: params.adminUserId,
        senderName: `${params.adminName} (Administration)`,
        senderRole: params.adminRole || 'ADMIN',
        title: `🏛️ ${params.title}`,
        message: params.message,
        type: 'ADMIN_UPDATE',
        targetTab: params.targetTab || 'schedule',
        metadata: params.metadata || {},
      });
    } catch (err: unknown) {
      console.error('[NotificationService Error] notifyTeacherForAdminUpdate failed:', err);
      return null;
    }
  }

  static async notifyForSessionBooking(sessionId: string, studentUserId: string) {
    try {
      const session = await Session.findById(sessionId).populate('teacherId');
      const student = await User.findById(studentUserId);
      if (!session || !student) return;

      const teacherObj = session.teacherId as unknown as PopulatedTeacherRef | null;
      const teacherName = teacherObj?.fullName || 'Assigned Mentor';
      const schoolId = session.schoolId || student.schoolId || null;

      const teacherUser = await User.findOne({
        $or: [
          ...(teacherObj?._id ? [{ teacherId: teacherObj._id }] : []),
          ...(teacherObj?.email ? [{ email: teacherObj.email }] : []),
        ],
      });

      if (teacherUser) {
        await this.createNotification({
          schoolId,
          recipientId: teacherUser._id,
          senderId: student._id,
          senderName: `${student.fullName} (Student)`,
          senderRole: 'STUDENT',
          title: `📅 New Booking Confirmed: ${student.fullName}`,
          message: `${student.fullName} booked your upcoming session scheduled for ${new Date(session.startTime).toUTCString()}.`,
          type: 'SESSION_BOOKED',
          relatedSessionId: session._id,
          targetTab: 'schedule',
        });
      }

      await this.createNotification({
        schoolId,
        recipientId: student._id,
        senderId: teacherUser?._id || null,
        senderName: `${teacherName} (Teacher)`,
        senderRole: 'TEACHER',
        title: `✅ Session Reservation Confirmed: ${teacherObj?.specialization || 'Mentorship'}`,
        message: `Your booking with ${teacherName} is confirmed for ${new Date(session.startTime).toUTCString()}.`,
        type: 'SESSION_BOOKED',
        relatedSessionId: session._id,
        targetTab: 'available',
      });
    } catch (err: unknown) {
      console.error('[NotificationService Error] notifyForSessionBooking failed:', err);
    }
  }

  static async notifyStudentForSessionCompletion(sessionId: string) {
    try {
      const session = await Session.findById(sessionId).populate('teacherId');
      if (!session || !session.userId) return;

      const teacherObj = session.teacherId as unknown as PopulatedTeacherRef | null;
      const teacherName = teacherObj?.fullName || 'Mentor';

      await this.createNotification({
        schoolId: session.schoolId || null,
        recipientId: session.userId,
        senderName: `${teacherName} (Teacher)`,
        senderRole: 'TEACHER',
        title: `🎓 Session Completed: ${teacherObj?.specialization || 'Class'}`,
        message: `Your mentorship session with ${teacherName} has concluded. Review lecture notes and materials in your learning schedule.`,
        type: 'SESSION_COMPLETED',
        relatedSessionId: session._id,
        targetTab: 'schedule',
      });
    } catch (err: unknown) {
      console.error('[NotificationService Error] notifyStudentForSessionCompletion failed:', err);
    }
  }
}

import { PipelineStage, Types } from 'mongoose';
import { Session, ISession } from '../models/session.model.js';
import { Teacher } from '../models/teacher.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES, SESSION_STATUS } from '../constants/index.js';
import { CreateSessionInput } from '../schemas/session.schema.js';
import { NotificationService } from './notification.service.js';
import { TokenPayload } from '../utils/token.js';

export class SessionService {
  /**
   * API 2 - Create Session
   * Create a new session for a teacher. Default status should be AVAILABLE.
   * Validate teacher exists and endTime is greater than startTime.
   */
  static async createSession(data: CreateSessionInput, actor?: TokenPayload): Promise<ISession> {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);

    if (end.getTime() <= start.getTime()) {
      throw AppError.badRequest('endTime must be greater than startTime');
    }

    const teacher = await Teacher.findById(data.teacherId);
    if (!teacher) {
      throw AppError.notFound(`Teacher not found with ID: ${data.teacherId}`);
    }

    if (actor && actor.role !== ROLES.SUPER_ADMIN) {
      if (!actor.schoolId) {
        throw AppError.forbidden('Tenant isolation error: Account is not assigned to a school');
      }
      if (teacher.schoolId && teacher.schoolId.toString() !== actor.schoolId) {
        throw AppError.forbidden('Cannot schedule a session for a teacher in another school');
      }
    }

    const overlappingSession = await Session.findOne({
      teacherId: new Types.ObjectId(data.teacherId),
      $or: [
        { startTime: { $lt: end }, endTime: { $gt: start } },
      ],
    });

    if (overlappingSession) {
      throw AppError.conflict(
        `Teacher already has an overlapping session scheduled between ${start.toISOString()} and ${end.toISOString()}`
      );
    }

    const resolvedSchoolId =
      teacher.schoolId ||
      (actor?.schoolId && Types.ObjectId.isValid(actor.schoolId) ? new Types.ObjectId(actor.schoolId) : null);

    const session = await Session.create({
      schoolId: resolvedSchoolId,
      teacherId: new Types.ObjectId(data.teacherId),
      startTime: start,
      endTime: end,
      status: SESSION_STATUS.AVAILABLE,
      userId: null,
      completedAt: null,
    });

    return session;
  }

  /**
   * API 3 - Available Sessions for Booking
   * Implemented using MongoDB Aggregation Pipeline.
   */
  static async getAvailableSessions(
    dateTimestamp: string,
    options?: { page?: number; limit?: number; search?: string; schoolId?: string | null }
  ) {
    let parsedDate: Date;
    if (/^\d+$/.test(dateTimestamp)) {
      const num = Number(dateTimestamp);
      parsedDate = new Date(num > 1e11 ? num : num * 1000);
    } else {
      parsedDate = new Date(dateTimestamp);
    }

    if (isNaN(parsedDate.getTime())) {
      throw AppError.badRequest('Invalid date timestamp provided');
    }

    const startOfDayUTC = new Date(Date.UTC(
      parsedDate.getUTCFullYear(),
      parsedDate.getUTCMonth(),
      parsedDate.getUTCDate(),
      0, 0, 0, 0
    ));
    const endOfDayUTC = new Date(Date.UTC(
      parsedDate.getUTCFullYear(),
      parsedDate.getUTCMonth(),
      parsedDate.getUTCDate(),
      23, 59, 59, 999
    ));

    const page = options?.page ? Math.max(1, Number(options.page)) : 1;
    const limit = options?.limit ? Math.max(1, Number(options.limit)) : 10;
    const skip = (page - 1) * limit;
    const search = options?.search?.trim();

    const initialMatch: Record<string, unknown> = {
      status: SESSION_STATUS.AVAILABLE,
      startTime: {
        $gte: startOfDayUTC,
        $lte: endOfDayUTC,
      },
    };
    if (options?.schoolId && Types.ObjectId.isValid(options.schoolId)) {
      initialMatch.schoolId = new Types.ObjectId(options.schoolId);
    }

    const pipeline: PipelineStage[] = [
      {
        $match: initialMatch,
      },
      // Stage 2: Join teacher details
      {
        $lookup: {
          from: 'teachers',
          localField: 'teacherId',
          foreignField: '_id',
          as: 'teacher',
        },
      },
      // Stage 3: Unwind teacher object
      {
        $unwind: {
          path: '$teacher',
          preserveNullAndEmptyArrays: false,
        },
      },
    ];

    // Stage 4 (Optional): Debounced search on teacher name or specialization
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      pipeline.push({
        $match: {
          $or: [
            { 'teacher.fullName': searchRegex },
            { 'teacher.specialization': searchRegex },
            { 'teacher.email': searchRegex },
          ],
        },
      });
    }

    // Stage 5: Project clean format
    pipeline.push({
      $project: {
        _id: 1,
        startTime: 1,
        endTime: 1,
        status: 1,
        createdAt: 1,
        updatedAt: 1,
        teacher: {
          _id: '$teacher._id',
          fullName: '$teacher.fullName',
          email: '$teacher.email',
          specialization: '$teacher.specialization',
          experience: '$teacher.experience',
        },
      },
    });

    // Stage 6: Facet for server-side pagination & metadata
    pipeline.push({
      $facet: {
        metadata: [{ $count: 'total' }],
        sessions: [
          { $sort: { startTime: 1 } },
          { $skip: skip },
          { $limit: limit },
        ],
      },
    });

    const [result] = await Session.aggregate(pipeline);
    const total = result?.metadata[0]?.total || 0;
    const sessions = result?.sessions || [];
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      date: startOfDayUTC.toISOString().split('T')[0],
      totalAvailable: total,
      pagination: {
        total,
        page,
        limit,
        totalPages,
      },
      sessions,
    };
  }

  /**
   * API 4 - Book Session
   * Rules:
   * - User must exist.
   * - Session must exist.
   * - Only AVAILABLE sessions can be booked.
   * - A booked session cannot be booked again.
   * - Update session status to BOOKED and associate it with the user.
   */
  static async bookSession(sessionId: string, userId: string) {
    // Rule 1: User must exist
    const user = await User.findById(userId);
    if (!user) {
      throw AppError.notFound(`User not found with ID: ${userId}`);
    }

    // Rule 2: Session must exist
    const existingSession = await Session.findById(sessionId);
    if (!existingSession) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    // Rule 3 & 4: Only AVAILABLE sessions can be booked
    if (existingSession.status === SESSION_STATUS.BOOKED) {
      throw AppError.badRequest('Session is already booked and cannot be booked again');
    }
    if (existingSession.status === SESSION_STATUS.COMPLETED) {
      throw AppError.badRequest('Session has already been completed');
    }

    // Rule 5: Atomic update to prevent race conditions
    const updatedSession = await Session.findOneAndUpdate(
      { _id: new Types.ObjectId(sessionId), status: SESSION_STATUS.AVAILABLE },
      {
        $set: {
          status: SESSION_STATUS.BOOKED,
          userId: new Types.ObjectId(userId),
        },
      },
      { new: true }
    )
      .populate('teacherId', 'fullName email specialization experience')
      .populate('userId', 'fullName email phone');

    if (!updatedSession) {
      throw AppError.conflict('Session was just booked by another user. Please choose another session.');
    }

    // Trigger Notifications for both Teacher and Student
    NotificationService.notifyForSessionBooking(sessionId, userId).catch((err) =>
      console.error('[Notification Trigger Error] Failed to notify for session booking:', err)
    );

    return updatedSession;
  }

  /**
   * API 5 - Mark Session Complete
   * Rules:
   * - Session must exist.
   * - Only BOOKED sessions can be marked as completed.
   * - Update status to COMPLETED and set completedAt.
   */
  static async completeSession(sessionId: string) {
    // Rule 1: Session must exist
    const existingSession = await Session.findById(sessionId);
    if (!existingSession) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    // Rule 2: Only BOOKED sessions can be marked as completed
    if (existingSession.status === SESSION_STATUS.AVAILABLE) {
      throw AppError.badRequest('Cannot complete an AVAILABLE session. Session must be booked first.');
    }
    if (existingSession.status === SESSION_STATUS.COMPLETED) {
      throw AppError.badRequest('Session is already completed.');
    }

    // Rule 3: Update status to COMPLETED and set completedAt
    const updatedSession = await Session.findOneAndUpdate(
      { _id: new Types.ObjectId(sessionId), status: SESSION_STATUS.BOOKED },
      {
        $set: {
          status: SESSION_STATUS.COMPLETED,
          completedAt: new Date(),
        },
      },
      { new: true }
    )
      .populate('teacherId', 'fullName email specialization experience')
      .populate('userId', 'fullName email phone');

    // Trigger Completion Notification to enrolled student
    NotificationService.notifyStudentForSessionCompletion(sessionId).catch((err) =>
      console.error('[Notification Trigger Error] Failed to notify for session completion:', err)
    );

    return updatedSession;
  }

  /**
   * Add a lecture note to a session
   */
  static async addLectureNote(sessionId: string, note: { title: string; content: string; authorName?: string; authorUserId?: string }) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }
    session.notes.push({
      title: note.title,
      content: note.content,
      authorName: note.authorName || 'Assigned Mentor',
      createdAt: new Date(),
    });
    await session.save();

    // Trigger Academic Material Notification to students
    NotificationService.notifyStudentsForTeacherUpload({
      sessionId,
      resourceType: 'notes',
      resourceTitle: note.title,
      authorName: note.authorName,
      authorUserId: note.authorUserId,
    }).catch((err) => console.error('[Notification Trigger Error] Failed to notify for lecture note:', err));

    return session;
  }

  /**
   * Add a video lecture to a session
   */
  static async addVideoLecture(sessionId: string, video: { title: string; videoUrl: string; duration?: string; description?: string; authorUserId?: string }) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }
    session.videoLectures.push({
      title: video.title,
      videoUrl: video.videoUrl,
      duration: video.duration || '45 mins',
      description: video.description || '',
      uploadedAt: new Date(),
    });
    await session.save();

    // Trigger Video Lecture Notification to students
    NotificationService.notifyStudentsForTeacherUpload({
      sessionId,
      resourceType: 'video',
      resourceTitle: video.title,
      authorUserId: video.authorUserId,
    }).catch((err) => console.error('[Notification Trigger Error] Failed to notify for video lecture:', err));

    return session;
  }

  /**
   * Add a subject document to a session
   */
  static async addSubjectDocument(sessionId: string, doc: { title: string; fileUrl: string; fileType?: string; fileSize?: string; authorUserId?: string }) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }
    session.documents.push({
      title: doc.title,
      fileUrl: doc.fileUrl,
      fileType: doc.fileType || 'PDF',
      fileSize: doc.fileSize || '2.4 MB',
      uploadedAt: new Date(),
    });
    await session.save();

    // Trigger Document Notification to students
    NotificationService.notifyStudentsForTeacherUpload({
      sessionId,
      resourceType: 'document',
      resourceTitle: doc.title,
      authorUserId: doc.authorUserId,
    }).catch((err) => console.error('[Notification Trigger Error] Failed to notify for document:', err));

    return session;
  }

  /**
   * Get all learning resources for a session
   */
  static async getSessionResources(sessionId: string) {
    const session = await Session.findById(sessionId)
      .populate('teacherId', 'fullName email specialization')
      .populate('userId', 'fullName email');
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }
    return {
      sessionId: session._id,
      teacher: session.teacherId,
      user: session.userId,
      startTime: session.startTime,
      endTime: session.endTime,
      notes: session.notes || [],
      videoLectures: session.videoLectures || [],
      documents: session.documents || [],
    };
  }
}

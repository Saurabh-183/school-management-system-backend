import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import { PipelineStage, Types } from 'mongoose';
import { Session, ISession } from '../models/session.model.js';
import { Resource } from '../models/resource.model.js';
import { Teacher } from '../models/teacher.model.js';
import { User } from '../models/user.model.js';
import { School } from '../models/school.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES, SESSION_STATUS } from '../constants/index.js';
import { CreateSessionInput } from '../schemas/session.schema.js';
import { NotificationService } from './notification.service.js';
import { TokenPayload } from '../utils/token.js';

dayjs.extend(utc);
dayjs.extend(timezone);

function assertSessionTenantAccess(session: ISession, actor: TokenPayload): void {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return;
  }

  if (!actor.schoolId || !Types.ObjectId.isValid(actor.schoolId)) {
    throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school');
  }

  if (!session.schoolId || session.schoolId.toString() !== actor.schoolId) {
    throw AppError.forbidden('Tenant isolation error: Cannot access session belonging to another school');
  }
}

export class SessionService {
  /**
   * API 2 - Create Session
   * Create a new session for a teacher scoped to schoolId.
   */
  static async createSession(data: CreateSessionInput, actor: TokenPayload): Promise<ISession> {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);

    if (end.getTime() <= start.getTime()) {
      throw AppError.badRequest('endTime must be greater than startTime');
    }

    const teacher = await Teacher.findById(data.teacherId);
    if (!teacher) {
      throw AppError.notFound(`Teacher not found with ID: ${data.teacherId}`);
    }

    if (actor.role !== ROLES.SUPER_ADMIN) {
      if (!actor.schoolId) {
        throw AppError.forbidden('Tenant isolation error: Account is not assigned to a school');
      }
      if (!teacher.schoolId || teacher.schoolId.toString() !== actor.schoolId) {
        throw AppError.forbidden('Cannot schedule a session for a teacher in another school');
      }
      if (actor.role === ROLES.TEACHER && actor.teacherId && actor.teacherId !== teacher._id.toString()) {
        throw AppError.forbidden('Teachers can only schedule sessions for their own profile');
      }
    }

    const overlappingSession = await Session.findOne({
      teacherId: new Types.ObjectId(data.teacherId),
      $or: [{ startTime: { $lt: end }, endTime: { $gt: start } }],
    });

    if (overlappingSession) {
      throw AppError.conflict(
        `Teacher already has an overlapping session scheduled between ${start.toISOString()} and ${end.toISOString()}`
      );
    }

    const resolvedSchoolId =
      teacher.schoolId ||
      (actor.schoolId && Types.ObjectId.isValid(actor.schoolId) ? new Types.ObjectId(actor.schoolId) : null);

    return Session.create({
      schoolId: resolvedSchoolId,
      teacherId: new Types.ObjectId(data.teacherId),
      startTime: start,
      endTime: end,
      status: SESSION_STATUS.AVAILABLE,
      userId: null,
      completedAt: null,
    });
  }

  /**
   * API 3 - Available Sessions for Booking
   * Uses school.timezone + Day.js local day boundaries instead of hardcoded UTC midnight.
   */
  static async getAvailableSessions(
    dateTimestamp: string,
    options: {
      page?: number;
      limit?: number;
      search?: string;
      schoolId?: string | null;
      timezone?: string;
    }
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

    let effectiveTimezone = 'Asia/Kolkata';
    if (options.schoolId && Types.ObjectId.isValid(options.schoolId)) {
      const school = await School.findById(options.schoolId).select('timezone');
      if (school?.timezone) {
        effectiveTimezone = school.timezone;
      }
    }
    if (options.timezone && options.timezone.trim()) {
      effectiveTimezone = options.timezone.trim();
    }

    let localDay: dayjs.Dayjs;
    try {
      localDay = dayjs.tz(parsedDate, effectiveTimezone);
      if (!localDay.isValid()) {
        throw new Error('Invalid timezone conversion');
      }
    } catch {
      effectiveTimezone = 'Asia/Kolkata';
      localDay = dayjs.tz(parsedDate, effectiveTimezone);
    }

    const startOfDayLocal = localDay.startOf('day').toDate();
    const endOfDayLocal = localDay.endOf('day').toDate();

    const page = options.page ? Math.max(1, Number(options.page)) : 1;
    const limit = options.limit ? Math.max(1, Number(options.limit)) : 10;
    const skip = (page - 1) * limit;
    const search = options.search?.trim();

    const initialMatch: Record<string, unknown> = {
      status: SESSION_STATUS.AVAILABLE,
      startTime: {
        $gte: startOfDayLocal,
        $lte: endOfDayLocal,
      },
    };

    if (options.schoolId && Types.ObjectId.isValid(options.schoolId)) {
      initialMatch.schoolId = new Types.ObjectId(options.schoolId);
    }

    const pipeline: PipelineStage[] = [
      { $match: initialMatch },
      {
        $lookup: {
          from: 'teachers',
          localField: 'teacherId',
          foreignField: '_id',
          as: 'teacher',
        },
      },
      {
        $unwind: {
          path: '$teacher',
          preserveNullAndEmptyArrays: false,
        },
      },
    ];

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

    pipeline.push({
      $project: {
        _id: 1,
        schoolId: 1,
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

    pipeline.push({
      $facet: {
        metadata: [{ $count: 'total' }],
        sessions: [{ $sort: { startTime: 1 } }, { $skip: skip }, { $limit: limit }],
      },
    });

    const [result] = await Session.aggregate(pipeline);
    const total = result?.metadata[0]?.total || 0;
    const sessions = result?.sessions || [];
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      date: localDay.format('YYYY-MM-DD'),
      timezone: effectiveTimezone,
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
   * API 4 - Book Session (strict schoolId & ownership isolation)
   */
  static async bookSession(sessionId: string, userId: string, actor: TokenPayload) {
    if (actor.role === ROLES.STUDENT && actor.userId !== userId) {
      throw AppError.forbidden('Students can only book sessions for their own account');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw AppError.notFound(`User not found with ID: ${userId}`);
    }

    const existingSession = await Session.findById(sessionId);
    if (!existingSession) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(existingSession, actor);

    if (
      existingSession.schoolId &&
      user.schoolId &&
      existingSession.schoolId.toString() !== user.schoolId.toString()
    ) {
      throw AppError.forbidden('Tenant isolation error: Student and session belong to different schools');
    }

    if (existingSession.status === SESSION_STATUS.BOOKED) {
      throw AppError.badRequest('Session is already booked and cannot be booked again');
    }
    if (existingSession.status === SESSION_STATUS.COMPLETED) {
      throw AppError.badRequest('Session has already been completed');
    }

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

    NotificationService.notifyForSessionBooking(sessionId, userId).catch((err) =>
      console.error('[Notification Trigger Error] Failed to notify for session booking:', err)
    );

    return updatedSession;
  }

  /**
   * API 5 - Mark Session Complete (strict schoolId isolation)
   */
  static async completeSession(sessionId: string, actor: TokenPayload) {
    const existingSession = await Session.findById(sessionId);
    if (!existingSession) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(existingSession, actor);

    if (
      actor.role === ROLES.TEACHER &&
      actor.teacherId &&
      existingSession.teacherId.toString() !== actor.teacherId
    ) {
      throw AppError.forbidden('Teachers can only mark their own sessions as complete');
    }

    if (existingSession.status === SESSION_STATUS.AVAILABLE) {
      throw AppError.badRequest('Cannot complete an AVAILABLE session. Session must be booked first.');
    }
    if (existingSession.status === SESSION_STATUS.COMPLETED) {
      throw AppError.badRequest('Session is already completed.');
    }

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

    NotificationService.notifyStudentForSessionCompletion(sessionId).catch((err) =>
      console.error('[Notification Trigger Error] Failed to notify for session completion:', err)
    );

    return updatedSession;
  }

  /**
   * Add a lecture note to a session (tenant-scoped) + decoupled Resource collection
   */
  static async addLectureNote(
    sessionId: string,
    note: { title: string; content: string; authorName?: string; authorUserId?: string; classSectionId?: string; subjectId?: string },
    actor: TokenPayload
  ) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(session, actor);

    session.notes.push({
      title: note.title,
      content: note.content,
      authorName: note.authorName || 'Assigned Mentor',
      createdAt: new Date(),
    });
    await session.save();

    if (session.schoolId) {
      await Resource.create({
        schoolId: session.schoolId,
        classSectionId:
          note.classSectionId && Types.ObjectId.isValid(note.classSectionId)
            ? new Types.ObjectId(note.classSectionId)
            : null,
        subjectId:
          note.subjectId && Types.ObjectId.isValid(note.subjectId)
            ? new Types.ObjectId(note.subjectId)
            : null,
        sessionId: session._id,
        resourceType: 'NOTE',
        title: note.title,
        content: note.content,
        uploadedBy: new Types.ObjectId(actor.userId),
        authorName: note.authorName || actor.fullName,
      });
    }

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
   * Add a video lecture to a session (tenant-scoped) + decoupled Resource collection
   */
  static async addVideoLecture(
    sessionId: string,
    video: { title: string; videoUrl: string; duration?: string; description?: string; authorUserId?: string; objectKey?: string; classSectionId?: string; subjectId?: string },
    actor: TokenPayload
  ) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(session, actor);

    session.videoLectures.push({
      title: video.title,
      videoUrl: video.videoUrl,
      duration: video.duration || '45 mins',
      description: video.description || '',
      uploadedAt: new Date(),
    });
    await session.save();

    if (session.schoolId) {
      await Resource.create({
        schoolId: session.schoolId,
        classSectionId:
          video.classSectionId && Types.ObjectId.isValid(video.classSectionId)
            ? new Types.ObjectId(video.classSectionId)
            : null,
        subjectId:
          video.subjectId && Types.ObjectId.isValid(video.subjectId)
            ? new Types.ObjectId(video.subjectId)
            : null,
        sessionId: session._id,
        resourceType: 'VIDEO',
        title: video.title,
        description: video.description || '',
        externalUrl: video.videoUrl,
        objectKey: video.objectKey || null,
        duration: video.duration || '45 mins',
        uploadedBy: new Types.ObjectId(actor.userId),
        authorName: actor.fullName,
      });
    }

    NotificationService.notifyStudentsForTeacherUpload({
      sessionId,
      resourceType: 'video',
      resourceTitle: video.title,
      authorUserId: video.authorUserId,
    }).catch((err) => console.error('[Notification Trigger Error] Failed to notify for video lecture:', err));

    return session;
  }

  /**
   * Add a subject document to a session (tenant-scoped) + decoupled Resource collection
   */
  static async addSubjectDocument(
    sessionId: string,
    doc: { title: string; fileUrl: string; fileType?: string; fileSize?: string; authorUserId?: string; objectKey?: string; classSectionId?: string; subjectId?: string },
    actor: TokenPayload
  ) {
    const session = await Session.findById(sessionId);
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(session, actor);

    session.documents.push({
      title: doc.title,
      fileUrl: doc.fileUrl,
      fileType: doc.fileType || 'PDF',
      fileSize: doc.fileSize || '2.4 MB',
      uploadedAt: new Date(),
    });
    await session.save();

    if (session.schoolId) {
      await Resource.create({
        schoolId: session.schoolId,
        classSectionId:
          doc.classSectionId && Types.ObjectId.isValid(doc.classSectionId)
            ? new Types.ObjectId(doc.classSectionId)
            : null,
        subjectId:
          doc.subjectId && Types.ObjectId.isValid(doc.subjectId)
            ? new Types.ObjectId(doc.subjectId)
            : null,
        sessionId: session._id,
        resourceType: 'DOCUMENT',
        title: doc.title,
        externalUrl: doc.fileUrl,
        objectKey: doc.objectKey || null,
        mimeType: doc.fileType || 'PDF',
        uploadedBy: new Types.ObjectId(actor.userId),
        authorName: actor.fullName,
      });
    }

    NotificationService.notifyStudentsForTeacherUpload({
      sessionId,
      resourceType: 'document',
      resourceTitle: doc.title,
      authorUserId: doc.authorUserId,
    }).catch((err) => console.error('[Notification Trigger Error] Failed to notify for document:', err));

    return session;
  }

  /**
   * Get all learning resources for a session (combines decoupled Resource docs + legacy embedded items)
   */
  static async getSessionResources(sessionId: string, actor: TokenPayload) {
    const session = await Session.findById(sessionId)
      .populate('teacherId', 'fullName email specialization')
      .populate('userId', 'fullName email');
    if (!session) {
      throw AppError.notFound(`Session not found with ID: ${sessionId}`);
    }

    assertSessionTenantAccess(session, actor);

    const decoupled = await Resource.find({
      ...(session.schoolId ? { schoolId: session.schoolId } : {}),
      sessionId: session._id,
    }).sort({ createdAt: -1 });

    const decoupledNotes = decoupled
      .filter((r) => r.resourceType === 'NOTE')
      .map((r) => ({
        _id: r._id,
        title: r.title,
        content: r.content,
        authorName: r.authorName,
        createdAt: r.createdAt,
      }));
    const decoupledVideos = decoupled
      .filter((r) => r.resourceType === 'VIDEO')
      .map((r) => ({
        _id: r._id,
        title: r.title,
        videoUrl: r.externalUrl || r.objectKey || '',
        duration: r.duration,
        description: r.description,
        objectKey: r.objectKey,
        uploadedAt: r.createdAt,
      }));
    const decoupledDocs = decoupled
      .filter((r) => r.resourceType === 'DOCUMENT')
      .map((r) => ({
        _id: r._id,
        title: r.title,
        fileUrl: r.externalUrl || r.objectKey || '',
        fileType: r.mimeType || 'PDF',
        objectKey: r.objectKey,
        uploadedAt: r.createdAt,
      }));

    return {
      sessionId: session._id,
      schoolId: session.schoolId || null,
      teacher: session.teacherId,
      user: session.userId,
      startTime: session.startTime,
      endTime: session.endTime,
      resources: decoupled,
      notes: decoupledNotes.length > 0 ? decoupledNotes : session.notes || [],
      videoLectures: decoupledVideos.length > 0 ? decoupledVideos : session.videoLectures || [],
      documents: decoupledDocs.length > 0 ? decoupledDocs : session.documents || [],
    };
  }
}

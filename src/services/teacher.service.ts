import { PipelineStage, Types } from 'mongoose';
import { Teacher, ITeacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { School } from '../models/school.model.js';
import { CreateTeacherInput } from '../schemas/teacher.schema.js';
import { AppError } from '../errors/app-error.js';
import { SESSION_STATUS, ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { resolveTenantSchoolId } from '../middlewares/auth.middleware.js';

function assertTeacherSchoolAccess(teacher: ITeacher, actor: TokenPayload): void {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return;
  }

  if (!actor.schoolId || !Types.ObjectId.isValid(actor.schoolId)) {
    throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school');
  }

  if (!teacher.schoolId || teacher.schoolId.toString() !== actor.schoolId) {
    throw AppError.forbidden('Tenant isolation error: Cannot access teacher belonging to another school');
  }
}

export class TeacherService {
  static async createTeacher(
    data: CreateTeacherInput,
    creator: { userId: string; role: TokenPayload['role']; schoolId?: string | null; organization?: string }
  ): Promise<ITeacher> {
    const existingTeacher = await Teacher.findOne({ email: data.email.toLowerCase() });
    if (existingTeacher) {
      throw AppError.conflict(`Teacher with email '${data.email}' already exists`);
    }

    const scopedSchoolId = resolveTenantSchoolId(
      {
        userId: creator.userId,
        email: '',
        fullName: '',
        role: creator.role,
        schoolId: creator.schoolId ?? null,
      },
      data.schoolId
    );

    let resolvedSchoolId: Types.ObjectId | null = scopedSchoolId;
    let org = creator.organization || 'Delhi Public School (DPS Campus)';

    if (resolvedSchoolId) {
      const schoolDoc = await School.findById(resolvedSchoolId).select('name');
      if (!schoolDoc) {
        throw AppError.notFound('Target school tenant not found');
      }
      org = schoolDoc.name;
    } else {
      const defaultSchool = await School.findOne({ name: org });
      if (!defaultSchool) {
        throw AppError.badRequest('schoolId is required when creating a teacher as Super Admin');
      }
      resolvedSchoolId = defaultSchool._id;
      org = defaultSchool.name;
    }

    return Teacher.create({
      fullName: data.fullName,
      email: data.email.toLowerCase(),
      specialization: data.specialization,
      experience: data.experience,
      assignedClasses: data.assignedClasses || ['Class 10-A', 'Class 12-A'],
      schoolId: resolvedSchoolId,
      organization: org,
      createdBy: creator.userId ? new Types.ObjectId(creator.userId) : null,
    });
  }

  static async getAllTeachers(filter: {
    schoolId?: string | null;
    role: string;
  }): Promise<ITeacher[]> {
    if (filter.role !== ROLES.SUPER_ADMIN) {
      if (!filter.schoolId || !Types.ObjectId.isValid(filter.schoolId)) {
        throw AppError.forbidden('Tenant isolation error: Account is not assigned to a school');
      }
      return Teacher.find({ schoolId: new Types.ObjectId(filter.schoolId) }).sort({ createdAt: -1 });
    }
    return Teacher.find().sort({ createdAt: -1 });
  }

  static async getTeacherById(id: string, actor: TokenPayload): Promise<ITeacher> {
    const teacher = await Teacher.findById(id);
    if (!teacher) {
      throw AppError.notFound(`Teacher not found with ID: ${id}`);
    }
    assertTeacherSchoolAccess(teacher, actor);
    return teacher;
  }

  /**
   * Get all sessions for a teacher separated into Available, Booked, and Completed
   * Enforces strict schoolId isolation for non-SUPER_ADMIN actors.
   */
  static async getTeacherSessions(teacherId: string, actor: TokenPayload) {
    const teacher = await Teacher.findById(teacherId);
    if (!teacher) {
      throw AppError.notFound(`Teacher not found with ID: ${teacherId}`);
    }

    assertTeacherSchoolAccess(teacher, actor);

    const teacherObjectId = new Types.ObjectId(teacherId);
    const matchFilter: Record<string, unknown> = {
      teacherId: teacherObjectId,
    };
    if (actor.role !== ROLES.SUPER_ADMIN && actor.schoolId && Types.ObjectId.isValid(actor.schoolId)) {
      matchFilter.schoolId = new Types.ObjectId(actor.schoolId);
    }

    const pipeline: PipelineStage[] = [
      {
        $match: matchFilter,
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $unwind: {
          path: '$user',
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: 1,
          schoolId: 1,
          startTime: 1,
          endTime: 1,
          status: 1,
          completedAt: 1,
          createdAt: 1,
          updatedAt: 1,
          user: {
            _id: '$user._id',
            fullName: '$user.fullName',
            email: '$user.email',
            phone: '$user.phone',
          },
        },
      },
      {
        $facet: {
          availableSessions: [
            { $match: { status: SESSION_STATUS.AVAILABLE } },
            { $sort: { startTime: 1 } },
          ],
          bookedSessions: [
            { $match: { status: SESSION_STATUS.BOOKED } },
            { $sort: { startTime: 1 } },
          ],
          completedSessions: [
            { $match: { status: SESSION_STATUS.COMPLETED } },
            { $sort: { completedAt: -1, startTime: -1 } },
          ],
        },
      },
    ];

    const [result] = await Session.aggregate(pipeline);

    const availableSessions = result?.availableSessions || [];
    const bookedSessions = result?.bookedSessions || [];
    const completedSessions = result?.completedSessions || [];

    return {
      teacher,
      availableSessions,
      bookedSessions,
      completedSessions,
      metrics: {
        totalAvailable: availableSessions.length,
        totalBooked: bookedSessions.length,
        totalCompleted: completedSessions.length,
        totalSessions: availableSessions.length + bookedSessions.length + completedSessions.length,
      },
    };
  }
}

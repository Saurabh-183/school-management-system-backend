import { FilterQuery, PipelineStage, Types } from 'mongoose';
import { User, IUser } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { School } from '../models/school.model.js';
import { AppError } from '../errors/app-error.js';
import { CreateUserInput } from '../schemas/user.schema.js';
import { SESSION_STATUS, ROLES } from '../constants/index.js';
import { EmailService } from './email.service.js';
import { TokenPayload } from '../utils/token.js';
import { resolveTenantSchoolId } from '../middlewares/auth.middleware.js';

export interface UserCreatorContext {
  userId: string;
  fullName: string;
  role: string;
  schoolId?: string | null;
  organization?: string;
}

async function assertCanAccessTargetUser(targetUser: IUser, actor: TokenPayload): Promise<void> {
  if (actor.role === ROLES.SUPER_ADMIN) {
    return;
  }

  if (!actor.schoolId || !Types.ObjectId.isValid(actor.schoolId)) {
    throw AppError.forbidden('Tenant isolation error: Account is not assigned to a valid school');
  }

  if (!targetUser.schoolId || targetUser.schoolId.toString() !== actor.schoolId) {
    throw AppError.forbidden('Tenant isolation error: Cannot access user belonging to another school');
  }

  if (actor.role === ROLES.PRINCIPAL || actor.role === ROLES.ADMIN) {
    return;
  }

  const targetIdStr = targetUser._id.toString();
  if (targetIdStr === actor.userId) {
    return;
  }

  if (actor.role === ROLES.TEACHER && targetUser.role === ROLES.STUDENT) {
    return;
  }

  if (actor.role === ROLES.PARENT) {
    const parentDoc = await User.findById(actor.userId).select('studentIds');
    const isLinkedChild = Boolean(
      parentDoc?.studentIds?.some((sid) => sid.toString() === targetIdStr)
    );
    if (isLinkedChild) {
      return;
    }
  }

  throw AppError.forbidden('Access forbidden: You do not have permission to view this user profile or sessions');
}

export class UserService {
  /**
   * API 1 - Create User
   * Creates a new student / user strictly under the creator's school tenant.
   */
  static async createUser(
    data: CreateUserInput & {
      classGrade?: string;
      password?: string;
      schoolId?: string;
    },
    creator: UserCreatorContext
  ): Promise<IUser> {
    const existingUser = await User.findOne({ email: data.email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${data.email}' already exists`);
    }

    const scopedSchoolId = resolveTenantSchoolId(
      {
        userId: creator.userId,
        email: '',
        fullName: creator.fullName,
        role: creator.role as TokenPayload['role'],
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
        throw AppError.badRequest('schoolId is required when creating a user as Super Admin');
      }
      resolvedSchoolId = defaultSchool._id;
      org = defaultSchool.name;
    }

    const assignedClass = data.classGrade || 'Class 12-A';
    const pwd = data.password || 'Password@123';

    const newUser = await User.create({
      fullName: data.fullName,
      email: data.email.toLowerCase(),
      phone: data.phone,
      password: pwd,
      plainPassword: pwd,
      role: ROLES.STUDENT,
      schoolId: resolvedSchoolId,
      organization: org,
      classGrade: assignedClass,
      createdBy: new Types.ObjectId(creator.userId),
      createdByName: creator.fullName || 'Institutional Administration',
      createdByRole: creator.role || ROLES.TEACHER,
      isTrial: false,
      accountStatus: 'ACTIVE',
    });

    await EmailService.sendWelcomeEmail({
      fullName: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      role: 'STUDENT',
      organization: org,
      classGrade: assignedClass,
      temporaryPassword: pwd,
      isTrial: false,
    });

    return newUser;
  }

  static async getUserById(id: string, actor: TokenPayload): Promise<IUser> {
    const targetUser = await User.findById(id);
    if (!targetUser) {
      throw AppError.notFound(`User not found with ID: ${id}`);
    }
    await assertCanAccessTargetUser(targetUser, actor);
    return targetUser;
  }

  /**
   * Get all users with strict schoolId tenant isolation for non-SUPER_ADMIN roles
   */
  static async getAllUsers(filterUser: {
    userId: string;
    role: string;
    schoolId?: string | null;
    organization?: string;
  }): Promise<IUser[]> {
    if (filterUser.role === ROLES.SUPER_ADMIN) {
      return User.find().sort({ createdAt: -1 });
    }

    const schoolObjectId =
      filterUser.schoolId && Types.ObjectId.isValid(filterUser.schoolId)
        ? new Types.ObjectId(filterUser.schoolId)
        : null;

    if (!schoolObjectId) {
      throw AppError.forbidden('Tenant isolation error: Account is not assigned to a school');
    }

    if (filterUser.role === ROLES.PRINCIPAL || filterUser.role === ROLES.ADMIN) {
      return User.find({ schoolId: schoolObjectId }).sort({ createdAt: -1 });
    }

    if (filterUser.role === ROLES.TEACHER) {
      const query: FilterQuery<IUser> = {
        schoolId: schoolObjectId,
        role: ROLES.STUDENT,
      };
      return User.find(query).sort({ createdAt: -1 });
    }

    if (filterUser.role === ROLES.PARENT) {
      const parentDoc = await User.findOne({
        _id: new Types.ObjectId(filterUser.userId),
        schoolId: schoolObjectId,
      }).select('studentIds');
      const ids = parentDoc?.studentIds || [];
      return User.find({ _id: { $in: ids }, schoolId: schoolObjectId }).sort({ createdAt: -1 });
    }

    return User.find({ _id: new Types.ObjectId(filterUser.userId), schoolId: schoolObjectId });
  }

  /**
   * API 6 - User Session List (strict ownership + schoolId isolation)
   */
  static async getUserSessions(userId: string, actor: TokenPayload) {
    const user = await User.findById(userId);
    if (!user) {
      throw AppError.notFound(`User not found with ID: ${userId}`);
    }

    await assertCanAccessTargetUser(user, actor);

    const userObjectId = new Types.ObjectId(userId);
    const matchFilter: Record<string, unknown> = {
      userId: userObjectId,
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
          from: 'teachers',
          localField: 'teacherId',
          foreignField: '_id',
          as: 'teacher',
        },
      },
      {
        $unwind: {
          path: '$teacher',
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
          teacher: {
            _id: '$teacher._id',
            fullName: '$teacher.fullName',
            email: '$teacher.email',
            specialization: '$teacher.specialization',
            experience: '$teacher.experience',
          },
        },
      },
      {
        $facet: {
          upcomingSessions: [
            {
              $match: {
                status: SESSION_STATUS.BOOKED,
              },
            },
            {
              $sort: { startTime: 1 },
            },
          ],
          completedSessions: [
            {
              $match: {
                status: SESSION_STATUS.COMPLETED,
              },
            },
            {
              $sort: { completedAt: -1, startTime: -1 },
            },
          ],
        },
      },
    ];

    const [result] = await Session.aggregate(pipeline);

    return {
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        schoolId: user.schoolId || null,
      },
      upcomingSessions: result?.upcomingSessions || [],
      completedSessions: result?.completedSessions || [],
    };
  }
}

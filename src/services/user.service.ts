import { FilterQuery, PipelineStage, Types } from 'mongoose';
import { User, IUser } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { School } from '../models/school.model.js';
import { AppError } from '../errors/app-error.js';
import { CreateUserInput } from '../schemas/user.schema.js';
import { SESSION_STATUS, ROLES } from '../constants/index.js';
import { EmailService } from './email.service.js';

export interface UserCreatorContext {
  userId: string;
  fullName: string;
  role: string;
  schoolId?: string | null;
  organization?: string;
}

export class UserService {
  /**
   * API 1 - Create User
   * Creates a new student / user under the creator's school tenant.
   */
  static async createUser(
    data: CreateUserInput & {
      organization?: string;
      classGrade?: string;
      password?: string;
    },
    creator?: UserCreatorContext
  ): Promise<IUser> {
    const existingUser = await User.findOne({ email: data.email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${data.email}' already exists`);
    }

    let resolvedSchoolId: Types.ObjectId | null = null;
    let org = creator?.organization || data.organization || 'Delhi Public School (DPS Campus)';

    if (creator?.schoolId && Types.ObjectId.isValid(creator.schoolId)) {
      resolvedSchoolId = new Types.ObjectId(creator.schoolId);
      const schoolDoc = await School.findById(resolvedSchoolId).select('name');
      if (schoolDoc) {
        org = schoolDoc.name;
      }
    } else {
      const defaultSchool = await School.findOne({ name: org });
      if (defaultSchool) {
        resolvedSchoolId = defaultSchool._id;
      }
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
      createdBy: creator?.userId ? new Types.ObjectId(creator.userId) : null,
      createdByName: creator?.fullName || 'Institutional Administration',
      createdByRole: creator?.role || 'TEACHER',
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

  static async getUserById(id: string): Promise<IUser | null> {
    return User.findById(id);
  }

  /**
   * Get all users with strict schoolId tenant isolation for non-SUPER_ADMIN roles
   */
  static async getAllUsers(filterUser?: {
    userId: string;
    role: string;
    schoolId?: string | null;
    organization?: string;
  }): Promise<IUser[]> {
    if (!filterUser || filterUser.role === ROLES.SUPER_ADMIN) {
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
      const parentDoc = await User.findOne({ _id: new Types.ObjectId(filterUser.userId), schoolId: schoolObjectId }).select('studentIds');
      const ids = parentDoc?.studentIds || [];
      return User.find({ _id: { $in: ids }, schoolId: schoolObjectId }).sort({ createdAt: -1 });
    }

    return User.find({ _id: new Types.ObjectId(filterUser.userId), schoolId: schoolObjectId });
  }

  /**
   * API 6 - User Session List
   * Implemented using MongoDB Aggregation Pipeline ($facet).
   */
  static async getUserSessions(userId: string) {
    const user = await User.findById(userId);
    if (!user) {
      throw AppError.notFound(`User not found with ID: ${userId}`);
    }

    const userObjectId = new Types.ObjectId(userId);

    const pipeline: PipelineStage[] = [
      {
        $match: {
          userId: userObjectId,
        },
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
      },
      upcomingSessions: result?.upcomingSessions || [],
      completedSessions: result?.completedSessions || [],
    };
  }
}

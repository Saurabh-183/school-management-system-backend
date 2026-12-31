import { Request, Response } from 'express';
import { FilterQuery, Types } from 'mongoose';
import { User, IUser } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { School } from '../models/school.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS, SESSION_STATUS, ROLES } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';
import { AppError } from '../errors/app-error.js';
import { EmailService } from '../services/email.service.js';
import { NotificationService } from '../services/notification.service.js';
import { requireTenantSchoolId, resolveTenantSchoolId } from '../middlewares/auth.middleware.js';

interface PopulatedTeacherId {
  _id?: Types.ObjectId;
}

export class AdminController {
  /**
   * General platform overview scoped by schoolId for non-SUPER_ADMIN
   */
  static getOverview = asyncHandler(async (req: Request, res: Response) => {
    const scopedSchoolId = resolveTenantSchoolId(
      req.user!,
      typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined
    );
    const userFilter = scopedSchoolId ? { schoolId: scopedSchoolId } : {};
    const teacherFilter = scopedSchoolId ? { schoolId: scopedSchoolId } : {};
    const sessionFilter = scopedSchoolId ? { schoolId: scopedSchoolId } : {};

    const [
      totalUsers,
      totalStudents,
      totalTeachers,
      totalSessions,
      availableSessions,
      bookedSessions,
      completedSessions,
      recentSessions,
      allUsers,
    ] = await Promise.all([
      User.countDocuments(userFilter),
      User.countDocuments({ ...userFilter, role: ROLES.STUDENT }),
      Teacher.countDocuments(teacherFilter),
      Session.countDocuments(sessionFilter),
      Session.countDocuments({ ...sessionFilter, status: SESSION_STATUS.AVAILABLE }),
      Session.countDocuments({ ...sessionFilter, status: SESSION_STATUS.BOOKED }),
      Session.countDocuments({ ...sessionFilter, status: SESSION_STATUS.COMPLETED }),
      Session.find(sessionFilter)
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('teacherId')
        .populate('userId'),
      User.find(userFilter).sort({ createdAt: -1 }).select('-password'),
    ]);

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Admin platform overview retrieved', {
        metrics: {
          totalUsers,
          totalStudents,
          totalTeachers,
          totalSessions,
          availableSessions,
          bookedSessions,
          completedSessions,
        },
        recentSessions,
        users: allUsers,
      })
    );
  });

  /**
   * Super Admin or Principal: Provision an Organization / School Admin
   * Non-SUPER_ADMIN callers are strictly locked to req.user.schoolId
   */
  static createAdmin = asyncHandler(async (req: Request, res: Response) => {
    const { fullName, email, phone, password, organization, schoolId: bodySchoolId } = req.body as {
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      organization?: string;
      schoolId?: string;
    };

    if (!fullName || !email || !password) {
      throw AppError.badRequest('Full name, email, and password are required');
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${email}' already exists`);
    }

    const scopedSchoolId = resolveTenantSchoolId(req.user!, bodySchoolId);
    let schoolDoc = scopedSchoolId ? await School.findById(scopedSchoolId) : null;

    if (!schoolDoc && req.user!.role === ROLES.SUPER_ADMIN && organization?.trim()) {
      schoolDoc = await School.findOne({ name: organization.trim() });
      if (!schoolDoc) {
        const cleanCode = organization.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'SCH';
        schoolDoc = await School.create({
          name: organization.trim(),
          code: `${cleanCode}${Date.now().toString().slice(-3)}`,
          board: 'CBSE',
          timezone: 'Asia/Kolkata',
          status: 'ACTIVE',
          plan: 'STARTER',
          createdBy: new Types.ObjectId(req.user!.userId),
        });
      }
    }

    if (!schoolDoc) {
      throw AppError.badRequest('Valid schoolId or organization name is required to provision a School Admin');
    }

    const newAdmin = await User.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      phone: phone?.trim() || '+919876543200',
      password,
      plainPassword: password,
      role: ROLES.ADMIN,
      schoolId: schoolDoc._id,
      organization: schoolDoc.name,
      classGrade: 'School Administrator',
      createdBy: new Types.ObjectId(req.user!.userId),
      createdByName: req.user!.fullName,
      createdByRole: req.user!.role,
      accountStatus: 'ACTIVE',
      isTrial: false,
    });

    await EmailService.sendWelcomeEmail({
      fullName: newAdmin.fullName,
      email: newAdmin.email,
      phone: newAdmin.phone,
      role: ROLES.ADMIN,
      organization: schoolDoc.name,
      temporaryPassword: password,
      isTrial: false,
    }).catch((err: unknown) => console.error('Failed to send admin welcome email:', err));

    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success(`Admin '${newAdmin.fullName}' provisioned for '${schoolDoc.name}'`, {
        _id: newAdmin._id,
        fullName: newAdmin.fullName,
        email: newAdmin.email,
        phone: newAdmin.phone,
        role: newAdmin.role,
        schoolId: newAdmin.schoolId,
        organization: newAdmin.organization,
        plainPassword: newAdmin.plainPassword,
        createdAt: newAdmin.createdAt,
      })
    );
  });

  /**
   * Principal / Admin / Super Admin: Create a Teacher strictly under tenant schoolId
   */
  static createTeacher = asyncHandler(async (req: Request, res: Response) => {
    const {
      fullName,
      email,
      phone,
      password,
      specialization,
      experienceYears,
      assignedClasses,
      schoolId: bodySchoolId,
    } = req.body as {
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      specialization?: string;
      experienceYears?: number;
      assignedClasses?: string[];
      schoolId?: string;
    };

    if (!fullName || !email || !password) {
      throw AppError.badRequest('Full name, email, and password are required');
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${email}' already exists`);
    }

    const schoolId = requireTenantSchoolId(req.user!, bodySchoolId);
    const school = await School.findById(schoolId);
    if (!school) {
      throw AppError.notFound('Target school tenant not found');
    }

    const teacherProfile = await Teacher.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      specialization: specialization?.trim() || 'General Studies & Science',
      experience: Number(experienceYears) || 5,
      schoolId: school._id,
      organization: school.name,
      assignedClasses: Array.isArray(assignedClasses) && assignedClasses.length > 0 ? assignedClasses : ['Class 10-A', 'Class 12-A'],
      createdBy: new Types.ObjectId(req.user!.userId),
      createdByName: req.user!.fullName,
    });

    const newUser = await User.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      phone: phone?.trim() || '+919876543210',
      password,
      plainPassword: password,
      role: ROLES.TEACHER,
      schoolId: school._id,
      teacherId: teacherProfile._id,
      organization: school.name,
      classGrade: 'Faculty Instructor',
      createdBy: new Types.ObjectId(req.user!.userId),
      createdByName: req.user!.fullName,
      createdByRole: req.user!.role,
      accountStatus: 'ACTIVE',
      isTrial: false,
    });

    await EmailService.sendWelcomeEmail({
      fullName: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      role: ROLES.TEACHER,
      organization: school.name,
      temporaryPassword: password,
      isTrial: false,
    }).catch((err: unknown) => console.error('Failed to send teacher welcome email:', err));

    NotificationService.notifyTeacherForAdminUpdate({
      schoolId: school._id,
      teacherUserId: newUser._id.toString(),
      adminName: req.user!.fullName,
      adminUserId: req.user!.userId,
      adminRole: req.user!.role,
      title: 'Faculty Account Provisioned',
      message: `Your faculty profile for "${teacherProfile.specialization}" was provisioned by ${req.user!.fullName}.`,
      targetTab: 'schedule',
    }).catch((err: unknown) => console.error('Failed to dispatch teacher provision notification:', err));

    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success(`Teacher '${newUser.fullName}' created successfully under '${school.name}'`, {
        _id: newUser._id,
        schoolId: newUser.schoolId,
        teacherId: teacherProfile._id,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        organization: newUser.organization,
        plainPassword: newUser.plainPassword,
        createdBy: newUser.createdBy,
        createdByName: newUser.createdByName,
        createdAt: newUser.createdAt,
      })
    );
  });

  /**
   * Teacher / Admin / Principal / Super Admin: Create an enrolled Student under tenant schoolId
   */
  static createStudent = asyncHandler(async (req: Request, res: Response) => {
    const {
      fullName,
      email,
      phone,
      password,
      classGrade,
      schoolId: bodySchoolId,
    } = req.body as {
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      classGrade?: string;
      schoolId?: string;
    };

    if (!fullName || !email || !password) {
      throw AppError.badRequest('Full name, email, and password are required');
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${email}' already exists`);
    }

    const schoolId = requireTenantSchoolId(req.user!, bodySchoolId);
    const school = await School.findById(schoolId);
    if (!school) {
      throw AppError.notFound('Target school tenant not found');
    }

    const grade = classGrade?.trim() || 'Class 12-A';

    const newUser = await User.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      phone: phone?.trim() || '+919876543210',
      password,
      plainPassword: password,
      role: ROLES.STUDENT,
      schoolId: school._id,
      organization: school.name,
      classGrade: grade,
      createdBy: new Types.ObjectId(req.user!.userId),
      createdByName: req.user!.fullName,
      createdByRole: req.user!.role,
      accountStatus: 'ACTIVE',
      isTrial: false,
    });

    await EmailService.sendWelcomeEmail({
      fullName: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      role: ROLES.STUDENT,
      organization: school.name,
      classGrade: grade,
      temporaryPassword: password,
      isTrial: false,
    }).catch((err: unknown) => console.error('Failed to send student welcome email:', err));

    NotificationService.createNotification({
      schoolId: school._id,
      recipientId: newUser._id,
      senderId: req.user!.userId,
      senderName: `${req.user!.fullName} (${req.user!.role})`,
      senderRole: req.user!.role,
      title: 'Welcome to Mentora Learning Platform',
      message: `Your student profile for ${grade} at ${school.name} was enrolled by ${req.user!.fullName}.`,
      type: 'SYSTEM',
      targetTab: 'available',
    }).catch((err: unknown) => console.error('Failed to dispatch student welcome notification:', err));

    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success(`Enrolled student '${newUser.fullName}' created under '${school.name}'`, {
        _id: newUser._id,
        schoolId: newUser.schoolId,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        organization: newUser.organization,
        classGrade: newUser.classGrade,
        plainPassword: newUser.plainPassword,
        createdBy: newUser.createdBy,
        createdByName: newUser.createdByName,
        createdAt: newUser.createdAt,
      })
    );
  });

  static getActivityLogs = asyncHandler(async (req: Request, res: Response) => {
    const { status, search } = req.query;
    const query: FilterQuery<IUser> = {};

    if (status === 'online') {
      query.isOnline = true;
    } else if (status === 'trial') {
      query.isTrial = true;
    } else if (status === 'deleted' || status === 'expired') {
      query.accountStatus = { $in: ['DELETED', 'EXPIRED'] };
    } else if (status === 'active') {
      query.accountStatus = 'ACTIVE';
    }

    if (search && typeof search === 'string') {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { fullName: regex },
        { email: regex },
        { phone: regex },
        { organization: regex },
        { classGrade: regex },
      ];
    }

    const [allUsers, totalAccounts, onlineAccounts, trialAccounts, deletedOrExpiredAccounts, activeAccounts] =
      await Promise.all([
        User.find(query).sort({ createdAt: -1 }),
        User.countDocuments(),
        User.countDocuments({ isOnline: true }),
        User.countDocuments({ isTrial: true }),
        User.countDocuments({ accountStatus: { $in: ['DELETED', 'EXPIRED'] } }),
        User.countDocuments({ accountStatus: 'ACTIVE' }),
      ]);

    const logs = allUsers.map((u) => {
      let trialRemainingHours: number | null = null;
      if (u.isTrial && u.trialExpiresAt) {
        const diff = new Date(u.trialExpiresAt).getTime() - Date.now();
        trialRemainingHours = diff > 0 ? Math.round((diff / (1000 * 3600)) * 10) / 10 : 0;
      }

      return {
        _id: u._id,
        schoolId: u.schoolId || null,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        role: u.role,
        organization: u.organization || 'General Organization',
        classGrade: u.classGrade || 'N/A',
        plainPassword: u.plainPassword || 'Password@123',
        isTrial: Boolean(u.isTrial),
        trialExpiresAt: u.trialExpiresAt,
        trialRemainingHours,
        accountStatus: u.accountStatus || 'ACTIVE',
        isOnline: Boolean(u.isOnline),
        lastLoginAt: u.lastLoginAt,
        lastLogoutAt: u.lastLogoutAt,
        lastActiveAt: u.lastActiveAt,
        createdBy: u.createdBy,
        createdByName: u.createdByName || 'Direct / System',
        createdByRole: u.createdByRole || 'SYSTEM',
        createdAt: u.createdAt,
      };
    });

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Super Admin platform activity logs retrieved', {
        metrics: {
          totalAccounts,
          onlineAccounts,
          trialAccounts,
          deletedOrExpiredAccounts,
          activeAccounts,
        },
        logs,
      })
    );
  });

  static getAuditLogs = asyncHandler(async (_req: Request, res: Response) => {
    const auditLogs = await AuditLog.find()
      .sort({ timestamp: -1 })
      .limit(100);

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Immutable audit logs retrieved', {
        total: auditLogs.length,
        auditLogs,
      })
    );
  });

  static getSuperOverview = asyncHandler(async (_req: Request, res: Response) => {
    const [schools, principals, admins, teachers, students, sessions] = await Promise.all([
      School.find().populate('principalId', 'fullName email').sort({ createdAt: -1 }),
      User.find({ role: ROLES.PRINCIPAL }).select('-password').sort({ createdAt: -1 }),
      User.find({ role: ROLES.ADMIN }).select('-password').sort({ createdAt: -1 }),
      Teacher.find().sort({ createdAt: -1 }),
      User.find({ role: ROLES.STUDENT }).select('-password').sort({ createdAt: -1 }),
      Session.find().populate('teacherId').populate('userId').sort({ createdAt: -1 }).limit(15),
    ]);

    const orgMap: Record<string, { name: string; adminsCount: number; teachersCount: number; studentsCount: number }> = {};

    admins.forEach((a) => {
      const org = a.organization || 'General';
      if (!orgMap[org]) orgMap[org] = { name: org, adminsCount: 0, teachersCount: 0, studentsCount: 0 };
      orgMap[org].adminsCount += 1;
    });
    teachers.forEach((t) => {
      const org = t.organization || 'General';
      if (!orgMap[org]) orgMap[org] = { name: org, adminsCount: 0, teachersCount: 0, studentsCount: 0 };
      orgMap[org].teachersCount += 1;
    });
    students.forEach((s) => {
      const org = s.organization || 'General';
      if (!orgMap[org]) orgMap[org] = { name: org, adminsCount: 0, teachersCount: 0, studentsCount: 0 };
      orgMap[org].studentsCount += 1;
    });

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Super Admin hierarchy overview retrieved', {
        metrics: {
          totalSchools: schools.length,
          totalPrincipals: principals.length,
          totalAdmins: admins.length,
          totalOrganizations: Object.keys(orgMap).length,
          totalTeachers: teachers.length,
          totalStudents: students.length,
          totalSessions: sessions.length,
        },
        schools,
        principals,
        admins,
        organizations: Object.values(orgMap),
        teachers,
        students,
        recentSessions: sessions,
      })
    );
  });

  static getSchoolOverview = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireTenantSchoolId(
      req.user!,
      typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined
    );

    const [school, teachers, students, allSessions] = await Promise.all([
      School.findById(schoolId),
      Teacher.find({ schoolId }).sort({ createdAt: -1 }),
      User.find({ role: ROLES.STUDENT, schoolId }).select('-password').sort({ createdAt: -1 }),
      Session.find({ schoolId }).populate('teacherId').populate('userId').sort({ createdAt: -1 }),
    ]);

    const teacherIds = new Set(teachers.map((t) => t._id.toString()));
    const schoolSessions = allSessions.filter((s) => {
      const populated = s.teacherId as unknown as PopulatedTeacherId | Types.ObjectId | null;
      const tid =
        populated && typeof populated === 'object' && '_id' in populated && populated._id
          ? populated._id.toString()
          : populated?.toString();
      return Boolean(tid && teacherIds.has(tid));
    });

    const classSet = new Set<string>();
    students.forEach((s) => {
      if (s.classGrade) classSet.add(s.classGrade);
    });
    teachers.forEach((t) => {
      t.assignedClasses?.forEach((c) => classSet.add(c));
    });

    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('School / Organization overview retrieved', {
        schoolId,
        organizationName: school?.name || 'School Campus',
        metrics: {
          totalTeachers: teachers.length,
          totalStudents: students.length,
          totalClasses: classSet.size || 2,
          totalSessions: schoolSessions.length,
        },
        classes: Array.from(classSet),
        teachers,
        students,
        sessions: schoolSessions.slice(0, 15),
      })
    );
  });
}

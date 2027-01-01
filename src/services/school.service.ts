import { Types } from 'mongoose';
import { School, ISchool } from '../models/school.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES } from '../constants/index.js';
import { AssignPrincipalInput, CreateSchoolInput } from '../schemas/erp.schema.js';
import { EmailService } from './email.service.js';
import { TokenPayload } from '../utils/token.js';

export class SchoolService {
  static async createSchool(input: CreateSchoolInput, creatorId: string): Promise<ISchool> {
    const normalizedCode = input.code.trim().toUpperCase();
    const existing = await School.findOne({
      $or: [{ name: input.name.trim() }, { code: normalizedCode }],
    });
    if (existing) {
      throw AppError.conflict(`School with name '${input.name}' or code '${normalizedCode}' already exists`);
    }

    return School.create({
      name: input.name.trim(),
      code: normalizedCode,
      board: input.board || 'CBSE',
      timezone: input.timezone || 'Asia/Kolkata',
      logoUrl: input.logoUrl || '',
      plan: input.plan || 'STARTER',
      currentAcademicYearId: input.currentAcademicYearId
        ? new Types.ObjectId(input.currentAcademicYearId)
        : null,
      address: input.address || '',
      phone: input.phone || '',
      email: input.email || '',
      status: 'ACTIVE',
      createdBy: new Types.ObjectId(creatorId),
    });
  }

  static async listSchools(user: TokenPayload): Promise<ISchool[]> {
    if (user.role === ROLES.SUPER_ADMIN) {
      return School.find()
        .populate('principalId', 'fullName email phone')
        .sort({ createdAt: -1 });
    }

    if (!user.schoolId || !Types.ObjectId.isValid(user.schoolId)) {
      throw AppError.forbidden('Account is not linked to any school');
    }

    return School.find({ _id: new Types.ObjectId(user.schoolId) })
      .populate('principalId', 'fullName email phone');
  }

  static async getSchoolById(schoolId: string, user: TokenPayload): Promise<ISchool> {
    if (user.role !== ROLES.SUPER_ADMIN && user.schoolId !== schoolId) {
      throw AppError.forbidden('Access denied: Cannot access another school tenant');
    }

    const school = await School.findById(schoolId).populate('principalId', 'fullName email phone');
    if (!school) {
      throw AppError.notFound(`School not found with ID: ${schoolId}`);
    }
    return school;
  }

  static async assignPrincipal(input: AssignPrincipalInput, creatorUserId: string) {
    const school = await School.findById(input.schoolId);
    if (!school) {
      throw AppError.notFound(`School not found with ID: ${input.schoolId}`);
    }

    const existingUser = await User.findOne({ email: input.email.toLowerCase() });
    if (existingUser) {
      throw AppError.conflict(`User with email '${input.email}' already exists`);
    }

    const creator = await User.findById(creatorUserId).select('fullName');

    const principalUser = await User.create({
      fullName: input.fullName.trim(),
      email: input.email.toLowerCase().trim(),
      phone: input.phone.trim(),
      password: input.password,
      plainPassword: input.password,
      role: ROLES.PRINCIPAL,
      schoolId: school._id,
      organization: school.name,
      classGrade: 'School Principal',
      createdBy: new Types.ObjectId(creatorUserId),
      createdByName: creator?.fullName || 'Super Admin',
      createdByRole: ROLES.SUPER_ADMIN,
      accountStatus: 'ACTIVE',
      isTrial: false,
    });

    school.principalId = principalUser._id;
    await school.save();

    await EmailService.sendWelcomeEmail({
      fullName: principalUser.fullName,
      email: principalUser.email,
      phone: principalUser.phone,
      role: ROLES.PRINCIPAL,
      organization: school.name,
      temporaryPassword: input.password,
      isTrial: false,
    }).catch((err: unknown) => {
      console.error('Failed to send principal welcome email:', err);
    });

    return {
      school,
      principal: {
        _id: principalUser._id,
        fullName: principalUser.fullName,
        email: principalUser.email,
        phone: principalUser.phone,
        role: principalUser.role,
        schoolId: principalUser.schoolId,
        organization: principalUser.organization,
      },
    };
  }
}

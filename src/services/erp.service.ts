import { FilterQuery, Types } from 'mongoose';
import { Classroom, IClassroom } from '../models/classroom.model.js';
import { Subject, ISubject } from '../models/subject.model.js';
import { AcademicYear } from '../models/academicYear.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { SubjectAllocation } from '../models/subjectAllocation.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { Attendance, IAttendance } from '../models/attendance.model.js';
import { Grade, IGrade } from '../models/grade.model.js';
import { FeeInvoice, IFeeInvoice } from '../models/fee.model.js';
import { Announcement, IAnnouncement } from '../models/announcement.model.js';
import { User } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { School } from '../models/school.model.js';
import { AppError } from '../errors/app-error.js';
import { ATTENDANCE_STATUS, FEE_STATUS, ROLES, SESSION_STATUS } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import {
  CreateAnnouncementInput,
  CreateClassroomInput,
  CreateFeeInvoiceInput,
  CreateParentInput,
  CreateSubjectInput,
  LinkParentStudentsInput,
  MarkAttendanceInput,
  RecordGradeInput,
  UpdateFeePaymentInput,
} from '../schemas/erp.schema.js';
import { EmailService } from './email.service.js';
import { NotificationService } from './notification.service.js';

function computeLetterGrade(score: number, maxScore: number): string {
  const pct = (score / maxScore) * 100;
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

function normalizeUtcDay(dateStr: string): Date {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) {
    throw AppError.badRequest('Invalid date format provided');
  }
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0));
}

async function resolveTargetStudentFilter(
  user: TokenPayload,
  schoolId: Types.ObjectId,
  requestedStudentId?: string
): Promise<Types.ObjectId | Types.ObjectId[] | null> {
  if (user.role === ROLES.STUDENT) {
    return new Types.ObjectId(user.userId);
  }

  if (user.role === ROLES.PARENT) {
    const parentDoc = await User.findOne({ _id: new Types.ObjectId(user.userId), schoolId }).select('studentIds');
    const linkedIds = (parentDoc?.studentIds || []).map((id) => new Types.ObjectId(id.toString()));
    if (linkedIds.length === 0) {
      return [];
    }
    if (requestedStudentId) {
      const matches = linkedIds.some((id) => id.toString() === requestedStudentId);
      if (!matches) {
        throw AppError.forbidden('Access denied: Requested student is not linked to this parent account');
      }
      return new Types.ObjectId(requestedStudentId);
    }
    return linkedIds;
  }

  if (requestedStudentId && Types.ObjectId.isValid(requestedStudentId)) {
    return new Types.ObjectId(requestedStudentId);
  }

  return null;
}

export class ErpService {
  // =========================================================================
  // CLASSROOMS & SUBJECTS
  // =========================================================================
  static async createClassroom(input: CreateClassroomInput, user: TokenPayload): Promise<IClassroom> {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    if (input.classTeacherId) {
      const teacher = await Teacher.findOne({ _id: new Types.ObjectId(input.classTeacherId), schoolId });
      if (!teacher) {
        throw AppError.notFound('Class teacher not found in this school');
      }
    }

    const existing = await Classroom.findOne({
      schoolId,
      name: input.name.trim(),
      section: input.section.trim(),
      academicYear: input.academicYear.trim(),
    });
    if (existing) {
      throw AppError.conflict(`Classroom '${input.name} - ${input.section}' already exists for ${input.academicYear}`);
    }

    return Classroom.create({
      schoolId,
      name: input.name.trim(),
      section: input.section.trim(),
      academicYear: input.academicYear.trim(),
      classTeacherId: input.classTeacherId ? new Types.ObjectId(input.classTeacherId) : null,
      capacity: input.capacity,
      createdBy: new Types.ObjectId(user.userId),
    });
  }

  static async listClassrooms(user: TokenPayload, requestedSchoolId?: string): Promise<IClassroom[]> {
    const schoolId = requireTenantSchoolId(user, requestedSchoolId);
    return Classroom.find({ schoolId })
      .populate('classTeacherId', 'fullName email specialization')
      .sort({ name: 1, section: 1 });
  }

  static async createSubject(input: CreateSubjectInput, user: TokenPayload): Promise<ISubject> {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    if (input.classroomId) {
      const classroom = await Classroom.findOne({ _id: new Types.ObjectId(input.classroomId), schoolId });
      if (!classroom) {
        throw AppError.notFound('Classroom not found in this school');
      }
    }

    if (input.teacherId) {
      const teacher = await Teacher.findOne({ _id: new Types.ObjectId(input.teacherId), schoolId });
      if (!teacher) {
        throw AppError.notFound('Teacher not found in this school');
      }
    }

    const existing = await Subject.findOne({ schoolId, code: input.code.trim().toUpperCase() });
    if (existing) {
      throw AppError.conflict(`Subject code '${input.code.toUpperCase()}' already exists in this school`);
    }

    return Subject.create({
      schoolId,
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      classroomId: input.classroomId ? new Types.ObjectId(input.classroomId) : null,
      teacherId: input.teacherId ? new Types.ObjectId(input.teacherId) : null,
      credits: input.credits,
      createdBy: new Types.ObjectId(user.userId),
    });
  }

  static async listSubjects(user: TokenPayload, requestedSchoolId?: string): Promise<ISubject[]> {
    const schoolId = requireTenantSchoolId(user, requestedSchoolId);
    return Subject.find({ schoolId })
      .populate('classroomId', 'name section')
      .populate('teacherId', 'fullName email specialization')
      .sort({ name: 1 });
  }

  // =========================================================================
  // ATTENDANCE
  // =========================================================================
  static async markAttendance(input: MarkAttendanceInput, user: TokenPayload) {
    const schoolId = requireTenantSchoolId(user, input.schoolId);
    const attendanceDate = normalizeUtcDay(input.date);

    const studentObjectIds = input.records.map((r) => new Types.ObjectId(r.studentId));
    const validStudentsCount = await User.countDocuments({
      _id: { $in: studentObjectIds },
      schoolId,
      role: ROLES.STUDENT,
    });
    if (validStudentsCount !== new Set(input.records.map((r) => r.studentId)).size) {
      throw AppError.badRequest('One or more students do not belong to your school');
    }

    const subjectObjectId = input.subjectId ? new Types.ObjectId(input.subjectId) : null;
    const classroomObjectId = input.classroomId ? new Types.ObjectId(input.classroomId) : null;
    const sessionObjectId = input.sessionId ? new Types.ObjectId(input.sessionId) : null;

    const bulkOps = input.records.map((rec) => ({
      updateOne: {
        filter: {
          schoolId,
          studentId: new Types.ObjectId(rec.studentId),
          date: attendanceDate,
          subjectId: subjectObjectId,
        },
        update: {
          $set: {
            schoolId,
            studentId: new Types.ObjectId(rec.studentId),
            classroomId: classroomObjectId,
            subjectId: subjectObjectId,
            sessionId: sessionObjectId,
            date: attendanceDate,
            status: rec.status,
            remarks: rec.remarks || '',
            markedBy: new Types.ObjectId(user.userId),
          },
        },
        upsert: true,
      },
    }));

    await Attendance.bulkWrite(bulkOps);

    return Attendance.find({
      schoolId,
      date: attendanceDate,
      subjectId: subjectObjectId,
      studentId: { $in: studentObjectIds },
    })
      .populate('studentId', 'fullName email classGrade')
      .populate('subjectId', 'name code')
      .populate('classroomId', 'name section');
  }

  static async getAttendance(
    user: TokenPayload,
    filters: { schoolId?: string; studentId?: string; classroomId?: string; date?: string }
  ) {
    const schoolId = requireTenantSchoolId(user, filters.schoolId);
    const query: FilterQuery<IAttendance> = { schoolId };

    const scopedStudents = await resolveTargetStudentFilter(user, schoolId, filters.studentId);
    if (Array.isArray(scopedStudents)) {
      if (scopedStudents.length === 0) {
        return { records: [], summary: { total: 0, present: 0, absent: 0, late: 0, excused: 0, rate: 0 } };
      }
      query.studentId = { $in: scopedStudents };
    } else if (scopedStudents) {
      query.studentId = scopedStudents;
    }

    if (filters.classroomId && Types.ObjectId.isValid(filters.classroomId)) {
      query.classroomId = new Types.ObjectId(filters.classroomId);
    }

    if (filters.date) {
      query.date = normalizeUtcDay(filters.date);
    }

    const records = await Attendance.find(query)
      .populate('studentId', 'fullName email classGrade')
      .populate('subjectId', 'name code')
      .populate('classroomId', 'name section')
      .sort({ date: -1 })
      .limit(200);

    const total = records.length;
    const present = records.filter((r) => r.status === ATTENDANCE_STATUS.PRESENT).length;
    const absent = records.filter((r) => r.status === ATTENDANCE_STATUS.ABSENT).length;
    const late = records.filter((r) => r.status === ATTENDANCE_STATUS.LATE).length;
    const excused = records.filter((r) => r.status === ATTENDANCE_STATUS.EXCUSED).length;
    const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;

    return {
      records,
      summary: { total, present, absent, late, excused, rate },
    };
  }

  // =========================================================================
  // GRADES & REPORT CARDS
  // =========================================================================
  static async recordGrade(input: RecordGradeInput, user: TokenPayload): Promise<IGrade> {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    if (input.score > input.maxScore) {
      throw AppError.badRequest('Score cannot exceed maxScore');
    }

    const [student, subject] = await Promise.all([
      User.findOne({ _id: new Types.ObjectId(input.studentId), schoolId, role: ROLES.STUDENT }),
      Subject.findOne({ _id: new Types.ObjectId(input.subjectId), schoolId }),
    ]);

    if (!student) {
      throw AppError.notFound('Student not found in this school');
    }
    if (!subject) {
      throw AppError.notFound('Subject not found in this school');
    }

    const letterGrade = computeLetterGrade(input.score, input.maxScore);

    const grade = await Grade.findOneAndUpdate(
      {
        schoolId,
        studentId: student._id,
        subjectId: subject._id,
        title: input.title.trim(),
      },
      {
        $set: {
          schoolId,
          studentId: student._id,
          subjectId: subject._id,
          classroomId: input.classroomId ? new Types.ObjectId(input.classroomId) : subject.classroomId ?? null,
          title: input.title.trim(),
          assessmentType: input.assessmentType,
          score: input.score,
          maxScore: input.maxScore,
          letterGrade,
          remarks: input.remarks || '',
          term: input.term.trim(),
          gradedBy: new Types.ObjectId(user.userId),
          gradedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    if (!grade) {
      throw AppError.internal('Failed to persist grade record');
    }

    await NotificationService.createNotification({
      schoolId,
      recipientId: student._id,
      senderId: user.userId,
      senderName: `${user.fullName} (${user.role})`,
      senderRole: user.role,
      title: `Grade Published: ${subject.name} (${letterGrade})`,
      message: `You scored ${input.score}/${input.maxScore} on "${input.title}".`,
      type: 'ACADEMIC_RESOURCE',
      targetTab: 'grades',
    });

    return grade;
  }

  static async getGrades(
    user: TokenPayload,
    filters: { schoolId?: string; studentId?: string; subjectId?: string }
  ) {
    const schoolId = requireTenantSchoolId(user, filters.schoolId);
    const query: FilterQuery<IGrade> = { schoolId };

    const scopedStudents = await resolveTargetStudentFilter(user, schoolId, filters.studentId);
    if (Array.isArray(scopedStudents)) {
      if (scopedStudents.length === 0) {
        return { grades: [], summary: { totalAssessments: 0, averagePercentage: 0 } };
      }
      query.studentId = { $in: scopedStudents };
    } else if (scopedStudents) {
      query.studentId = scopedStudents;
    }

    if (filters.subjectId && Types.ObjectId.isValid(filters.subjectId)) {
      query.subjectId = new Types.ObjectId(filters.subjectId);
    }

    const grades = await Grade.find(query)
      .populate('studentId', 'fullName email classGrade')
      .populate('subjectId', 'name code')
      .populate('classroomId', 'name section')
      .sort({ gradedAt: -1 })
      .limit(200);

    const totalAssessments = grades.length;
    const avgPct =
      totalAssessments > 0
        ? Math.round(
            (grades.reduce((acc, g) => acc + (g.score / g.maxScore) * 100, 0) / totalAssessments) * 10
          ) / 10
        : 0;

    return {
      grades,
      summary: { totalAssessments, averagePercentage: avgPct },
    };
  }

  // =========================================================================
  // FEE INVOICES
  // =========================================================================
  static async createFeeInvoice(input: CreateFeeInvoiceInput, user: TokenPayload): Promise<IFeeInvoice> {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    const student = await User.findOne({ _id: new Types.ObjectId(input.studentId), schoolId, role: ROLES.STUDENT });
    if (!student) {
      throw AppError.notFound('Student not found in this school');
    }

    const dueDate = new Date(input.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      throw AppError.badRequest('Invalid dueDate');
    }

    const invoice = await FeeInvoice.create({
      schoolId,
      studentId: student._id,
      title: input.title.trim(),
      category: input.category,
      amount: input.amount,
      dueDate,
      status: FEE_STATUS.PENDING,
      issuedBy: new Types.ObjectId(user.userId),
    });

    await NotificationService.createNotification({
      schoolId,
      recipientId: student._id,
      senderId: user.userId,
      senderName: `${user.fullName} (${user.role})`,
      senderRole: user.role,
      title: `New Fee Invoice: ${input.title}`,
      message: `An invoice of INR ${input.amount} is due by ${dueDate.toISOString().split('T')[0]}.`,
      type: 'ADMIN_UPDATE',
      targetTab: 'fees',
    });

    return invoice;
  }

  static async listFeeInvoices(
    user: TokenPayload,
    filters: { schoolId?: string; studentId?: string }
  ) {
    const schoolId = requireTenantSchoolId(user, filters.schoolId);
    const query: FilterQuery<IFeeInvoice> = { schoolId };

    const scopedStudents = await resolveTargetStudentFilter(user, schoolId, filters.studentId);
    if (Array.isArray(scopedStudents)) {
      if (scopedStudents.length === 0) {
        return { invoices: [], summary: { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 } };
      }
      query.studentId = { $in: scopedStudents };
    } else if (scopedStudents) {
      query.studentId = scopedStudents;
    }

    const invoices = await FeeInvoice.find(query)
      .populate('studentId', 'fullName email classGrade')
      .sort({ dueDate: 1, createdAt: -1 })
      .limit(200);

    const totalBilled = invoices.reduce((sum, inv) => sum + inv.amount, 0);
    const totalPaid = invoices.filter((inv) => inv.status === FEE_STATUS.PAID).reduce((sum, inv) => sum + inv.amount, 0);
    const totalOutstanding = totalBilled - totalPaid;

    return {
      invoices,
      summary: { totalBilled, totalPaid, totalOutstanding },
    };
  }

  static async updateFeePayment(invoiceId: string, input: UpdateFeePaymentInput, user: TokenPayload): Promise<IFeeInvoice> {
    const schoolId = requireTenantSchoolId(user);
    const invoice = await FeeInvoice.findOneAndUpdate(
      { _id: new Types.ObjectId(invoiceId), schoolId },
      {
        $set: {
          status: input.status,
          paidAt: input.status === FEE_STATUS.PAID ? new Date() : null,
          paymentReference: input.paymentReference || null,
        },
      },
      { new: true }
    ).populate('studentId', 'fullName email classGrade');

    if (!invoice) {
      throw AppError.notFound('Fee invoice not found in your school');
    }
    return invoice;
  }

  // =========================================================================
  // ANNOUNCEMENTS
  // =========================================================================
  static async createAnnouncement(input: CreateAnnouncementInput, user: TokenPayload): Promise<IAnnouncement> {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    return Announcement.create({
      schoolId,
      title: input.title.trim(),
      content: input.content.trim(),
      priority: input.priority,
      targetRoles: input.targetRoles,
      classroomId: input.classroomId ? new Types.ObjectId(input.classroomId) : null,
      authorId: new Types.ObjectId(user.userId),
      authorName: user.fullName,
      authorRole: user.role,
    });
  }

  static async listAnnouncements(user: TokenPayload, requestedSchoolId?: string): Promise<IAnnouncement[]> {
    const schoolId = requireTenantSchoolId(user, requestedSchoolId);
    const query: FilterQuery<IAnnouncement> = { schoolId };

    if (user.role !== ROLES.SUPER_ADMIN && user.role !== ROLES.PRINCIPAL && user.role !== ROLES.ADMIN) {
      query.targetRoles = user.role;
    }

    return Announcement.find(query)
      .populate('classroomId', 'name section')
      .sort({ createdAt: -1 })
      .limit(50);
  }

  // =========================================================================
  // PRINCIPAL & PARENT PORTALS
  // =========================================================================
  static async getPrincipalOverview(user: TokenPayload, requestedSchoolId?: string) {
    const schoolId = requireTenantSchoolId(user, requestedSchoolId);

    const [
      school,
      activeAcademicYear,
      admins,
      teachers,
      students,
      parents,
      classrooms,
      classSections,
      subjects,
      allocations,
      enrollments,
      sessions,
      attendanceSummary,
      invoices,
      announcements,
    ] = await Promise.all([
      School.findById(schoolId).populate('principalId', 'fullName email phone'),
      AcademicYear.findOne({ schoolId, isActive: true }),
      User.find({ schoolId, role: ROLES.ADMIN }).select('-password').sort({ createdAt: -1 }),
      Teacher.find({ schoolId }).sort({ createdAt: -1 }),
      User.find({ schoolId, role: ROLES.STUDENT }).select('-password').sort({ createdAt: -1 }),
      User.find({ schoolId, role: ROLES.PARENT })
        .select('-password')
        .populate('studentIds', 'fullName email classGrade')
        .sort({ createdAt: -1 }),
      Classroom.find({ schoolId }).populate('classTeacherId', 'fullName specialization'),
      ClassSection.find({ schoolId })
        .populate('academicYearId', 'label isActive')
        .populate('classTeacherId', 'fullName specialization'),
      Subject.find({ schoolId }).populate('teacherId', 'fullName'),
      SubjectAllocation.find({ schoolId })
        .populate('classSectionId', 'grade section')
        .populate('subjectId', 'name code')
        .populate('teacherId', 'fullName email'),
      Enrollment.find({ schoolId }).select('_id classSectionId status'),
      Session.find({ schoolId })
        .populate('teacherId', 'fullName specialization')
        .populate('userId', 'fullName email')
        .sort({ createdAt: -1 })
        .limit(30),
      Attendance.find({ schoolId }),
      FeeInvoice.find({ schoolId }),
      Announcement.find({ schoolId }).sort({ createdAt: -1 }).limit(10),
    ]);

    const totalAttendance = attendanceSummary.length;
    const presentCount = attendanceSummary.filter(
      (a) => a.status === ATTENDANCE_STATUS.PRESENT || a.status === ATTENDANCE_STATUS.LATE
    ).length;
    const attendanceRate = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 0;

    const totalFeeAmount = invoices.reduce((s, i) => s + i.amount, 0);
    const paidFeeAmount = invoices
      .filter((i) => i.status === FEE_STATUS.PAID)
      .reduce((s, i) => s + i.amount, 0);
    const overdueInvoicesCount = invoices.filter((i) => i.status === FEE_STATUS.OVERDUE).length;

    const facultyLoad = teachers.map((t) => {
      const tid = t._id.toString();
      const teacherAllocations = allocations.filter((a) => {
        const pop = a.teacherId as unknown as { _id?: Types.ObjectId } | Types.ObjectId | null;
        const aTid = pop && typeof pop === 'object' && '_id' in pop && pop._id ? pop._id.toString() : pop?.toString();
        return aTid === tid;
      });
      const classTeacherSections = classSections.filter((cs) => {
        const pop = cs.classTeacherId as unknown as { _id?: Types.ObjectId } | Types.ObjectId | null;
        const csTid = pop && typeof pop === 'object' && '_id' in pop && pop._id ? pop._id.toString() : pop?.toString();
        return csTid === tid;
      });
      const teacherSessions = sessions.filter((s) => {
        const pop = s.teacherId as unknown as { _id?: Types.ObjectId } | Types.ObjectId | null;
        const sTid = pop && typeof pop === 'object' && '_id' in pop && pop._id ? pop._id.toString() : pop?.toString();
        return sTid === tid;
      });

      return {
        teacherId: tid,
        fullName: t.fullName,
        email: t.email,
        specialization: t.specialization,
        classTeacherSectionsCount: classTeacherSections.length,
        subjectAllocationsCount: teacherAllocations.length,
        weeklyPeriodsTotal: teacherAllocations.reduce((sum, a) => sum + (a.weeklyPeriods || 0), 0),
        scheduledSessionsCount: teacherSessions.length,
      };
    });

    const pendingApprovals = {
      totalPending: overdueInvoicesCount,
      feeWaivers: 0,
      leaveRequests: 0,
      enrollmentTransfers: enrollments.filter((e) => e.status === 'TRANSFERRED').length,
      overdueInvoicesCount,
      items: [] as Array<{ id: string; type: string; title: string; status: string }>,
    };

    return {
      school,
      activeAcademicYear,
      pendingApprovals,
      facultyLoad,
      metrics: {
        totalAdmins: admins.length,
        totalTeachers: teachers.length,
        totalStudents: students.length,
        totalParents: parents.length,
        totalClassrooms: classrooms.length,
        totalClassSections: classSections.length,
        totalSubjects: subjects.length,
        totalSubjectAllocations: allocations.length,
        totalEnrollments: enrollments.length,
        totalSessions: sessions.length,
        availableSessions: sessions.filter((s) => s.status === SESSION_STATUS.AVAILABLE).length,
        bookedSessions: sessions.filter((s) => s.status === SESSION_STATUS.BOOKED).length,
        completedSessions: sessions.filter((s) => s.status === SESSION_STATUS.COMPLETED).length,
        attendanceRate,
        feeCollectionRate: totalFeeAmount > 0 ? Math.round((paidFeeAmount / totalFeeAmount) * 100) : 100,
        outstandingFees: totalFeeAmount - paidFeeAmount,
      },
      admins,
      teachers,
      students,
      parents,
      classrooms,
      classSections,
      subjects,
      allocations,
      recentSessions: sessions,
      announcements,
    };
  }

  static async createParent(input: CreateParentInput, user: TokenPayload) {
    const schoolId = requireTenantSchoolId(user, input.schoolId);

    const existing = await User.findOne({ email: input.email.toLowerCase() });
    if (existing) {
      throw AppError.conflict(`User with email '${input.email}' already exists`);
    }

    const school = await School.findById(schoolId);
    if (!school) {
      throw AppError.notFound('School tenant not found');
    }

    const validStudentIds: Types.ObjectId[] = [];
    if (input.studentIds.length > 0) {
      const students = await User.find({
        _id: { $in: input.studentIds.map((id) => new Types.ObjectId(id)) },
        schoolId,
        role: ROLES.STUDENT,
      }).select('_id');

      if (students.length !== input.studentIds.length) {
        throw AppError.badRequest('All linked students must exist in the same school');
      }
      students.forEach((s) => validStudentIds.push(s._id));
    }

    const parent = await User.create({
      fullName: input.fullName.trim(),
      email: input.email.toLowerCase().trim(),
      phone: input.phone.trim(),
      password: input.password,
      plainPassword: input.password,
      role: ROLES.PARENT,
      schoolId,
      studentIds: validStudentIds,
      organization: school.name,
      classGrade: 'Parent / Guardian',
      createdBy: new Types.ObjectId(user.userId),
      createdByName: user.fullName,
      createdByRole: user.role,
      accountStatus: 'ACTIVE',
      isTrial: false,
    });

    await EmailService.sendWelcomeEmail({
      fullName: parent.fullName,
      email: parent.email,
      phone: parent.phone,
      role: ROLES.PARENT,
      organization: school.name,
      temporaryPassword: input.password,
      isTrial: false,
    }).catch((err: unknown) => {
      console.error('Failed to send parent welcome email:', err);
    });

    return parent;
  }

  static async linkParentStudents(input: LinkParentStudentsInput, user: TokenPayload) {
    const schoolId = requireTenantSchoolId(user);

    const parent = await User.findOne({
      _id: new Types.ObjectId(input.parentId),
      schoolId,
      role: ROLES.PARENT,
    });
    if (!parent) {
      throw AppError.notFound('Parent account not found in your school');
    }

    const studentObjectIds = input.studentIds.map((id) => new Types.ObjectId(id));
    const students = await User.find({
      _id: { $in: studentObjectIds },
      schoolId,
      role: ROLES.STUDENT,
    }).select('_id');

    if (students.length !== studentObjectIds.length) {
      throw AppError.badRequest('All linked students must exist in the same school');
    }

    const mergedIds = Array.from(
      new Set([...(parent.studentIds || []).map((id) => id.toString()), ...studentObjectIds.map((id) => id.toString())])
    ).map((id) => new Types.ObjectId(id));

    parent.studentIds = mergedIds;
    await parent.save();

    return User.findById(parent._id).populate('studentIds', 'fullName email classGrade organization');
  }

  static async getParentOverview(user: TokenPayload) {
    const schoolId = requireTenantSchoolId(user);

    const parent = await User.findOne({ _id: new Types.ObjectId(user.userId), schoolId })
      .populate('studentIds', 'fullName email phone classGrade organization')
      .select('-password');

    if (!parent) {
      throw AppError.notFound('Parent profile not found');
    }

    const linkedIds = (parent.studentIds || []).map((s) => new Types.ObjectId((s as unknown as { _id: Types.ObjectId })._id.toString()));

    const [sessions, attendance, grades, invoices, announcements] = await Promise.all([
      linkedIds.length > 0
        ? Session.find({ schoolId, userId: { $in: linkedIds } })
            .populate('teacherId', 'fullName specialization')
            .populate('userId', 'fullName classGrade')
            .sort({ startTime: 1 })
        : Promise.resolve([]),
      linkedIds.length > 0
        ? Attendance.find({ schoolId, studentId: { $in: linkedIds } })
            .populate('studentId', 'fullName classGrade')
            .populate('subjectId', 'name code')
            .sort({ date: -1 })
            .limit(100)
        : Promise.resolve([]),
      linkedIds.length > 0
        ? Grade.find({ schoolId, studentId: { $in: linkedIds } })
            .populate('studentId', 'fullName classGrade')
            .populate('subjectId', 'name code')
            .sort({ gradedAt: -1 })
            .limit(100)
        : Promise.resolve([]),
      linkedIds.length > 0
        ? FeeInvoice.find({ schoolId, studentId: { $in: linkedIds } })
            .populate('studentId', 'fullName classGrade')
            .sort({ dueDate: 1 })
        : Promise.resolve([]),
      ErpService.listAnnouncements(user),
    ]);

    const totalAtt = attendance.length;
    const presentAtt = attendance.filter((a) => a.status === ATTENDANCE_STATUS.PRESENT || a.status === ATTENDANCE_STATUS.LATE).length;
    const attendanceRate = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : 0;

    const avgGradePct =
      grades.length > 0
        ? Math.round((grades.reduce((acc, g) => acc + (g.score / g.maxScore) * 100, 0) / grades.length) * 10) / 10
        : 0;

    const outstandingFees = invoices
      .filter((inv) => inv.status !== FEE_STATUS.PAID)
      .reduce((sum, inv) => sum + inv.amount, 0);

    return {
      parent,
      children: parent.studentIds || [],
      metrics: {
        linkedStudents: linkedIds.length,
        upcomingSessions: sessions.filter((s) => s.status === SESSION_STATUS.BOOKED).length,
        attendanceRate,
        averageGradePercentage: avgGradePct,
        outstandingFees,
      },
      sessions,
      attendance,
      grades,
      invoices,
      announcements,
    };
  }
}

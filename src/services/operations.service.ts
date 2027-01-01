import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import { FilterQuery, Types } from 'mongoose';
import { TimetableSlot, ITimetableSlot, DayOfWeek } from '../models/timetableSlot.model.js';
import { Attendance } from '../models/attendance.model.js';
import { LeaveRequest, ILeaveRequest } from '../models/leaveRequest.model.js';
import { Resource, IResource } from '../models/resource.model.js';
import { AcademicYear } from '../models/academicYear.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { Subject } from '../models/subject.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { School } from '../models/school.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ATTENDANCE_STATUS, ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import { NotificationService } from './notification.service.js';
import {
  BulkAttendanceInput,
  CreateLeaveRequestInput,
  CreateResourceInput,
  CreateTimetableSlotInput,
  ReviewLeaveRequestInput,
  UpdateTimetableSlotInput,
} from '../schemas/operations.schema.js';

dayjs.extend(utc);
dayjs.extend(timezone);

async function normalizeSchoolDate(dateStr: string, schoolId: Types.ObjectId): Promise<Date> {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) {
    throw AppError.badRequest('Invalid date provided');
  }
  const school = await School.findById(schoolId).select('timezone');
  const tz = school?.timezone || 'Asia/Kolkata';
  return dayjs.tz(parsed, tz).startOf('day').toDate();
}

export class OperationsService {
  // =========================================================================
  // 1. TIMETABLE SLOTS + CONFLICT CHECKS
  // =========================================================================
  private static async assertNoTimetableConflicts(params: {
    schoolId: Types.ObjectId;
    academicYearId: Types.ObjectId;
    classSectionId: Types.ObjectId;
    teacherId: Types.ObjectId;
    substituteTeacherId?: Types.ObjectId | null;
    dayOfWeek: DayOfWeek;
    periodNo: number;
    room: string;
    excludeSlotId?: Types.ObjectId;
  }): Promise<void> {
    const baseFilter: FilterQuery<ITimetableSlot> = {
      schoolId: params.schoolId,
      academicYearId: params.academicYearId,
      dayOfWeek: params.dayOfWeek,
      periodNo: params.periodNo,
      ...(params.excludeSlotId ? { _id: { $ne: params.excludeSlotId } } : {}),
    };

    const existingSlots = await TimetableSlot.find(baseFilter)
      .populate('classSectionId', 'grade section')
      .populate('teacherId', 'fullName')
      .populate('substituteTeacherId', 'fullName');

    const conflicts: string[] = [];

    for (const slot of existingSlots) {
      const secObj = slot.classSectionId as unknown as { _id?: Types.ObjectId; grade?: string; section?: string };
      const secIdStr = secObj?._id?.toString() || slot.classSectionId.toString();
      const secLabel = secObj?.grade ? `${secObj.grade}-${secObj.section}` : secIdStr;

      if (secIdStr === params.classSectionId.toString()) {
        conflicts.push(`Class Section ${secLabel} already has a subject scheduled at ${params.dayOfWeek} Period ${params.periodNo}`);
      }

      const slotTeacherObj = slot.teacherId as unknown as { _id?: Types.ObjectId; fullName?: string };
      const slotTeacherId = slotTeacherObj?._id?.toString() || slot.teacherId.toString();
      const slotSubObj = slot.substituteTeacherId as unknown as { _id?: Types.ObjectId; fullName?: string } | null;
      const slotSubId = slotSubObj?._id?.toString() || slot.substituteTeacherId?.toString() || null;

      if (
        slotTeacherId === params.teacherId.toString() ||
        slotSubId === params.teacherId.toString()
      ) {
        conflicts.push(
          `Teacher ${slotTeacherObj?.fullName || params.teacherId.toString()} is already booked in ${secLabel} at ${params.dayOfWeek} Period ${params.periodNo}`
        );
      }

      if (params.substituteTeacherId) {
        const subStr = params.substituteTeacherId.toString();
        if (slotTeacherId === subStr || slotSubId === subStr) {
          conflicts.push(
            `Substitute teacher ${slotSubObj?.fullName || subStr} is already occupied in ${secLabel} at ${params.dayOfWeek} Period ${params.periodNo}`
          );
        }
      }

      if (params.room && slot.room && slot.room.trim().toLowerCase() === params.room.trim().toLowerCase()) {
        conflicts.push(
          `Room '${params.room}' is already occupied by ${secLabel} at ${params.dayOfWeek} Period ${params.periodNo}`
        );
      }
    }

    if (conflicts.length > 0) {
      throw AppError.conflict(`Timetable conflict detected: ${conflicts.join(' | ')}`);
    }
  }

  static async createTimetableSlot(input: CreateTimetableSlotInput, actor: TokenPayload): Promise<ITimetableSlot> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const activeYear = input.academicYearId
      ? await AcademicYear.findOne({ _id: new Types.ObjectId(input.academicYearId), schoolId })
      : (await AcademicYear.findOne({ schoolId, isActive: true })) ||
        (await AcademicYear.findOne({ schoolId }).sort({ startDate: -1 }));

    if (!activeYear) {
      throw AppError.badRequest('No Academic Year found for this school');
    }

    const [classSection, subject, teacher] = await Promise.all([
      ClassSection.findOne({ _id: new Types.ObjectId(input.classSectionId), schoolId }),
      Subject.findOne({ _id: new Types.ObjectId(input.subjectId), schoolId }),
      Teacher.findOne({ _id: new Types.ObjectId(input.teacherId), schoolId }),
    ]);

    if (!classSection) throw AppError.notFound('Class section not found in your school');
    if (!subject) throw AppError.notFound('Subject not found in your school');
    if (!teacher) throw AppError.notFound('Teacher not found in your school');

    let subTeacherId: Types.ObjectId | null = null;
    if (input.substituteTeacherId) {
      const subTeacher = await Teacher.findOne({
        _id: new Types.ObjectId(input.substituteTeacherId),
        schoolId,
      });
      if (!subTeacher) throw AppError.notFound('Substitute teacher not found in your school');
      subTeacherId = subTeacher._id;
    }

    const normalizedRoom = (input.room || classSection.room || '').trim();

    await OperationsService.assertNoTimetableConflicts({
      schoolId,
      academicYearId: activeYear._id,
      classSectionId: classSection._id,
      teacherId: teacher._id,
      substituteTeacherId: subTeacherId,
      dayOfWeek: input.dayOfWeek,
      periodNo: input.periodNo,
      room: normalizedRoom,
    });

    const slot = await TimetableSlot.create({
      schoolId,
      academicYearId: activeYear._id,
      classSectionId: classSection._id,
      subjectId: subject._id,
      teacherId: teacher._id,
      substituteTeacherId: subTeacherId,
      dayOfWeek: input.dayOfWeek,
      periodNo: input.periodNo,
      startTime: input.startTime,
      endTime: input.endTime,
      room: normalizedRoom,
      createdBy: new Types.ObjectId(actor.userId),
    });

    return TimetableSlot.findById(slot._id)
      .populate('classSectionId', 'grade section room')
      .populate('subjectId', 'name code department')
      .populate('teacherId', 'fullName email specialization')
      .populate('substituteTeacherId', 'fullName email') as Promise<ITimetableSlot>;
  }

  static async updateTimetableSlot(
    id: string,
    input: UpdateTimetableSlotInput,
    actor: TokenPayload
  ): Promise<ITimetableSlot> {
    const schoolId = requireTenantSchoolId(actor);
    const slot = await TimetableSlot.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!slot) {
      throw AppError.notFound('Timetable slot not found in your school');
    }

    const nextSubjectId = input.subjectId ? new Types.ObjectId(input.subjectId) : slot.subjectId;
    const nextTeacherId = input.teacherId ? new Types.ObjectId(input.teacherId) : slot.teacherId;
    const nextSubId =
      input.substituteTeacherId === null
        ? null
        : input.substituteTeacherId
          ? new Types.ObjectId(input.substituteTeacherId)
          : slot.substituteTeacherId || null;
    const nextDay = input.dayOfWeek || slot.dayOfWeek;
    const nextPeriod = input.periodNo ?? slot.periodNo;
    const nextRoom = input.room !== undefined ? input.room.trim() : slot.room;
    const nextStart = input.startTime || slot.startTime;
    const nextEnd = input.endTime || slot.endTime;

    if (nextEnd <= nextStart) {
      throw AppError.badRequest('endTime must be after startTime');
    }

    await OperationsService.assertNoTimetableConflicts({
      schoolId,
      academicYearId: slot.academicYearId,
      classSectionId: slot.classSectionId,
      teacherId: nextTeacherId,
      substituteTeacherId: nextSubId,
      dayOfWeek: nextDay,
      periodNo: nextPeriod,
      room: nextRoom,
      excludeSlotId: slot._id,
    });

    slot.subjectId = nextSubjectId;
    slot.teacherId = nextTeacherId;
    slot.substituteTeacherId = nextSubId;
    slot.dayOfWeek = nextDay;
    slot.periodNo = nextPeriod;
    slot.startTime = nextStart;
    slot.endTime = nextEnd;
    slot.room = nextRoom;
    await slot.save();

    return TimetableSlot.findById(slot._id)
      .populate('classSectionId', 'grade section room')
      .populate('subjectId', 'name code department')
      .populate('teacherId', 'fullName email specialization')
      .populate('substituteTeacherId', 'fullName email') as Promise<ITimetableSlot>;
  }

  static async listTimetableSlots(
    actor: TokenPayload,
    filters: { schoolId?: string; classSectionId?: string; teacherId?: string; dayOfWeek?: string }
  ): Promise<ITimetableSlot[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<ITimetableSlot> = { schoolId };
    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }
    if (filters.teacherId && Types.ObjectId.isValid(filters.teacherId)) {
      const tid = new Types.ObjectId(filters.teacherId);
      query.$or = [{ teacherId: tid }, { substituteTeacherId: tid }];
    }
    if (filters.dayOfWeek) {
      query.dayOfWeek = filters.dayOfWeek as DayOfWeek;
    }

    return TimetableSlot.find(query)
      .populate('classSectionId', 'grade section room')
      .populate('subjectId', 'name code department')
      .populate('teacherId', 'fullName email specialization')
      .populate('substituteTeacherId', 'fullName email')
      .sort({ dayOfWeek: 1, periodNo: 1 });
  }

  static async deleteTimetableSlot(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const deleted = await TimetableSlot.findOneAndDelete({
      _id: new Types.ObjectId(id),
      schoolId,
    });
    if (!deleted) {
      throw AppError.notFound('Timetable slot not found in your school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // 2. BULK ATTENDANCE, STUDENT SUMMARY & SCHOOL DAILY AGGREGATION
  // =========================================================================
  static async markBulkAttendance(input: BulkAttendanceInput, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);
    const normalizedDate = await normalizeSchoolDate(input.date, schoolId);
    const classSectionObjId = new Types.ObjectId(input.classSectionId);

    const classSection = await ClassSection.findOne({ _id: classSectionObjId, schoolId });
    if (!classSection) {
      throw AppError.notFound('ClassSection not found in your school');
    }

    const studentObjectIds = input.records.map((r) => new Types.ObjectId(r.studentId));
    const validStudentCount = await User.countDocuments({
      _id: { $in: studentObjectIds },
      schoolId,
      role: ROLES.STUDENT,
    });

    if (validStudentCount !== new Set(input.records.map((r) => r.studentId)).size) {
      throw AppError.badRequest('One or more studentIds do not belong to this school');
    }

    const subjectObjId = input.subjectId ? new Types.ObjectId(input.subjectId) : null;
    const periodNo = input.periodNo ?? 0;

    const bulkOps = input.records.map((rec) => ({
      updateOne: {
        filter: {
          schoolId,
          studentId: new Types.ObjectId(rec.studentId),
          date: normalizedDate,
          classSectionId: classSectionObjId,
          periodNo,
          subjectId: subjectObjId,
        },
        update: {
          $set: {
            schoolId,
            studentId: new Types.ObjectId(rec.studentId),
            classSectionId: classSectionObjId,
            subjectId: subjectObjId,
            periodNo,
            date: normalizedDate,
            status: rec.status,
            remarks: rec.remarks || '',
            markedBy: new Types.ObjectId(actor.userId),
          },
        },
        upsert: true,
      },
    }));

    await Attendance.bulkWrite(bulkOps);

    return Attendance.find({
      schoolId,
      date: normalizedDate,
      classSectionId: classSectionObjId,
      periodNo,
      subjectId: subjectObjId,
      studentId: { $in: studentObjectIds },
    })
      .populate('studentId', 'fullName email classGrade')
      .populate('classSectionId', 'grade section')
      .populate('subjectId', 'name code');
  }

  static async getStudentAttendanceSummary(studentId: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const studentObjId = new Types.ObjectId(studentId);

    const student = await User.findOne({ _id: studentObjId, schoolId, role: ROLES.STUDENT }).select(
      'fullName email classGrade schoolId'
    );
    if (!student) {
      throw AppError.notFound('Student not found in this school');
    }

    if (actor.role === ROLES.STUDENT && actor.userId !== studentId) {
      throw AppError.forbidden('Students can only inspect their own attendance summary');
    }

    if (actor.role === ROLES.PARENT) {
      const parentDoc = await User.findById(actor.userId).select('studentIds');
      const isChild = Boolean(parentDoc?.studentIds?.some((id) => id.toString() === studentId));
      if (!isChild) {
        throw AppError.forbidden('Parents can only inspect linked children attendance summaries');
      }
    }

    const [aggregated] = await Attendance.aggregate([
      {
        $match: {
          schoolId,
          studentId: studentObjId,
        },
      },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
          ],
          monthly: [
            {
              $group: {
                _id: {
                  month: { $dateToString: { format: '%Y-%m', date: '$date' } },
                  status: '$status',
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { '_id.month': -1 } },
          ],
        },
      },
    ]);

    const statusCounts: Record<string, number> = {
      PRESENT: 0,
      ABSENT: 0,
      LATE: 0,
      EXCUSED: 0,
    };

    const totalsList = (aggregated?.totals || []) as Array<{ _id: string; count: number }>;
    for (const item of totalsList) {
      statusCounts[item._id] = item.count;
    }

    const totalDays =
      statusCounts.PRESENT + statusCounts.ABSENT + statusCounts.LATE + statusCounts.EXCUSED;
    const attendanceRate =
      totalDays > 0
        ? Math.round(((statusCounts.PRESENT + statusCounts.LATE) / totalDays) * 1000) / 10
        : 0;

    return {
      student,
      summary: {
        totalRecords: totalDays,
        present: statusCounts.PRESENT,
        absent: statusCounts.ABSENT,
        late: statusCounts.LATE,
        excused: statusCounts.EXCUSED,
        attendanceRate,
      },
      monthlyBreakdown: aggregated?.monthly || [],
    };
  }

  static async getSchoolDailyAttendance(
    actor: TokenPayload,
    filters: { schoolId?: string; days?: number }
  ) {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const days = Math.min(90, Math.max(1, filters.days || 14));
    const sinceDate = new Date(Date.now() - days * 86400 * 1000);

    const dailySeries = await Attendance.aggregate([
      {
        $match: {
          schoolId,
          date: { $gte: sinceDate },
        },
      },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          },
          total: { $sum: 1 },
          present: {
            $sum: { $cond: [{ $eq: ['$status', ATTENDANCE_STATUS.PRESENT] }, 1, 0] },
          },
          late: {
            $sum: { $cond: [{ $eq: ['$status', ATTENDANCE_STATUS.LATE] }, 1, 0] },
          },
          absent: {
            $sum: { $cond: [{ $eq: ['$status', ATTENDANCE_STATUS.ABSENT] }, 1, 0] },
          },
          excused: {
            $sum: { $cond: [{ $eq: ['$status', ATTENDANCE_STATUS.EXCUSED] }, 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          date: '$_id.day',
          total: 1,
          present: 1,
          late: 1,
          absent: 1,
          excused: 1,
          attendanceRate: {
            $cond: [
              { $gt: ['$total', 0] },
              {
                $round: [
                  { $multiply: [{ $divide: [{ $add: ['$present', '$late'] }, '$total'] }, 100] },
                  1,
                ],
              },
              0,
            ],
          },
        },
      },
      { $sort: { date: 1 } },
    ]);

    return {
      schoolId,
      days,
      dailySeries,
    };
  }

  // =========================================================================
  // 3. LEAVE REQUESTS (Student -> Class Teacher, Teacher -> Principal)
  // =========================================================================
  static async submitLeaveRequest(input: CreateLeaveRequestInput, actor: TokenPayload): Promise<ILeaveRequest> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    if (actor.role !== ROLES.STUDENT && actor.role !== ROLES.TEACHER) {
      throw AppError.forbidden('Only STUDENT or TEACHER accounts can submit leave requests');
    }

    const fromDate = await normalizeSchoolDate(input.fromDate, schoolId);
    const toDate = await normalizeSchoolDate(input.toDate, schoolId);
    if (toDate < fromDate) {
      throw AppError.badRequest('toDate must be on or after fromDate');
    }

    let resolvedSectionId: Types.ObjectId | null = input.classSectionId
      ? new Types.ObjectId(input.classSectionId)
      : null;
    let approverId: Types.ObjectId | null = null;
    const approverRole = actor.role === ROLES.STUDENT ? 'TEACHER' : 'PRINCIPAL';

    if (actor.role === ROLES.STUDENT) {
      if (!resolvedSectionId) {
        const enrollment = await Enrollment.findOne({
          schoolId,
          studentId: new Types.ObjectId(actor.userId),
          status: 'ACTIVE',
        })
          .sort({ createdAt: -1 })
          .select('classSectionId');
        if (enrollment) {
          resolvedSectionId = enrollment.classSectionId;
        }
      }

      if (resolvedSectionId) {
        const sectionDoc = await ClassSection.findOne({ _id: resolvedSectionId, schoolId }).select(
          'classTeacherId'
        );
        if (sectionDoc?.classTeacherId) {
          const teacherUser = await User.findOne({
            schoolId,
            teacherId: sectionDoc.classTeacherId,
            role: ROLES.TEACHER,
          }).select('_id');
          if (teacherUser) {
            approverId = teacherUser._id;
          }
        }
      }
    } else {
      const schoolDoc = await School.findById(schoolId).select('principalId');
      if (schoolDoc?.principalId) {
        approverId = schoolDoc.principalId;
      } else {
        const principalUser = await User.findOne({ schoolId, role: ROLES.PRINCIPAL }).select('_id');
        if (principalUser) approverId = principalUser._id;
      }
    }

    const leave = await LeaveRequest.create({
      schoolId,
      applicantId: new Types.ObjectId(actor.userId),
      applicantRole: actor.role,
      classSectionId: resolvedSectionId,
      approverId,
      approverRole,
      fromDate,
      toDate,
      reason: input.reason.trim(),
      status: 'PENDING',
      markAbsentOnApproval: input.markAbsentOnApproval ?? true,
    });

    if (approverId) {
      await NotificationService.createNotification({
        schoolId,
        recipientId: approverId,
        senderId: actor.userId,
        senderName: `${actor.fullName} (${actor.role})`,
        senderRole: actor.role,
        title: `New Leave Request from ${actor.fullName}`,
        message: `${actor.role} leave (${fromDate.toISOString().split('T')[0]} to ${toDate.toISOString().split('T')[0]}): ${input.reason}`,
        type: 'LEAVE_UPDATE',
        targetTab: 'leaves',
        metadata: { leaveId: leave._id.toString() },
      });
    }

    return LeaveRequest.findById(leave._id)
      .populate('applicantId', 'fullName email role classGrade')
      .populate('approverId', 'fullName email role')
      .populate('classSectionId', 'grade section') as Promise<ILeaveRequest>;
  }

  static async listLeaveRequests(
    actor: TokenPayload,
    filters: { schoolId?: string; status?: string }
  ): Promise<ILeaveRequest[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<ILeaveRequest> = { schoolId };

    if (filters.status) {
      query.status = filters.status as ILeaveRequest['status'];
    }

    if (actor.role === ROLES.STUDENT) {
      query.applicantId = new Types.ObjectId(actor.userId);
    } else if (actor.role === ROLES.TEACHER) {
      query.$or = [
        { applicantId: new Types.ObjectId(actor.userId) },
        { approverRole: 'TEACHER', approverId: new Types.ObjectId(actor.userId) },
        { approverRole: 'TEACHER', approverId: null },
      ];
    }

    return LeaveRequest.find(query)
      .populate('applicantId', 'fullName email role classGrade')
      .populate('approverId', 'fullName email role')
      .populate('reviewedBy', 'fullName email role')
      .populate('classSectionId', 'grade section')
      .sort({ createdAt: -1 })
      .limit(100);
  }

  static async reviewLeaveRequest(
    leaveId: string,
    input: ReviewLeaveRequestInput,
    actor: TokenPayload
  ): Promise<ILeaveRequest> {
    const schoolId = requireTenantSchoolId(actor);
    const leave = await LeaveRequest.findOne({ _id: new Types.ObjectId(leaveId), schoolId });
    if (!leave) {
      throw AppError.notFound('Leave request not found in your school');
    }

    if (leave.status !== 'PENDING') {
      throw AppError.badRequest(`Leave request has already been ${leave.status.toLowerCase()}`);
    }

    if (leave.applicantId.toString() === actor.userId) {
      throw AppError.forbidden('You cannot approve or reject your own leave request');
    }

    if (leave.approverRole === 'PRINCIPAL') {
      if (actor.role !== ROLES.PRINCIPAL && actor.role !== ROLES.SUPER_ADMIN) {
        throw AppError.forbidden('Teacher leave requests must be reviewed by the Principal');
      }
    } else if (
      actor.role !== ROLES.TEACHER &&
      actor.role !== ROLES.PRINCIPAL &&
      actor.role !== ROLES.ADMIN &&
      actor.role !== ROLES.SUPER_ADMIN
    ) {
      throw AppError.forbidden('Student leave requests must be reviewed by a class Teacher or Principal');
    }

    leave.status = input.status;
    leave.reviewComment = input.reviewComment || '';
    leave.reviewedBy = new Types.ObjectId(actor.userId);
    leave.reviewedAt = new Date();
    if (input.markAbsentOnApproval !== undefined) {
      leave.markAbsentOnApproval = input.markAbsentOnApproval;
    }
    await leave.save();

    if (
      leave.status === 'APPROVED' &&
      leave.applicantRole === 'STUDENT' &&
      leave.markAbsentOnApproval
    ) {
      const bulkOps: Array<Record<string, unknown>> = [];
      const cur = new Date(leave.fromDate);
      const end = new Date(leave.toDate);
      while (cur <= end) {
        const dayDate = new Date(cur);
        bulkOps.push({
          updateOne: {
            filter: {
              schoolId,
              studentId: leave.applicantId,
              date: dayDate,
              classSectionId: leave.classSectionId ?? null,
              periodNo: 0,
              subjectId: null,
            },
            update: {
              $set: {
                schoolId,
                studentId: leave.applicantId,
                classSectionId: leave.classSectionId ?? null,
                subjectId: null,
                periodNo: 0,
                date: dayDate,
                status: ATTENDANCE_STATUS.ABSENT,
                remarks: `Approved Leave: ${leave.reason}`,
                markedBy: new Types.ObjectId(actor.userId),
              },
            },
            upsert: true,
          },
        });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      if (bulkOps.length > 0) {
        await Attendance.bulkWrite(bulkOps as Parameters<typeof Attendance.bulkWrite>[0]);
      }
    }

    await NotificationService.createNotification({
      schoolId,
      recipientId: leave.applicantId,
      senderId: actor.userId,
      senderName: `${actor.fullName} (${actor.role})`,
      senderRole: actor.role,
      title: `Leave Request ${leave.status}`,
      message: `Your leave request (${leave.fromDate.toISOString().split('T')[0]} – ${leave.toDate.toISOString().split('T')[0]}) was ${leave.status.toLowerCase()}.${leave.reviewComment ? ` Note: ${leave.reviewComment}` : ''}`,
      type: 'LEAVE_UPDATE',
      targetTab: 'leaves',
      metadata: { leaveId: leave._id.toString(), status: leave.status },
    });

    return LeaveRequest.findById(leave._id)
      .populate('applicantId', 'fullName email role classGrade')
      .populate('approverId', 'fullName email role')
      .populate('reviewedBy', 'fullName email role')
      .populate('classSectionId', 'grade section') as Promise<ILeaveRequest>;
  }

  // =========================================================================
  // 4. DECOUPLED RESOURCES COLLECTION
  // =========================================================================
  static async createResource(input: CreateResourceInput, actor: TokenPayload): Promise<IResource> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    if (input.objectKey && !input.objectKey.startsWith(`schools/${schoolId.toString()}/`)) {
      throw AppError.forbidden('Tenant isolation error: objectKey does not belong to your school');
    }

    return Resource.create({
      schoolId,
      classSectionId: input.classSectionId ? new Types.ObjectId(input.classSectionId) : null,
      subjectId: input.subjectId ? new Types.ObjectId(input.subjectId) : null,
      sessionId: input.sessionId ? new Types.ObjectId(input.sessionId) : null,
      resourceType: input.resourceType,
      title: input.title.trim(),
      description: input.description?.trim() || '',
      content: input.content || '',
      objectKey: input.objectKey || null,
      externalUrl: input.externalUrl?.trim() || '',
      mimeType: input.mimeType || '',
      fileSizeBytes: input.fileSizeBytes || 0,
      duration: input.duration || '',
      uploadedBy: new Types.ObjectId(actor.userId),
      authorName: actor.fullName,
    });
  }

  static async listResources(
    actor: TokenPayload,
    filters: { schoolId?: string; classSectionId?: string; subjectId?: string; sessionId?: string }
  ): Promise<IResource[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IResource> = { schoolId };
    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }
    if (filters.subjectId && Types.ObjectId.isValid(filters.subjectId)) {
      query.subjectId = new Types.ObjectId(filters.subjectId);
    }
    if (filters.sessionId && Types.ObjectId.isValid(filters.sessionId)) {
      query.sessionId = new Types.ObjectId(filters.sessionId);
    }

    return Resource.find(query)
      .populate('classSectionId', 'grade section')
      .populate('subjectId', 'name code')
      .sort({ createdAt: -1 })
      .limit(100);
  }

  static async deleteResource(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const deleted = await Resource.findOneAndDelete({
      _id: new Types.ObjectId(id),
      schoolId,
    });
    if (!deleted) {
      throw AppError.notFound('Resource not found in your school');
    }
    return { deletedId: id };
  }
}

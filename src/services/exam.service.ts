import { FilterQuery, Types } from 'mongoose';
import { Exam, IExam } from '../models/exam.model.js';
import { ExamResult, IExamResult } from '../models/examResult.model.js';
import { ReportCard, IReportCard } from '../models/reportCard.model.js';
import { AcademicYear } from '../models/academicYear.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { Subject } from '../models/subject.model.js';
import { School } from '../models/school.model.js';
import { Attendance } from '../models/attendance.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ATTENDANCE_STATUS, ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import { NotificationService } from './notification.service.js';
import { PdfService } from './pdf.service.js';
import {
  BulkExamMarksInput,
  CreateExamInput,
  ReviewExamWorkflowInput,
} from '../schemas/phase34.schema.js';

export function computePercentageAndGrade(
  marksObtained: number,
  maxMarks: number
): { percentage: number; letterGrade: string } {
  if (maxMarks <= 0) {
    throw AppError.badRequest('maxMarks must be positive');
  }
  if (marksObtained < 0 || marksObtained > maxMarks) {
    throw AppError.badRequest(`marksObtained (${marksObtained}) must be between 0 and ${maxMarks}`);
  }
  const percentage = Math.round((marksObtained / maxMarks) * 1000) / 10;
  let letterGrade = 'F';
  if (percentage >= 90) letterGrade = 'A+';
  else if (percentage >= 80) letterGrade = 'A';
  else if (percentage >= 70) letterGrade = 'B+';
  else if (percentage >= 60) letterGrade = 'B';
  else if (percentage >= 50) letterGrade = 'C';
  else if (percentage >= 40) letterGrade = 'D';
  return { percentage, letterGrade };
}

export class ExamService {
  static async createExam(input: CreateExamInput, actor: TokenPayload): Promise<IExam> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const academicYear = input.academicYearId
      ? await AcademicYear.findOne({ _id: new Types.ObjectId(input.academicYearId), schoolId })
      : (await AcademicYear.findOne({ schoolId, isActive: true })) ||
        (await AcademicYear.findOne({ schoolId }).sort({ startDate: -1 }));

    if (!academicYear) throw AppError.badRequest('No Academic Year configured for this school');

    const classSection = await ClassSection.findOne({
      _id: new Types.ObjectId(input.classSectionId),
      schoolId,
    });
    if (!classSection) throw AppError.notFound('Class section not found in your school');

    const exists = await Exam.findOne({
      schoolId,
      academicYearId: academicYear._id,
      classSectionId: classSection._id,
      name: input.name.trim(),
    });
    if (exists) {
      throw AppError.conflict(`Exam '${input.name}' already exists for this section and academic year`);
    }

    const created = await Exam.create({
      schoolId,
      academicYearId: academicYear._id,
      classSectionId: classSection._id,
      name: input.name.trim(),
      term: input.term.trim(),
      examDate: new Date(input.examDate),
      createdBy: new Types.ObjectId(actor.userId),
    });

    return Exam.findById(created._id)
      .populate('academicYearId', 'label isActive')
      .populate('classSectionId', 'grade section') as Promise<IExam>;
  }

  static async listExams(
    actor: TokenPayload,
    filters: { schoolId?: string; classSectionId?: string }
  ): Promise<IExam[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IExam> = { schoolId };
    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }

    return Exam.find(query)
      .populate('academicYearId', 'label isActive')
      .populate('classSectionId', 'grade section')
      .sort({ examDate: -1 });
  }

  /**
   * Bulk upsert DRAFT marks for (examId, subjectId).
   * Enforces strict state machine lock: once APPROVED or PUBLISHED, marks cannot be edited.
   */
  static async bulkUpsertMarks(
    examId: string,
    input: BulkExamMarksInput,
    actor: TokenPayload
  ): Promise<IExamResult[]> {
    const schoolId = requireTenantSchoolId(actor);
    const exam = await Exam.findOne({ _id: new Types.ObjectId(examId), schoolId });
    if (!exam) throw AppError.notFound('Exam not found in your school');

    const subject = await Subject.findOne({ _id: new Types.ObjectId(input.subjectId), schoolId });
    if (!subject) throw AppError.notFound('Subject not found in your school');

    const studentObjectIds = input.records.map((r) => new Types.ObjectId(r.studentId));
    const existingLocked = await ExamResult.findOne({
      schoolId,
      examId: exam._id,
      subjectId: subject._id,
      studentId: { $in: studentObjectIds },
      workflowStatus: { $in: ['APPROVED', 'PUBLISHED'] },
    });

    if (existingLocked) {
      throw AppError.forbidden(
        `Workflow lock active: Marks for '${subject.name}' are already ${existingLocked.workflowStatus} and cannot be edited.`
      );
    }

    const bulkOps = input.records.map((rec) => {
      const { percentage, letterGrade } = computePercentageAndGrade(rec.marksObtained, input.maxMarks);
      return {
        updateOne: {
          filter: {
            schoolId,
            examId: exam._id,
            subjectId: subject._id,
            studentId: new Types.ObjectId(rec.studentId),
          },
          update: {
            $set: {
              schoolId,
              examId: exam._id,
              classSectionId: exam.classSectionId,
              subjectId: subject._id,
              studentId: new Types.ObjectId(rec.studentId),
              marksObtained: rec.marksObtained,
              maxMarks: input.maxMarks,
              percentage,
              letterGrade,
              remarks: rec.remarks || '',
              workflowStatus: 'DRAFT' as const,
              enteredBy: new Types.ObjectId(actor.userId),
            },
          },
          upsert: true,
        },
      };
    });

    await ExamResult.bulkWrite(bulkOps);

    return ExamResult.find({
      schoolId,
      examId: exam._id,
      subjectId: subject._id,
      studentId: { $in: studentObjectIds },
    })
      .populate('studentId', 'fullName email classGrade')
      .populate('subjectId', 'name code');
  }

  /**
   * Transition DRAFT -> SUBMITTED for Principal sign-off
   */
  static async submitMarksForApproval(examId: string, subjectId: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const exam = await Exam.findOne({ _id: new Types.ObjectId(examId), schoolId });
    if (!exam) throw AppError.notFound('Exam not found in your school');

    const locked = await ExamResult.findOne({
      schoolId,
      examId: exam._id,
      subjectId: new Types.ObjectId(subjectId),
      workflowStatus: { $in: ['APPROVED', 'PUBLISHED'] },
    });
    if (locked) {
      throw AppError.forbidden(`Marks are already ${locked.workflowStatus} and locked`);
    }

    const res = await ExamResult.updateMany(
      {
        schoolId,
        examId: exam._id,
        subjectId: new Types.ObjectId(subjectId),
        workflowStatus: 'DRAFT',
      },
      {
        $set: {
          workflowStatus: 'SUBMITTED',
          submittedAt: new Date(),
        },
      }
    );

    if (res.matchedCount === 0) {
      throw AppError.badRequest('No DRAFT marks found to submit for this exam and subject');
    }

    const school = await School.findById(schoolId).select('principalId');
    if (school?.principalId) {
      void NotificationService.createNotification({
        schoolId,
        recipientId: school.principalId,
        senderId: actor.userId,
        senderName: `${actor.fullName} (${actor.role})`,
        senderRole: actor.role,
        title: `Exam Marks Submitted for Sign-Off (${exam.name})`,
        message: `${res.modifiedCount} student mark record(s) submitted by ${actor.fullName} awaiting Principal approval.`,
        type: 'ADMIN_UPDATE',
        targetTab: 'exams',
      });
    }

    return { submittedCount: res.modifiedCount };
  }

  /**
   * Principal workflow transition + MongoDB aggregation computing ReportCards & Class Ranks.
   */
  static async reviewAndPublishExam(
    examId: string,
    input: ReviewExamWorkflowInput,
    actor: TokenPayload
  ) {
    const schoolId = requireTenantSchoolId(actor);
    const exam = await Exam.findOne({ _id: new Types.ObjectId(examId), schoolId });
    if (!exam) throw AppError.notFound('Exam not found in your school');

    const scopeFilter: FilterQuery<IExamResult> = {
      schoolId,
      examId: exam._id,
      ...(input.subjectId ? { subjectId: new Types.ObjectId(input.subjectId) } : {}),
    };

    if (input.action === 'RETURN_DRAFT') {
      const hasPublished = await ExamResult.exists({ ...scopeFilter, workflowStatus: 'PUBLISHED' });
      if (hasPublished) {
        throw AppError.forbidden('Published exam results cannot be reverted to DRAFT');
      }
      const res = await ExamResult.updateMany(
        { ...scopeFilter, workflowStatus: 'SUBMITTED' },
        { $set: { workflowStatus: 'DRAFT', submittedAt: null } }
      );
      return { action: input.action, updatedCount: res.modifiedCount, reportCards: [] };
    }

    if (input.action === 'APPROVE') {
      const res = await ExamResult.updateMany(
        { ...scopeFilter, workflowStatus: 'SUBMITTED' },
        {
          $set: {
            workflowStatus: 'APPROVED',
            approvedBy: new Types.ObjectId(actor.userId),
            approvedAt: new Date(),
          },
        }
      );
      if (res.matchedCount === 0) {
        throw AppError.badRequest('No SUBMITTED exam results found to approve');
      }
      const cards = await ExamService.computeAndUpsertReportCards(
        exam,
        schoolId,
        'APPROVED',
        input.principalRemarks || '',
        actor.userId
      );
      return { action: input.action, updatedCount: res.modifiedCount, reportCards: cards };
    }

    // PUBLISH: must come from APPROVED
    const approveCount = await ExamResult.countDocuments({ ...scopeFilter, workflowStatus: 'APPROVED' });
    if (approveCount === 0) {
      throw AppError.badRequest('No APPROVED exam results found to publish. Approve submitted marks first.');
    }

    const publishedAt = new Date();
    const res = await ExamResult.updateMany(
      { ...scopeFilter, workflowStatus: 'APPROVED' },
      { $set: { workflowStatus: 'PUBLISHED', publishedAt } }
    );

    const cards = await ExamService.computeAndUpsertReportCards(
      exam,
      schoolId,
      'PUBLISHED',
      input.principalRemarks || '',
      actor.userId,
      publishedAt
    );

    for (const card of cards) {
      void NotificationService.createNotification({
        schoolId,
        recipientId: card.studentId,
        senderId: actor.userId,
        senderName: `${actor.fullName} (${actor.role})`,
        senderRole: actor.role,
        title: `Report Card Published: ${exam.name}`,
        message: `Overall Score: ${card.overallPercentage}% (Grade ${card.overallGrade}, Class Rank #${card.classRank}).`,
        type: 'ACADEMIC_RESOURCE',
        targetTab: 'report-cards',
      });
    }

    return { action: input.action, updatedCount: res.modifiedCount, reportCards: cards };
  }

  private static async computeAndUpsertReportCards(
    exam: IExam,
    schoolId: Types.ObjectId,
    workflowStatus: 'APPROVED' | 'PUBLISHED',
    principalRemarks: string,
    actorUserId: string,
    publishedAt?: Date
  ): Promise<IReportCard[]> {
    const aggregatedStudents = await ExamResult.aggregate<{
      _id: Types.ObjectId;
      totalMarksObtained: number;
      totalMaxMarks: number;
      overallPercentage: number;
      subjects: Array<{
        subjectId: Types.ObjectId;
        subjectName: string;
        subjectCode: string;
        marksObtained: number;
        maxMarks: number;
        percentage: number;
        letterGrade: string;
        remarks: string;
      }>;
    }>([
      {
        $match: {
          schoolId,
          examId: exam._id,
          workflowStatus: { $in: ['APPROVED', 'PUBLISHED'] },
        },
      },
      {
        $lookup: {
          from: 'subjects',
          localField: 'subjectId',
          foreignField: '_id',
          as: 'subject',
        },
      },
      { $unwind: '$subject' },
      {
        $group: {
          _id: '$studentId',
          totalMarksObtained: { $sum: '$marksObtained' },
          totalMaxMarks: { $sum: '$maxMarks' },
          subjects: {
            $push: {
              subjectId: '$subjectId',
              subjectName: '$subject.name',
              subjectCode: '$subject.code',
              marksObtained: '$marksObtained',
              maxMarks: '$maxMarks',
              percentage: '$percentage',
              letterGrade: '$letterGrade',
              remarks: '$remarks',
            },
          },
        },
      },
      {
        $addFields: {
          overallPercentage: {
            $cond: [
              { $gt: ['$totalMaxMarks', 0] },
              {
                $round: [
                  { $multiply: [{ $divide: ['$totalMarksObtained', '$totalMaxMarks'] }, 100] },
                  1,
                ],
              },
              0,
            ],
          },
        },
      },
      { $sort: { overallPercentage: -1, totalMarksObtained: -1 } },
    ]);

    const upsertedCards: IReportCard[] = [];
    let currentRank = 0;
    let lastPct = -1;

    for (let idx = 0; idx < aggregatedStudents.length; idx += 1) {
      const item = aggregatedStudents[idx];
      if (item.overallPercentage !== lastPct) {
        currentRank = idx + 1;
        lastPct = item.overallPercentage;
      }

      const { letterGrade: overallGrade } = computePercentageAndGrade(
        item.totalMarksObtained,
        Math.max(1, item.totalMaxMarks)
      );

      const attRows = await Attendance.aggregate<{ _id: string; count: number }>([
        { $match: { schoolId, studentId: item._id } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]);

      const counts: Record<string, number> = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
      for (const row of attRows) counts[row._id] = row.count;
      const totalRecords = counts.PRESENT + counts.ABSENT + counts.LATE + counts.EXCUSED;
      const attendanceRate =
        totalRecords > 0
          ? Math.round(((counts.PRESENT + counts.LATE) / totalRecords) * 1000) / 10
          : 0;

      const card = await ReportCard.findOneAndUpdate(
        { schoolId, examId: exam._id, studentId: item._id },
        {
          $set: {
            schoolId,
            academicYearId: exam.academicYearId,
            examId: exam._id,
            classSectionId: exam.classSectionId,
            studentId: item._id,
            subjects: item.subjects,
            totalMarksObtained: item.totalMarksObtained,
            totalMaxMarks: item.totalMaxMarks,
            overallPercentage: item.overallPercentage,
            overallGrade,
            classRank: currentRank,
            attendanceSummary: {
              totalRecords,
              present: counts[ATTENDANCE_STATUS.PRESENT],
              absent: counts[ATTENDANCE_STATUS.ABSENT],
              late: counts[ATTENDANCE_STATUS.LATE],
              excused: counts[ATTENDANCE_STATUS.EXCUSED],
              attendanceRate,
            },
            workflowStatus,
            principalRemarks,
            generatedBy: new Types.ObjectId(actorUserId),
            ...(publishedAt ? { publishedAt } : {}),
          },
        },
        { upsert: true, new: true }
      );
      if (card) upsertedCards.push(card);
    }

    return upsertedCards;
  }

  static async listExamResults(
    actor: TokenPayload,
    filters: { schoolId?: string; examId?: string; subjectId?: string; workflowStatus?: string }
  ): Promise<IExamResult[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IExamResult> = { schoolId };
    if (filters.examId && Types.ObjectId.isValid(filters.examId)) {
      query.examId = new Types.ObjectId(filters.examId);
    }
    if (filters.subjectId && Types.ObjectId.isValid(filters.subjectId)) {
      query.subjectId = new Types.ObjectId(filters.subjectId);
    }
    if (filters.workflowStatus) {
      query.workflowStatus = filters.workflowStatus as IExamResult['workflowStatus'];
    }

    if (actor.role === ROLES.STUDENT) {
      query.studentId = new Types.ObjectId(actor.userId);
      query.workflowStatus = 'PUBLISHED';
    } else if (actor.role === ROLES.PARENT) {
      const p = await User.findById(actor.userId).select('studentIds');
      query.studentId = { $in: p?.studentIds || [] };
      query.workflowStatus = 'PUBLISHED';
    }

    return ExamResult.find(query)
      .populate('examId', 'name term examDate')
      .populate('subjectId', 'name code')
      .populate('classSectionId', 'grade section')
      .populate('studentId', 'fullName email classGrade')
      .sort({ createdAt: -1 });
  }

  static async listReportCards(
    actor: TokenPayload,
    filters: { schoolId?: string; examId?: string; studentId?: string }
  ): Promise<IReportCard[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IReportCard> = { schoolId };

    if (filters.examId && Types.ObjectId.isValid(filters.examId)) {
      query.examId = new Types.ObjectId(filters.examId);
    }

    if (actor.role === ROLES.STUDENT) {
      query.studentId = new Types.ObjectId(actor.userId);
      query.workflowStatus = 'PUBLISHED';
    } else if (actor.role === ROLES.PARENT) {
      const p = await User.findById(actor.userId).select('studentIds');
      const allowedIds = (p?.studentIds || []).map((id) => id.toString());
      if (filters.studentId && !allowedIds.includes(filters.studentId)) {
        throw AppError.forbidden('Student is not linked to this parent account');
      }
      query.studentId = filters.studentId
        ? new Types.ObjectId(filters.studentId)
        : { $in: p?.studentIds || [] };
      query.workflowStatus = 'PUBLISHED';
    } else if (filters.studentId && Types.ObjectId.isValid(filters.studentId)) {
      query.studentId = new Types.ObjectId(filters.studentId);
    }

    return ReportCard.find(query)
      .populate('examId', 'name term examDate')
      .populate('academicYearId', 'label')
      .populate('classSectionId', 'grade section')
      .populate('studentId', 'fullName email classGrade')
      .sort({ publishedAt: -1, classRank: 1 });
  }

  static async generateReportCardPdfBuffer(reportCardId: string, actor: TokenPayload): Promise<Buffer> {
    const schoolId = requireTenantSchoolId(actor);
    const card = await ReportCard.findOne({
      _id: new Types.ObjectId(reportCardId),
      schoolId,
    })
      .populate('examId', 'name term')
      .populate('academicYearId', 'label')
      .populate('classSectionId', 'grade section')
      .populate('studentId', 'fullName email classGrade');

    if (!card) {
      throw AppError.notFound('Report card not found in your school');
    }

    const stuObj = card.studentId as unknown as {
      _id: Types.ObjectId;
      fullName: string;
      email: string;
      classGrade?: string;
    };

    if (actor.role === ROLES.STUDENT && stuObj._id.toString() !== actor.userId) {
      throw AppError.forbidden('Students can only download their own report card');
    }

    if (actor.role === ROLES.PARENT) {
      const p = await User.findById(actor.userId).select('studentIds');
      const isChild = Boolean(p?.studentIds?.some((id) => id.toString() === stuObj._id.toString()));
      if (!isChild) {
        throw AppError.forbidden('Parent is not linked to this student');
      }
    }

    if (
      (actor.role === ROLES.STUDENT || actor.role === ROLES.PARENT) &&
      card.workflowStatus !== 'PUBLISHED'
    ) {
      throw AppError.forbidden('Report card is not published yet');
    }

    const school = await School.findById(schoolId);
    const examObj = card.examId as unknown as { name: string; term: string };
    const yearObj = card.academicYearId as unknown as { label: string };
    const secObj = card.classSectionId as unknown as { grade: string; section: string };

    return PdfService.generateReportCardPdf({
      schoolName: school?.name || 'Mentora School',
      schoolBoard: school?.board || 'CBSE',
      schoolAddress: school?.address || '',
      schoolCode: school?.code || 'MENTORA',
      studentName: stuObj.fullName,
      studentEmail: stuObj.email,
      classGrade: secObj ? `${secObj.grade}-${secObj.section}` : stuObj.classGrade || '',
      academicYearLabel: yearObj?.label || '2026-2027',
      examName: examObj?.name || 'Examination',
      term: examObj?.term || 'Term 1',
      classRank: card.classRank,
      overallPercentage: card.overallPercentage,
      overallGrade: card.overallGrade,
      totalMarksObtained: card.totalMarksObtained,
      totalMaxMarks: card.totalMaxMarks,
      attendanceSummary: card.attendanceSummary,
      subjects: card.subjects,
      principalRemarks: card.principalRemarks,
      publishedAt: card.publishedAt || null,
    });
  }
}

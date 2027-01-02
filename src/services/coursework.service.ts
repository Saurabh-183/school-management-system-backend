import { FilterQuery, Types } from 'mongoose';
import { Assignment, IAssignment } from '../models/assignment.model.js';
import { Submission, ISubmission } from '../models/submission.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { Subject } from '../models/subject.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import { NotificationService } from './notification.service.js';
import {
  CreateAssignmentInput,
  GradeSubmissionInput,
  SubmitAssignmentInput,
} from '../schemas/phase34.schema.js';

export class CourseworkService {
  static async createAssignment(input: CreateAssignmentInput, actor: TokenPayload): Promise<IAssignment> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const [classSection, subject] = await Promise.all([
      ClassSection.findOne({ _id: new Types.ObjectId(input.classSectionId), schoolId }),
      Subject.findOne({ _id: new Types.ObjectId(input.subjectId), schoolId }),
    ]);

    if (!classSection) throw AppError.notFound('Class section not found in your school');
    if (!subject) throw AppError.notFound('Subject not found in your school');

    const resolvedTeacherId =
      input.teacherId || actor.teacherId || classSection.classTeacherId?.toString();
    if (!resolvedTeacherId) {
      throw AppError.badRequest('teacherId is required when creating an assignment');
    }

    const teacher = await Teacher.findOne({ _id: new Types.ObjectId(resolvedTeacherId), schoolId });
    if (!teacher) throw AppError.notFound('Teacher not found in your school');

    if (input.attachmentKey && !input.attachmentKey.startsWith(`schools/${schoolId.toString()}/`)) {
      throw AppError.forbidden('Tenant isolation error: attachmentKey belongs to another school');
    }

    const dueDate = new Date(input.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      throw AppError.badRequest('Invalid assignment dueDate');
    }

    const created = await Assignment.create({
      schoolId,
      classSectionId: classSection._id,
      subjectId: subject._id,
      teacherId: teacher._id,
      title: input.title.trim(),
      description: input.description.trim(),
      dueDate,
      maxMarks: input.maxMarks,
      attachmentKey: input.attachmentKey || null,
      allowLateSubmission: input.allowLateSubmission,
      createdBy: new Types.ObjectId(actor.userId),
    });

    const enrollments = await Enrollment.find({
      schoolId,
      classSectionId: classSection._id,
      status: 'ACTIVE',
    }).select('studentId');

    for (const enr of enrollments) {
      void NotificationService.createNotification({
        schoolId,
        recipientId: enr.studentId,
        senderId: actor.userId,
        senderName: `${actor.fullName} (${actor.role})`,
        senderRole: actor.role,
        title: `New Assignment: ${created.title}`,
        message: `${subject.name} assignment due on ${dueDate.toISOString().split('T')[0]}.`,
        type: 'ACADEMIC_RESOURCE',
        targetTab: 'assignments',
      });
    }

    return Assignment.findById(created._id)
      .populate('classSectionId', 'grade section')
      .populate('subjectId', 'name code')
      .populate('teacherId', 'fullName email') as Promise<IAssignment>;
  }

  static async listAssignments(
    actor: TokenPayload,
    filters: { schoolId?: string; classSectionId?: string; subjectId?: string }
  ): Promise<IAssignment[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IAssignment> = { schoolId };

    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }
    if (filters.subjectId && Types.ObjectId.isValid(filters.subjectId)) {
      query.subjectId = new Types.ObjectId(filters.subjectId);
    }

    if (actor.role === ROLES.STUDENT) {
      const enr = await Enrollment.find({
        schoolId,
        studentId: new Types.ObjectId(actor.userId),
        status: 'ACTIVE',
      }).select('classSectionId');
      if (enr.length > 0 && !filters.classSectionId) {
        query.classSectionId = { $in: enr.map((e) => e.classSectionId) };
      }
    }

    return Assignment.find(query)
      .populate('classSectionId', 'grade section')
      .populate('subjectId', 'name code')
      .populate('teacherId', 'fullName email')
      .sort({ dueDate: 1, createdAt: -1 });
  }

  static async submitAssignment(
    assignmentId: string,
    input: SubmitAssignmentInput,
    actor: TokenPayload
  ): Promise<ISubmission> {
    const schoolId = requireTenantSchoolId(actor);
    const assignment = await Assignment.findOne({
      _id: new Types.ObjectId(assignmentId),
      schoolId,
    });
    if (!assignment) {
      throw AppError.notFound('Assignment not found in your school');
    }

    if (!input.objectKey.startsWith(`schools/${schoolId.toString()}/`)) {
      throw AppError.forbidden('Tenant isolation error: objectKey does not belong to your school');
    }

    const submittedAt = new Date();
    const isLate = submittedAt.getTime() > assignment.dueDate.getTime();
    if (isLate && !assignment.allowLateSubmission) {
      throw AppError.forbidden('Assignment deadline has passed and late submissions are disabled');
    }

    const existing = await Submission.findOne({
      schoolId,
      assignmentId: assignment._id,
      studentId: new Types.ObjectId(actor.userId),
    });

    if (existing && existing.status === 'GRADED') {
      throw AppError.forbidden('Cannot re-submit an assignment that has already been graded');
    }

    const updated = await Submission.findOneAndUpdate(
      {
        schoolId,
        assignmentId: assignment._id,
        studentId: new Types.ObjectId(actor.userId),
      },
      {
        $set: {
          schoolId,
          assignmentId: assignment._id,
          studentId: new Types.ObjectId(actor.userId),
          objectKey: input.objectKey,
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
          notes: input.notes,
          submittedAt,
          isLate,
          status: isLate ? 'LATE' : 'SUBMITTED',
        },
      },
      { upsert: true, new: true }
    )
      .populate('studentId', 'fullName email classGrade')
      .populate('assignmentId', 'title dueDate maxMarks');

    if (!updated) {
      throw AppError.internal('Failed to save assignment submission');
    }
    return updated;
  }

  static async listSubmissions(assignmentId: string, actor: TokenPayload): Promise<ISubmission[]> {
    const schoolId = requireTenantSchoolId(actor);
    const assignment = await Assignment.findOne({
      _id: new Types.ObjectId(assignmentId),
      schoolId,
    });
    if (!assignment) {
      throw AppError.notFound('Assignment not found in your school');
    }

    const query: FilterQuery<ISubmission> = {
      schoolId,
      assignmentId: assignment._id,
    };

    if (actor.role === ROLES.STUDENT) {
      query.studentId = new Types.ObjectId(actor.userId);
    } else if (actor.role === ROLES.PARENT) {
      const parentDoc = await User.findById(actor.userId).select('studentIds');
      query.studentId = { $in: parentDoc?.studentIds || [] };
    }

    return Submission.find(query)
      .populate('studentId', 'fullName email classGrade')
      .populate('assignmentId', 'title dueDate maxMarks')
      .sort({ submittedAt: -1 });
  }

  static async gradeSubmission(
    submissionId: string,
    input: GradeSubmissionInput,
    actor: TokenPayload
  ): Promise<ISubmission> {
    const schoolId = requireTenantSchoolId(actor);
    const submission = await Submission.findOne({
      _id: new Types.ObjectId(submissionId),
      schoolId,
    });
    if (!submission) {
      throw AppError.notFound('Submission not found in your school');
    }

    const assignment = await Assignment.findById(submission.assignmentId).select('title maxMarks');
    if (assignment && input.marksAwarded > assignment.maxMarks) {
      throw AppError.badRequest(`Marks awarded (${input.marksAwarded}) cannot exceed maxMarks (${assignment.maxMarks})`);
    }

    submission.marksAwarded = input.marksAwarded;
    submission.feedback = input.feedback.trim();
    submission.status = 'GRADED';
    submission.gradedBy = new Types.ObjectId(actor.userId);
    submission.gradedAt = new Date();
    await submission.save();

    await NotificationService.createNotification({
      schoolId,
      recipientId: submission.studentId,
      senderId: actor.userId,
      senderName: `${actor.fullName} (${actor.role})`,
      senderRole: actor.role,
      title: `Assignment Graded: ${assignment?.title || 'Submission'}`,
      message: `Awarded ${input.marksAwarded}/${assignment?.maxMarks || 100}. ${input.feedback || ''}`,
      type: 'ACADEMIC_RESOURCE',
      targetTab: 'assignments',
    });

    return Submission.findById(submission._id)
      .populate('studentId', 'fullName email classGrade')
      .populate('assignmentId', 'title dueDate maxMarks') as Promise<ISubmission>;
  }
}

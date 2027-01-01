import { FilterQuery, Types } from 'mongoose';
import { z } from 'zod';
import { AcademicYear, IAcademicYear } from '../models/academicYear.model.js';
import { ClassSection, IClassSection } from '../models/classSection.model.js';
import { Subject, ISubject } from '../models/subject.model.js';
import { SubjectAllocation, ISubjectAllocation } from '../models/subjectAllocation.model.js';
import { Enrollment, IEnrollment } from '../models/enrollment.model.js';
import { School } from '../models/school.model.js';
import { Teacher } from '../models/teacher.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../errors/app-error.js';
import { ROLES } from '../constants/index.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import {
  AcademicYearCreateInput,
  AcademicYearUpdateInput,
  ClassSectionCreateInput,
  ClassSectionUpdateInput,
  CsvImportStudentsInput,
  EnrollmentCreateInput,
  EnrollmentUpdateInput,
  SubjectAllocationCreateInput,
  SubjectAllocationUpdateInput,
  SubjectCatalogCreateInput,
  SubjectCatalogUpdateInput,
} from '../schemas/academic.schema.js';

export interface CsvImportRowError {
  rowNumber: number;
  raw: Record<string, string>;
  errors: string[];
}

export interface CsvValidStudentRow {
  rowNumber: number;
  fullName: string;
  email: string;
  phone: string;
  rollNo: string;
  admissionNo: string;
  grade: string;
  section: string;
  classSectionId: string;
  parentName?: string;
  parentEmail?: string;
  parentPhone?: string;
}

const csvRowZodSchema = z.object({
  fullName: z.string().trim().min(2, 'fullName must be at least 2 characters').max(100),
  email: z.string().trim().email('Invalid student email format'),
  phone: z.string().trim().min(7, 'phone must be at least 7 digits').max(20),
  rollNo: z.string().trim().min(1, 'rollNo is required').max(32),
  admissionNo: z.string().trim().min(2, 'admissionNo is required').max(40),
  grade: z.string().trim().max(60).optional().default(''),
  section: z.string().trim().max(20).optional().default(''),
  parentName: z.string().trim().max(100).optional().default(''),
  parentEmail: z.union([z.literal(''), z.string().trim().email('Invalid parentEmail format')]).optional().default(''),
  parentPhone: z.string().trim().max(20).optional().default(''),
});

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(header: string): string {
  const key = header.trim().toLowerCase().replace(/[\s_-]+/g, '');
  const map: Record<string, string> = {
    fullname: 'fullName',
    name: 'fullName',
    studentname: 'fullName',
    email: 'email',
    studentemail: 'email',
    phone: 'phone',
    mobile: 'phone',
    rollno: 'rollNo',
    rollnumber: 'rollNo',
    admissionno: 'admissionNo',
    admissionnumber: 'admissionNo',
    grade: 'grade',
    class: 'grade',
    classgrade: 'grade',
    section: 'section',
    parentname: 'parentName',
    guardianname: 'parentName',
    parentemail: 'parentEmail',
    guardianemail: 'parentEmail',
    parentphone: 'parentPhone',
    guardianphone: 'parentPhone',
  };
  return map[key] || header.trim();
}

export class AcademicService {
  // =========================================================================
  // ACADEMIC YEARS
  // =========================================================================
  static async createAcademicYear(input: AcademicYearCreateInput, actor: TokenPayload): Promise<IAcademicYear> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);
    const label = input.label.trim();

    const exists = await AcademicYear.findOne({ schoolId, label });
    if (exists) {
      throw AppError.conflict(`Academic year '${label}' already exists for this school`);
    }

    if (input.isActive) {
      await AcademicYear.updateMany({ schoolId, isActive: true }, { $set: { isActive: false } });
    }

    const doc = await AcademicYear.create({
      schoolId,
      label,
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      isActive: Boolean(input.isActive),
      createdBy: new Types.ObjectId(actor.userId),
    });

    if (doc.isActive) {
      await School.updateOne({ _id: schoolId }, { $set: { currentAcademicYearId: doc._id } });
    }

    return doc;
  }

  static async listAcademicYears(actor: TokenPayload, requestedSchoolId?: string): Promise<IAcademicYear[]> {
    const schoolId = requireTenantSchoolId(actor, requestedSchoolId);
    return AcademicYear.find({ schoolId }).sort({ startDate: -1 });
  }

  static async updateAcademicYear(
    id: string,
    input: AcademicYearUpdateInput,
    actor: TokenPayload
  ): Promise<IAcademicYear> {
    const schoolId = requireTenantSchoolId(actor);
    const year = await AcademicYear.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!year) {
      throw AppError.notFound('Academic year not found in this school');
    }

    if (input.label && input.label.trim() !== year.label) {
      const conflict = await AcademicYear.findOne({ schoolId, label: input.label.trim(), _id: { $ne: year._id } });
      if (conflict) {
        throw AppError.conflict(`Academic year '${input.label.trim()}' already exists`);
      }
      year.label = input.label.trim();
    }
    if (input.startDate) year.startDate = new Date(input.startDate);
    if (input.endDate) year.endDate = new Date(input.endDate);
    if (year.endDate <= year.startDate) {
      throw AppError.badRequest('endDate must be after startDate');
    }

    if (input.isActive === true) {
      await AcademicYear.updateMany(
        { schoolId, _id: { $ne: year._id }, isActive: true },
        { $set: { isActive: false } }
      );
      year.isActive = true;
      await School.updateOne({ _id: schoolId }, { $set: { currentAcademicYearId: year._id } });
    } else if (input.isActive === false) {
      year.isActive = false;
    }

    await year.save();
    return year;
  }

  static async deleteAcademicYear(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const targetId = new Types.ObjectId(id);

    const hasSections = await ClassSection.exists({ schoolId, academicYearId: targetId });
    if (hasSections) {
      throw AppError.conflict('Cannot delete academic year that has active class sections');
    }

    const deleted = await AcademicYear.findOneAndDelete({ _id: targetId, schoolId });
    if (!deleted) {
      throw AppError.notFound('Academic year not found in this school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // CLASS SECTIONS
  // =========================================================================
  static async createClassSection(input: ClassSectionCreateInput, actor: TokenPayload): Promise<IClassSection> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const academicYear = await AcademicYear.findOne({
      _id: new Types.ObjectId(input.academicYearId),
      schoolId,
    });
    if (!academicYear) {
      throw AppError.notFound('Academic year not found in this school');
    }

    if (input.classTeacherId) {
      const teacher = await Teacher.findOne({ _id: new Types.ObjectId(input.classTeacherId), schoolId });
      if (!teacher) {
        throw AppError.notFound('Assigned class teacher not found in this school');
      }
    }

    const grade = input.grade.trim();
    const section = input.section.trim().toUpperCase();

    const exists = await ClassSection.findOne({
      schoolId,
      academicYearId: academicYear._id,
      grade,
      section,
    });
    if (exists) {
      throw AppError.conflict(`Section '${grade} - ${section}' already exists for ${academicYear.label}`);
    }

    return ClassSection.create({
      schoolId,
      academicYearId: academicYear._id,
      grade,
      section,
      classTeacherId: input.classTeacherId ? new Types.ObjectId(input.classTeacherId) : null,
      room: input.room?.trim() || '',
      capacity: input.capacity,
      createdBy: new Types.ObjectId(actor.userId),
    });
  }

  static async listClassSections(
    actor: TokenPayload,
    filters: { schoolId?: string; academicYearId?: string }
  ): Promise<IClassSection[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IClassSection> = { schoolId };
    if (filters.academicYearId && Types.ObjectId.isValid(filters.academicYearId)) {
      query.academicYearId = new Types.ObjectId(filters.academicYearId);
    }

    return ClassSection.find(query)
      .populate('academicYearId', 'label isActive')
      .populate('classTeacherId', 'fullName email specialization')
      .sort({ grade: 1, section: 1 });
  }

  static async updateClassSection(
    id: string,
    input: ClassSectionUpdateInput,
    actor: TokenPayload
  ): Promise<IClassSection> {
    const schoolId = requireTenantSchoolId(actor);
    const doc = await ClassSection.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!doc) {
      throw AppError.notFound('Class section not found in this school');
    }

    if (input.classTeacherId) {
      const teacher = await Teacher.findOne({ _id: new Types.ObjectId(input.classTeacherId), schoolId });
      if (!teacher) {
        throw AppError.notFound('Class teacher not found in this school');
      }
      doc.classTeacherId = teacher._id;
    } else if (input.classTeacherId === null) {
      doc.classTeacherId = null;
    }

    if (input.grade) doc.grade = input.grade.trim();
    if (input.section) doc.section = input.section.trim().toUpperCase();
    if (input.room !== undefined) doc.room = input.room.trim();
    if (input.capacity !== undefined) doc.capacity = input.capacity;

    await doc.save();
    return doc;
  }

  static async deleteClassSection(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const targetId = new Types.ObjectId(id);

    const hasEnrollments = await Enrollment.exists({ schoolId, classSectionId: targetId });
    if (hasEnrollments) {
      throw AppError.conflict('Cannot delete class section with active student enrollments');
    }

    const deleted = await ClassSection.findOneAndDelete({ _id: targetId, schoolId });
    if (!deleted) {
      throw AppError.notFound('Class section not found in this school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // SUBJECT CATALOG
  // =========================================================================
  static async createSubject(input: SubjectCatalogCreateInput, actor: TokenPayload): Promise<ISubject> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);
    const code = input.code.trim().toUpperCase();

    const exists = await Subject.findOne({ schoolId, code });
    if (exists) {
      throw AppError.conflict(`Subject code '${code}' already exists in this school`);
    }

    return Subject.create({
      schoolId,
      name: input.name.trim(),
      code,
      department: input.department?.trim() || 'General',
      classroomId: input.classroomId ? new Types.ObjectId(input.classroomId) : null,
      teacherId: input.teacherId ? new Types.ObjectId(input.teacherId) : null,
      credits: input.credits,
      createdBy: new Types.ObjectId(actor.userId),
    });
  }

  static async listSubjects(actor: TokenPayload, requestedSchoolId?: string): Promise<ISubject[]> {
    const schoolId = requireTenantSchoolId(actor, requestedSchoolId);
    return Subject.find({ schoolId })
      .populate('classroomId', 'name section')
      .populate('teacherId', 'fullName email specialization')
      .sort({ department: 1, name: 1 });
  }

  static async updateSubject(
    id: string,
    input: SubjectCatalogUpdateInput,
    actor: TokenPayload
  ): Promise<ISubject> {
    const schoolId = requireTenantSchoolId(actor);
    const subject = await Subject.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!subject) {
      throw AppError.notFound('Subject not found in this school');
    }

    if (input.code && input.code.trim().toUpperCase() !== subject.code) {
      const code = input.code.trim().toUpperCase();
      const collision = await Subject.findOne({ schoolId, code, _id: { $ne: subject._id } });
      if (collision) {
        throw AppError.conflict(`Subject code '${code}' already exists in this school`);
      }
      subject.code = code;
    }

    if (input.name) subject.name = input.name.trim();
    if (input.department) subject.department = input.department.trim();
    if (input.credits !== undefined) subject.credits = input.credits;

    await subject.save();
    return subject;
  }

  static async deleteSubject(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const targetId = new Types.ObjectId(id);
    await SubjectAllocation.deleteMany({ schoolId, subjectId: targetId });
    const deleted = await Subject.findOneAndDelete({ _id: targetId, schoolId });
    if (!deleted) {
      throw AppError.notFound('Subject not found in this school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // SUBJECT ALLOCATIONS (ClassSection + Subject + Teacher)
  // =========================================================================
  static async createSubjectAllocation(
    input: SubjectAllocationCreateInput,
    actor: TokenPayload
  ): Promise<ISubjectAllocation> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const [classSection, subject, teacher] = await Promise.all([
      ClassSection.findOne({ _id: new Types.ObjectId(input.classSectionId), schoolId }),
      Subject.findOne({ _id: new Types.ObjectId(input.subjectId), schoolId }),
      Teacher.findOne({ _id: new Types.ObjectId(input.teacherId), schoolId }),
    ]);

    if (!classSection) throw AppError.notFound('Class section not found in this school');
    if (!subject) throw AppError.notFound('Subject not found in this school');
    if (!teacher) throw AppError.notFound('Teacher not found in this school');

    const duplicate = await SubjectAllocation.findOne({
      schoolId,
      classSectionId: classSection._id,
      subjectId: subject._id,
      teacherId: teacher._id,
    });
    if (duplicate) {
      throw AppError.conflict('This teacher is already allocated to this subject and class section');
    }

    return SubjectAllocation.create({
      schoolId,
      academicYearId: input.academicYearId
        ? new Types.ObjectId(input.academicYearId)
        : classSection.academicYearId,
      classSectionId: classSection._id,
      subjectId: subject._id,
      teacherId: teacher._id,
      weeklyPeriods: input.weeklyPeriods,
      createdBy: new Types.ObjectId(actor.userId),
    });
  }

  static async listSubjectAllocations(
    actor: TokenPayload,
    filters: { schoolId?: string; classSectionId?: string; teacherId?: string }
  ): Promise<ISubjectAllocation[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<ISubjectAllocation> = { schoolId };
    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }
    if (filters.teacherId && Types.ObjectId.isValid(filters.teacherId)) {
      query.teacherId = new Types.ObjectId(filters.teacherId);
    }

    return SubjectAllocation.find(query)
      .populate('classSectionId', 'grade section room')
      .populate('subjectId', 'name code department')
      .populate('teacherId', 'fullName email specialization')
      .sort({ createdAt: -1 });
  }

  static async updateSubjectAllocation(
    id: string,
    input: SubjectAllocationUpdateInput,
    actor: TokenPayload
  ): Promise<ISubjectAllocation> {
    const schoolId = requireTenantSchoolId(actor);
    const alloc = await SubjectAllocation.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!alloc) {
      throw AppError.notFound('Subject allocation not found in this school');
    }

    if (input.teacherId) {
      const teacher = await Teacher.findOne({ _id: new Types.ObjectId(input.teacherId), schoolId });
      if (!teacher) {
        throw AppError.notFound('Teacher not found in this school');
      }
      alloc.teacherId = teacher._id;
    }

    if (input.weeklyPeriods !== undefined) {
      alloc.weeklyPeriods = input.weeklyPeriods;
    }

    await alloc.save();
    return alloc;
  }

  static async deleteSubjectAllocation(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const deleted = await SubjectAllocation.findOneAndDelete({
      _id: new Types.ObjectId(id),
      schoolId,
    });
    if (!deleted) {
      throw AppError.notFound('Subject allocation not found in this school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // ENROLLMENTS
  // =========================================================================
  static async createEnrollment(input: EnrollmentCreateInput, actor: TokenPayload): Promise<IEnrollment> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const [academicYear, classSection, student] = await Promise.all([
      AcademicYear.findOne({ _id: new Types.ObjectId(input.academicYearId), schoolId }),
      ClassSection.findOne({ _id: new Types.ObjectId(input.classSectionId), schoolId }),
      User.findOne({ _id: new Types.ObjectId(input.studentId), schoolId, role: ROLES.STUDENT }),
    ]);

    if (!academicYear) throw AppError.notFound('Academic year not found in this school');
    if (!classSection) throw AppError.notFound('Class section not found in this school');
    if (!student) throw AppError.notFound('Student not found in this school');

    const parentObjectIds = input.parentIds.map((id) => new Types.ObjectId(id));
    if (parentObjectIds.length > 0) {
      const validParents = await User.countDocuments({
        _id: { $in: parentObjectIds },
        schoolId,
        role: ROLES.PARENT,
      });
      if (validParents !== parentObjectIds.length) {
        throw AppError.badRequest('One or more parentIds are not valid Parent accounts in this school');
      }
    }

    const [dupStudentYear, dupAdmission, dupRoll] = await Promise.all([
      Enrollment.exists({ schoolId, academicYearId: academicYear._id, studentId: student._id }),
      Enrollment.exists({ schoolId, admissionNo: input.admissionNo.trim().toUpperCase() }),
      Enrollment.exists({ schoolId, classSectionId: classSection._id, rollNo: input.rollNo.trim() }),
    ]);

    if (dupStudentYear) throw AppError.conflict('Student is already enrolled for this academic year');
    if (dupAdmission) throw AppError.conflict(`Admission No '${input.admissionNo}' already exists`);
    if (dupRoll) throw AppError.conflict(`Roll No '${input.rollNo}' is already assigned in this class section`);

    const enrollment = await Enrollment.create({
      schoolId,
      academicYearId: academicYear._id,
      classSectionId: classSection._id,
      studentId: student._id,
      rollNo: input.rollNo.trim(),
      admissionNo: input.admissionNo.trim().toUpperCase(),
      parentIds: parentObjectIds,
      status: input.status,
      createdBy: new Types.ObjectId(actor.userId),
    });

    await User.updateOne(
      { _id: student._id },
      { $set: { classGrade: `${classSection.grade}-${classSection.section}` } }
    );

    if (parentObjectIds.length > 0) {
      await User.updateMany(
        { _id: { $in: parentObjectIds }, schoolId },
        { $addToSet: { studentIds: student._id } }
      );
    }

    return enrollment;
  }

  static async listEnrollments(
    actor: TokenPayload,
    filters: { schoolId?: string; academicYearId?: string; classSectionId?: string }
  ): Promise<IEnrollment[]> {
    const schoolId = requireTenantSchoolId(actor, filters.schoolId);
    const query: FilterQuery<IEnrollment> = { schoolId };
    if (filters.academicYearId && Types.ObjectId.isValid(filters.academicYearId)) {
      query.academicYearId = new Types.ObjectId(filters.academicYearId);
    }
    if (filters.classSectionId && Types.ObjectId.isValid(filters.classSectionId)) {
      query.classSectionId = new Types.ObjectId(filters.classSectionId);
    }
    if (actor.role === ROLES.STUDENT) {
      query.studentId = new Types.ObjectId(actor.userId);
    } else if (actor.role === ROLES.PARENT) {
      const parentDoc = await User.findById(actor.userId).select('studentIds');
      query.studentId = { $in: parentDoc?.studentIds || [] };
    }

    return Enrollment.find(query)
      .populate('academicYearId', 'label isActive')
      .populate('classSectionId', 'grade section room')
      .populate('studentId', 'fullName email phone classGrade')
      .populate('parentIds', 'fullName email phone')
      .sort({ rollNo: 1 });
  }

  static async updateEnrollment(
    id: string,
    input: EnrollmentUpdateInput,
    actor: TokenPayload
  ): Promise<IEnrollment> {
    const schoolId = requireTenantSchoolId(actor);
    const doc = await Enrollment.findOne({ _id: new Types.ObjectId(id), schoolId });
    if (!doc) {
      throw AppError.notFound('Enrollment record not found in this school');
    }

    if (input.classSectionId) {
      const sec = await ClassSection.findOne({
        _id: new Types.ObjectId(input.classSectionId),
        schoolId,
      });
      if (!sec) throw AppError.notFound('Target class section not found in this school');
      doc.classSectionId = sec._id;
    }

    if (input.rollNo) doc.rollNo = input.rollNo.trim();
    if (input.status) doc.status = input.status;
    if (input.parentIds) {
      const parentObjectIds = input.parentIds.map((pid) => new Types.ObjectId(pid));
      doc.parentIds = parentObjectIds;
      await User.updateMany(
        { _id: { $in: parentObjectIds }, schoolId, role: ROLES.PARENT },
        { $addToSet: { studentIds: doc.studentId } }
      );
    }

    await doc.save();
    return doc;
  }

  static async deleteEnrollment(id: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const deleted = await Enrollment.findOneAndDelete({
      _id: new Types.ObjectId(id),
      schoolId,
    });
    if (!deleted) {
      throw AppError.notFound('Enrollment record not found in this school');
    }
    return { deletedId: id };
  }

  // =========================================================================
  // CSV STUDENT IMPORT WITH DRY-RUN VALIDATION
  // =========================================================================
  static async importStudentsFromCsv(input: CsvImportStudentsInput, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);
    const school = await School.findById(schoolId).select('name currentAcademicYearId');
    if (!school) {
      throw AppError.notFound('School tenant not found');
    }

    const lines = input.csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      throw AppError.badRequest('CSV must include a header row and at least one student data row');
    }

    const headers = parseCsvLine(lines[0]).map(normalizeHeader);
    const requiredHeaders = ['fullName', 'email', 'phone', 'rollNo', 'admissionNo'];
    const missingHeaders = requiredHeaders.filter((h) => !headers.includes(h));
    if (missingHeaders.length > 0) {
      throw AppError.badRequest(`CSV missing required column(s): ${missingHeaders.join(', ')}`);
    }

    const academicYear = input.academicYearId
      ? await AcademicYear.findOne({ _id: new Types.ObjectId(input.academicYearId), schoolId })
      : (await AcademicYear.findOne({ schoolId, isActive: true })) ||
        (await AcademicYear.findOne({ schoolId }).sort({ startDate: -1 }));

    if (!academicYear) {
      throw AppError.badRequest('No Academic Year configured for this school. Create an Academic Year first.');
    }

    const allSections = await ClassSection.find({ schoolId, academicYearId: academicYear._id });
    const defaultSection = input.classSectionId
      ? allSections.find((s) => s._id.toString() === input.classSectionId)
      : allSections[0];

    const existingUsers = await User.find({}, { email: 1 }).lean();
    const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));

    const existingEnrollments = await Enrollment.find(
      { schoolId },
      { admissionNo: 1, classSectionId: 1, rollNo: 1 }
    ).lean();
    const existingAdmissions = new Set(existingEnrollments.map((e) => e.admissionNo.toUpperCase()));
    const existingRollKeys = new Set(
      existingEnrollments.map((e) => `${e.classSectionId.toString()}::${e.rollNo}`)
    );

    const seenCsvEmails = new Set<string>();
    const seenCsvAdmissions = new Set<string>();
    const seenCsvRolls = new Set<string>();

    const validRows: CsvValidStudentRow[] = [];
    const errors: CsvImportRowError[] = [];

    for (let idx = 1; idx < lines.length; idx += 1) {
      const rowNumber = idx + 1;
      const cells = parseCsvLine(lines[idx]);
      const rawRecord: Record<string, string> = {};
      headers.forEach((h, colIdx) => {
        rawRecord[h] = cells[colIdx] ?? '';
      });

      const parsed = csvRowZodSchema.safeParse(rawRecord);
      const rowErrors: string[] = [];

      if (!parsed.success) {
        parsed.error.errors.forEach((issue) => {
          rowErrors.push(`${issue.path.join('.') || 'row'}: ${issue.message}`);
        });
      }

      const rowData = parsed.success ? parsed.data : null;
      let targetSection = defaultSection;

      if (rowData) {
        const emailLower = rowData.email.toLowerCase();
        const admUpper = rowData.admissionNo.toUpperCase();

        if (rowData.grade || rowData.section) {
          const match = allSections.find(
            (s) =>
              (!rowData.grade || s.grade.toLowerCase() === rowData.grade.toLowerCase()) &&
              (!rowData.section || s.section.toUpperCase() === rowData.section.toUpperCase())
          );
          if (!match) {
            rowErrors.push(
              `No matching ClassSection '${rowData.grade || '*'} - ${rowData.section || '*'}' found in ${academicYear.label}`
            );
          } else {
            targetSection = match;
          }
        } else if (!targetSection) {
          rowErrors.push('No ClassSection specified in row or request defaults');
        }

        if (existingEmails.has(emailLower)) {
          rowErrors.push(`Email '${emailLower}' already exists in database`);
        } else if (seenCsvEmails.has(emailLower)) {
          rowErrors.push(`Duplicate email '${emailLower}' in CSV`);
        }

        if (existingAdmissions.has(admUpper)) {
          rowErrors.push(`Admission No '${admUpper}' already exists in this school`);
        } else if (seenCsvAdmissions.has(admUpper)) {
          rowErrors.push(`Duplicate admissionNo '${admUpper}' in CSV`);
        }

        if (targetSection) {
          const rollKey = `${targetSection._id.toString()}::${rowData.rollNo}`;
          if (existingRollKeys.has(rollKey)) {
            rowErrors.push(
              `Roll No '${rowData.rollNo}' already occupied in ${targetSection.grade}-${targetSection.section}`
            );
          } else if (seenCsvRolls.has(rollKey)) {
            rowErrors.push(
              `Duplicate Roll No '${rowData.rollNo}' in ${targetSection.grade}-${targetSection.section} within CSV`
            );
          }

          if (rowErrors.length === 0) {
            seenCsvEmails.add(emailLower);
            seenCsvAdmissions.add(admUpper);
            seenCsvRolls.add(rollKey);
            validRows.push({
              rowNumber,
              fullName: rowData.fullName,
              email: emailLower,
              phone: rowData.phone,
              rollNo: rowData.rollNo,
              admissionNo: admUpper,
              grade: targetSection.grade,
              section: targetSection.section,
              classSectionId: targetSection._id.toString(),
              parentName: rowData.parentName || undefined,
              parentEmail: rowData.parentEmail ? rowData.parentEmail.toLowerCase() : undefined,
              parentPhone: rowData.parentPhone || undefined,
            });
          }
        }
      }

      if (rowErrors.length > 0) {
        errors.push({
          rowNumber,
          raw: rawRecord,
          errors: rowErrors,
        });
      }
    }

    if (input.dryRun) {
      return {
        dryRun: true,
        academicYear: { _id: academicYear._id, label: academicYear.label },
        totalRows: lines.length - 1,
        validCount: validRows.length,
        errorCount: errors.length,
        validRows,
        errors,
        committedCount: 0,
      };
    }

    if (errors.length > 0) {
      throw new AppError(
        `CSV import aborted: ${errors.length} row(s) contain validation errors. Fix errors in dry-run preview before committing.`,
        400
      );
    }

    let committedCount = 0;
    for (const row of validRows) {
      const student = await User.create({
        fullName: row.fullName,
        email: row.email,
        phone: row.phone,
        password: input.defaultPassword,
        plainPassword: input.defaultPassword,
        role: ROLES.STUDENT,
        schoolId,
        organization: school.name,
        classGrade: `${row.grade}-${row.section}`,
        createdBy: new Types.ObjectId(actor.userId),
        createdByName: actor.fullName,
        createdByRole: actor.role,
        accountStatus: 'ACTIVE',
        isTrial: false,
      });

      const parentIds: Types.ObjectId[] = [];
      if (row.parentEmail) {
        let parentDoc = await User.findOne({ email: row.parentEmail });
        if (!parentDoc) {
          parentDoc = await User.create({
            fullName: row.parentName || `Parent of ${row.fullName}`,
            email: row.parentEmail,
            phone: row.parentPhone || row.phone,
            password: input.defaultPassword,
            plainPassword: input.defaultPassword,
            role: ROLES.PARENT,
            schoolId,
            studentIds: [student._id],
            organization: school.name,
            classGrade: 'Parent / Guardian',
            createdBy: new Types.ObjectId(actor.userId),
            createdByName: actor.fullName,
            createdByRole: actor.role,
            accountStatus: 'ACTIVE',
            isTrial: false,
          });
        } else if (parentDoc.role === ROLES.PARENT && parentDoc.schoolId?.toString() === schoolId.toString()) {
          await User.updateOne({ _id: parentDoc._id }, { $addToSet: { studentIds: student._id } });
        }
        if (parentDoc.role === ROLES.PARENT && parentDoc.schoolId?.toString() === schoolId.toString()) {
          parentIds.push(parentDoc._id);
        }
      }

      await Enrollment.create({
        schoolId,
        academicYearId: academicYear._id,
        classSectionId: new Types.ObjectId(row.classSectionId),
        studentId: student._id,
        rollNo: row.rollNo,
        admissionNo: row.admissionNo,
        parentIds,
        status: 'ACTIVE',
        createdBy: new Types.ObjectId(actor.userId),
      });

      committedCount += 1;
    }

    return {
      dryRun: false,
      academicYear: { _id: academicYear._id, label: academicYear.label },
      totalRows: lines.length - 1,
      validCount: validRows.length,
      errorCount: 0,
      validRows,
      errors: [],
      committedCount,
    };
  }
}

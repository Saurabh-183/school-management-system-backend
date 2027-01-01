import { Request, Response } from 'express';
import { AcademicService } from '../services/academic.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class AcademicController {
  // Academic Years
  static createAcademicYear = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.createAcademicYear(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Academic year created', doc));
  });

  static listAcademicYears = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const list = await AcademicService.listAcademicYears(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Academic years retrieved', list));
  });

  static updateAcademicYear = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.updateAcademicYear(req.params.id as string, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Academic year updated', doc));
  });

  static deleteAcademicYear = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.deleteAcademicYear(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Academic year deleted', result));
  });

  // Class Sections
  static createClassSection = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.createClassSection(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Class section created', doc));
  });

  static listClassSections = asyncHandler(async (req: Request, res: Response) => {
    const list = await AcademicService.listClassSections(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      academicYearId:
        typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Class sections retrieved', list));
  });

  static updateClassSection = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.updateClassSection(req.params.id as string, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Class section updated', doc));
  });

  static deleteClassSection = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.deleteClassSection(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Class section deleted', result));
  });

  // Subject Catalog
  static createSubject = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.createSubject(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Subject created', doc));
  });

  static listSubjects = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const list = await AcademicService.listSubjects(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subjects retrieved', list));
  });

  static updateSubject = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.updateSubject(req.params.id as string, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subject updated', doc));
  });

  static deleteSubject = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.deleteSubject(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subject deleted', result));
  });

  // Subject Allocations
  static createSubjectAllocation = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.createSubjectAllocation(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Subject allocation created', doc));
  });

  static listSubjectAllocations = asyncHandler(async (req: Request, res: Response) => {
    const list = await AcademicService.listSubjectAllocations(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
      teacherId: typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subject allocations retrieved', list));
  });

  static updateSubjectAllocation = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.updateSubjectAllocation(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subject allocation updated', doc));
  });

  static deleteSubjectAllocation = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.deleteSubjectAllocation(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subject allocation deleted', result));
  });

  // Enrollments
  static createEnrollment = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.createEnrollment(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Enrollment created', doc));
  });

  static listEnrollments = asyncHandler(async (req: Request, res: Response) => {
    const list = await AcademicService.listEnrollments(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      academicYearId:
        typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Enrollments retrieved', list));
  });

  static updateEnrollment = asyncHandler(async (req: Request, res: Response) => {
    const doc = await AcademicService.updateEnrollment(req.params.id as string, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Enrollment updated', doc));
  });

  static deleteEnrollment = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.deleteEnrollment(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Enrollment deleted', result));
  });

  // CSV Import
  static importStudentsCsv = asyncHandler(async (req: Request, res: Response) => {
    const result = await AcademicService.importStudentsFromCsv(req.body, req.user!);
    const status = result.dryRun ? HTTP_STATUS.OK : HTTP_STATUS.CREATED;
    res.status(status).json(
      ApiResponse.success(
        result.dryRun
          ? `CSV dry-run validated ${result.totalRows} row(s): ${result.validCount} valid, ${result.errorCount} error(s)`
          : `CSV import committed ${result.committedCount} student enrollment(s)`,
        result
      )
    );
  });
}

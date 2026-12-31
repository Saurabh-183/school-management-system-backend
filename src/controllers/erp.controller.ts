import { Request, Response } from 'express';
import { ErpService } from '../services/erp.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class ErpController {
  // Classrooms & Subjects
  static createClassroom = asyncHandler(async (req: Request, res: Response) => {
    const classroom = await ErpService.createClassroom(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Classroom created successfully', classroom));
  });

  static listClassrooms = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const classrooms = await ErpService.listClassrooms(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Classrooms retrieved successfully', classrooms));
  });

  static createSubject = asyncHandler(async (req: Request, res: Response) => {
    const subject = await ErpService.createSubject(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Subject created successfully', subject));
  });

  static listSubjects = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const subjects = await ErpService.listSubjects(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Subjects retrieved successfully', subjects));
  });

  // Attendance
  static markAttendance = asyncHandler(async (req: Request, res: Response) => {
    const records = await ErpService.markAttendance(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Attendance recorded successfully', records));
  });

  static getAttendance = asyncHandler(async (req: Request, res: Response) => {
    const data = await ErpService.getAttendance(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
      classroomId: typeof req.query.classroomId === 'string' ? req.query.classroomId : undefined,
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Attendance retrieved successfully', data));
  });

  // Grades
  static recordGrade = asyncHandler(async (req: Request, res: Response) => {
    const grade = await ErpService.recordGrade(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Grade recorded successfully', grade));
  });

  static getGrades = asyncHandler(async (req: Request, res: Response) => {
    const data = await ErpService.getGrades(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Grades retrieved successfully', data));
  });

  // Fees
  static createFeeInvoice = asyncHandler(async (req: Request, res: Response) => {
    const invoice = await ErpService.createFeeInvoice(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Fee invoice created successfully', invoice));
  });

  static listFeeInvoices = asyncHandler(async (req: Request, res: Response) => {
    const data = await ErpService.listFeeInvoices(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Fee invoices retrieved successfully', data));
  });

  static updateFeePayment = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const invoice = await ErpService.updateFeePayment(id, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Fee invoice payment updated', invoice));
  });

  // Announcements
  static createAnnouncement = asyncHandler(async (req: Request, res: Response) => {
    const announcement = await ErpService.createAnnouncement(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Announcement published successfully', announcement));
  });

  static listAnnouncements = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const announcements = await ErpService.listAnnouncements(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Announcements retrieved successfully', announcements));
  });

  // Principal & Parent Portals
  static getPrincipalOverview = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const overview = await ErpService.getPrincipalOverview(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Principal school overview retrieved', overview));
  });

  static createParent = asyncHandler(async (req: Request, res: Response) => {
    const parent = await ErpService.createParent(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Parent account created successfully', parent));
  });

  static linkParentStudents = asyncHandler(async (req: Request, res: Response) => {
    const parent = await ErpService.linkParentStudents(req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Students linked to parent account', parent));
  });

  static getParentOverview = asyncHandler(async (req: Request, res: Response) => {
    const overview = await ErpService.getParentOverview(req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Parent portal overview retrieved', overview));
  });
}

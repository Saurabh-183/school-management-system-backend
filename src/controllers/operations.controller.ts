import { Request, Response } from 'express';
import { OperationsService } from '../services/operations.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class OperationsController {
  // Timetable Slots
  static createTimetableSlot = asyncHandler(async (req: Request, res: Response) => {
    const slot = await OperationsService.createTimetableSlot(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Timetable slot created', slot));
  });

  static listTimetableSlots = asyncHandler(async (req: Request, res: Response) => {
    const slots = await OperationsService.listTimetableSlots(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
      teacherId: typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined,
      dayOfWeek: typeof req.query.dayOfWeek === 'string' ? req.query.dayOfWeek : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Timetable slots retrieved', slots));
  });

  static updateTimetableSlot = asyncHandler(async (req: Request, res: Response) => {
    const slot = await OperationsService.updateTimetableSlot(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Timetable slot updated', slot));
  });

  static deleteTimetableSlot = asyncHandler(async (req: Request, res: Response) => {
    const result = await OperationsService.deleteTimetableSlot(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Timetable slot deleted', result));
  });

  // Attendance
  static markBulkAttendance = asyncHandler(async (req: Request, res: Response) => {
    const records = await OperationsService.markBulkAttendance(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Bulk attendance recorded', records));
  });

  static getStudentAttendanceSummary = asyncHandler(async (req: Request, res: Response) => {
    const summary = await OperationsService.getStudentAttendanceSummary(
      req.params.id as string,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Student attendance summary retrieved', summary));
  });

  static getSchoolDailyAttendance = asyncHandler(async (req: Request, res: Response) => {
    const data = await OperationsService.getSchoolDailyAttendance(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      days: typeof req.query.days === 'string' ? Number(req.query.days) : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('School daily attendance retrieved', data));
  });

  // Leave Requests
  static submitLeaveRequest = asyncHandler(async (req: Request, res: Response) => {
    const leave = await OperationsService.submitLeaveRequest(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Leave request submitted', leave));
  });

  static listLeaveRequests = asyncHandler(async (req: Request, res: Response) => {
    const list = await OperationsService.listLeaveRequests(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Leave requests retrieved', list));
  });

  static reviewLeaveRequest = asyncHandler(async (req: Request, res: Response) => {
    const leave = await OperationsService.reviewLeaveRequest(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success(`Leave request ${leave.status.toLowerCase()}`, leave));
  });

  // Decoupled Resources
  static createResource = asyncHandler(async (req: Request, res: Response) => {
    const resource = await OperationsService.createResource(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Resource created', resource));
  });

  static listResources = asyncHandler(async (req: Request, res: Response) => {
    const resources = await OperationsService.listResources(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
      sessionId: typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Resources retrieved', resources));
  });

  static deleteResource = asyncHandler(async (req: Request, res: Response) => {
    const result = await OperationsService.deleteResource(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Resource deleted', result));
  });
}

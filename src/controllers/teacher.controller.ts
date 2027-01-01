import { Request, Response } from 'express';
import { TeacherService } from '../services/teacher.service.js';
import { User } from '../models/user.model.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class TeacherController {
  static createTeacher = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const userDoc = await User.findById(actor.userId).select('organization schoolId');
    const teacher = await TeacherService.createTeacher(req.body, {
      userId: actor.userId,
      role: actor.role,
      schoolId: actor.schoolId || (userDoc?.schoolId ? userDoc.schoolId.toString() : null),
      organization: userDoc?.organization,
    });
    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('Teacher created successfully', teacher)
    );
  });

  static getAllTeachers = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const userDoc = await User.findById(actor.userId).select('schoolId');
    const teachers = await TeacherService.getAllTeachers({
      schoolId: actor.schoolId || (userDoc?.schoolId ? userDoc.schoolId.toString() : null),
      role: actor.role,
    });
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Teachers retrieved successfully', teachers)
    );
  });

  static getTeacherById = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const teacher = await TeacherService.getTeacherById(id, req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Teacher retrieved successfully', teacher)
    );
  });

  static getTeacherSessions = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const data = await TeacherService.getTeacherSessions(id, req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Teacher schedule and sessions retrieved successfully', data)
    );
  });
}

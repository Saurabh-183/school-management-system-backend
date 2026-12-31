import { Request, Response } from 'express';
import { SchoolService } from '../services/school.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class SchoolController {
  static createSchool = asyncHandler(async (req: Request, res: Response) => {
    const school = await SchoolService.createSchool(req.body, req.user!.userId);
    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('School tenant created successfully', school)
    );
  });

  static listSchools = asyncHandler(async (req: Request, res: Response) => {
    const schools = await SchoolService.listSchools(req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Schools retrieved successfully', schools)
    );
  });

  static getSchoolById = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const school = await SchoolService.getSchoolById(id, req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('School retrieved successfully', school)
    );
  });

  static assignPrincipal = asyncHandler(async (req: Request, res: Response) => {
    const result = await SchoolService.assignPrincipal(req.body, req.user!.userId);
    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('Principal assigned to school successfully', result)
    );
  });
}

import { Request, Response } from 'express';
import { UserService } from '../services/user.service.js';
import { User } from '../models/user.model.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class UserController {
  /**
   * API 1 - Create User
   * POST /users
   */
  static createUser = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const creatorDoc = await User.findById(actor.userId).select('organization schoolId');
    const creatorInfo = {
      userId: actor.userId,
      fullName: actor.fullName,
      role: actor.role,
      schoolId: actor.schoolId || (creatorDoc?.schoolId ? creatorDoc.schoolId.toString() : null),
      organization: creatorDoc?.organization,
    };

    const user = await UserService.createUser(req.body, creatorInfo);
    res.status(HTTP_STATUS.CREATED).json(
      ApiResponse.success('User created successfully', user)
    );
  });

  /**
   * API 6 - User Session List
   * GET /users/:id/sessions
   */
  static getUserSessions = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const sessionData = await UserService.getUserSessions(id, req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('User sessions retrieved successfully', sessionData)
    );
  });

  /**
   * Get All Users with strict schoolId tenant isolation
   * GET /users
   */
  static getAllUsers = asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const uDoc = await User.findById(actor.userId).select('organization schoolId');
    const users = await UserService.getAllUsers({
      userId: actor.userId,
      role: actor.role,
      schoolId: actor.schoolId || (uDoc?.schoolId ? uDoc.schoolId.toString() : null),
      organization: uDoc?.organization,
    });
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('Users retrieved successfully', users)
    );
  });

  /**
   * Get User By ID with ownership + schoolId isolation
   * GET /users/:id
   */
  static getUserById = asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const user = await UserService.getUserById(id, req.user!);
    res.status(HTTP_STATUS.OK).json(
      ApiResponse.success('User retrieved successfully', user)
    );
  });
}

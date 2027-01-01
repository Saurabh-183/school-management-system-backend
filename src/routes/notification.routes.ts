import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller.js';
import { authenticateUser } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { idParamSchema } from '../schemas/erp.schema.js';

const router = Router();

// All notification routes require authenticated Bearer token
router.use(authenticateUser);

router.get('/', NotificationController.getNotifications);
router.patch('/read-all', NotificationController.markAllAsRead);
router.patch('/:id/read', validateRequest({ params: idParamSchema }), NotificationController.markAsRead);

export default router;

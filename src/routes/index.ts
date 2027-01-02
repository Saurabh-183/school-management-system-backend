import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import teacherRoutes from './teacher.routes.js';
import sessionRoutes from './session.routes.js';
import adminRoutes from './admin.routes.js';
import notificationRoutes from './notification.routes.js';
import schoolRoutes from './school.routes.js';
import erpRoutes from './erp.routes.js';
import academicRoutes from './academic.routes.js';
import operationsRoutes from './operations.routes.js';
import phase34Routes from './phase34.routes.js';
import uploadRoutes from './upload.routes.js';
import { runSeed } from '../services/seed.service.js';
import { config } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { asyncHandler } from '../utils/async-handler.js';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'OK',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

function timingSafeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const handleSeed = asyncHandler(async (req: Request, res: Response) => {
  if (config.nodeEnv === 'production') {
    throw AppError.forbidden('Forbidden: /seed is disabled in production.');
  }

  if (!config.allowDevSeed) {
    throw AppError.forbidden('Forbidden: /seed requires ALLOW_DEV_SEED=true in development.');
  }

  const providedSecret =
    (typeof req.headers['x-seed-secret'] === 'string' ? req.headers['x-seed-secret'] : '') ||
    (typeof req.query.secret === 'string' ? req.query.secret : '') ||
    (typeof (req.body as { secret?: unknown })?.secret === 'string'
      ? (req.body as { secret: string }).secret
      : '');

  if (!config.seedSecret || !providedSecret || !timingSafeSecretEqual(providedSecret.trim(), config.seedSecret)) {
    throw AppError.forbidden('Forbidden: Missing or invalid SEED_SECRET for /seed.');
  }

  const forceReset = req.query.reset === 'true' || (req.body as { reset?: unknown })?.reset === true;
  const result = await runSeed(forceReset);
  res.status(200).json(result);
});

router.get('/seed', handleSeed);
router.post('/seed', handleSeed);

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/teachers', teacherRoutes);
router.use('/sessions', sessionRoutes);
router.use('/admin', adminRoutes);
router.use('/notifications', notificationRoutes);
router.use('/schools', schoolRoutes);
router.use('/academics', academicRoutes);
router.use('/uploads', uploadRoutes);
router.use('/', operationsRoutes);
router.use('/', phase34Routes);
router.use('/', erpRoutes);

export default router;

import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { Types } from 'mongoose';
import { config } from '../config/env.js';
import { ATTENDANCE_STATUS, ROLES } from '../constants/index.js';
import { User } from '../models/user.model.js';
import { Attendance } from '../models/attendance.model.js';
import { Notification } from '../models/notification.model.js';
import { NotificationService } from './notification.service.js';

export interface MaintenanceJobReport {
  expiredTrialsUpdated: number;
  lowAttendanceAlertsSent: number;
  mode: 'bullmq' | 'cron-fallback';
}

export class QueueService {
  private static queue: Queue | null = null;
  private static worker: Worker | null = null;
  private static redisConn: Redis | null = null;
  private static fallbackTimer: NodeJS.Timeout | null = null;

  /**
   * Expire 72h student trial accounts whose trialExpiresAt has elapsed.
   */
  static async expireTrialAccounts(): Promise<number> {
    const now = new Date();
    const expiredTrials = await User.find({
      isTrial: true,
      accountStatus: 'TRIAL',
      trialExpiresAt: { $lte: now },
    }).select('_id fullName schoolId');

    if (expiredTrials.length === 0) return 0;

    const ids = expiredTrials.map((u) => u._id);
    await User.updateMany(
      { _id: { $in: ids } },
      { $set: { accountStatus: 'EXPIRED', isOnline: false } }
    );

    for (const student of expiredTrials) {
      await NotificationService.createNotification({
        schoolId: student.schoolId || null,
        recipientId: student._id,
        senderName: 'Mentora Trial Watchdog',
        senderRole: 'SYSTEM',
        title: '72-Hour Student Trial Expired',
        message: 'Your 72-hour trial window has ended. Please contact school administration to activate full enrollment.',
        type: 'SYSTEM',
        targetTab: 'student',
      });
    }

    return expiredTrials.length;
  }

  /**
   * Send low-attendance (< threshold %) and same-day absence alerts without spamming duplicates on the same day.
   */
  static async sendDailyAttendanceAlerts(): Promise<number> {
    const threshold = config.lowAttendanceThresholdPct;
    const todayPrefix = new Date().toISOString().split('T')[0];

    const grouped = await Attendance.aggregate<{
      _id: { studentId: Types.ObjectId; schoolId: Types.ObjectId };
      total: number;
      presentOrLate: number;
      absentToday: number;
    }>([
      {
        $group: {
          _id: { studentId: '$studentId', schoolId: '$schoolId' },
          total: { $sum: 1 },
          presentOrLate: {
            $sum: {
              $cond: [
                { $in: ['$status', [ATTENDANCE_STATUS.PRESENT, ATTENDANCE_STATUS.LATE]] },
                1,
                0,
              ],
            },
          },
          absentToday: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', ATTENDANCE_STATUS.ABSENT] },
                    { $eq: [{ $dateToString: { format: '%Y-%m-%d', date: '$date' } }, todayPrefix] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    let alertsSent = 0;

    for (const entry of grouped) {
      const rate = entry.total > 0 ? Math.round((entry.presentOrLate / entry.total) * 100) : 100;
      if (rate >= threshold && entry.absentToday === 0) continue;

      const alertKey = `${entry._id.studentId.toString()}::${todayPrefix}`;
      const alreadySent = await Notification.exists({
        recipientId: entry._id.studentId,
        type: 'ATTENDANCE_ALERT',
        'metadata.alertKey': alertKey,
      });
      if (alreadySent) continue;

      const student = await User.findById(entry._id.studentId).select('fullName schoolId');
      if (!student) continue;

      const title =
        entry.absentToday > 0
          ? `Absence Alert (${todayPrefix})`
          : `Low Attendance Warning (${rate}%)`;
      const message =
        entry.absentToday > 0
          ? `${student.fullName} was marked ABSENT on ${todayPrefix}. Cumulative attendance is ${rate}%.`
          : `Attendance for ${student.fullName} is ${rate}%, below the ${threshold}% school threshold.`;

      await NotificationService.createNotification({
        schoolId: entry._id.schoolId,
        recipientId: entry._id.studentId,
        senderName: 'Mentora Attendance Monitor',
        senderRole: 'SYSTEM',
        title,
        message,
        type: 'ATTENDANCE_ALERT',
        targetTab: 'attendance',
        metadata: { alertKey, rate },
      });
      alertsSent += 1;

      const parents = await User.find({
        schoolId: entry._id.schoolId,
        role: ROLES.PARENT,
        studentIds: entry._id.studentId,
      }).select('_id');

      for (const parent of parents) {
        await NotificationService.createNotification({
          schoolId: entry._id.schoolId,
          recipientId: parent._id,
          senderName: 'Mentora Attendance Monitor',
          senderRole: 'SYSTEM',
          title,
          message,
          type: 'ATTENDANCE_ALERT',
          targetTab: 'parent',
          metadata: { alertKey, rate },
        });
        alertsSent += 1;
      }
    }

    return alertsSent;
  }

  static async runMaintenanceCycle(mode: 'bullmq' | 'cron-fallback' = 'cron-fallback'): Promise<MaintenanceJobReport> {
    const [expiredTrialsUpdated, lowAttendanceAlertsSent] = await Promise.all([
      QueueService.expireTrialAccounts(),
      QueueService.sendDailyAttendanceAlerts(),
    ]);

    return {
      expiredTrialsUpdated,
      lowAttendanceAlertsSent,
      mode,
    };
  }

  static async startWorker(): Promise<{ mode: 'bullmq' | 'cron-fallback' }> {
    if (config.redisUrl) {
      try {
        const connection = new Redis(config.redisUrl, {
          maxRetriesPerRequest: null,
          enableReadyCheck: false,
        });
        QueueService.redisConn = connection;

        const queue = new Queue('mentora-daily-operations', { connection });
        QueueService.queue = queue;

        const worker = new Worker(
          'mentora-daily-operations',
          async () => {
            await QueueService.runMaintenanceCycle('bullmq');
          },
          { connection }
        );
        QueueService.worker = worker;

        await queue.upsertJobScheduler(
          'daily-trial-and-attendance-check',
          { every: config.workerIntervalMs },
          { name: 'maintenance-cycle', data: {} }
        );

        console.log('[QueueService] Started BullMQ worker connected to Redis.');
        return { mode: 'bullmq' };
      } catch (err: unknown) {
        console.warn('[QueueService] Redis unavailable, falling back to cron timer:', err);
      }
    }

    if (!QueueService.fallbackTimer) {
      QueueService.fallbackTimer = setInterval(() => {
        void QueueService.runMaintenanceCycle('cron-fallback').catch((err: unknown) => {
          console.error('[QueueService Fallback Cron Error]', err);
        });
      }, config.workerIntervalMs);
      QueueService.fallbackTimer.unref();
    }

    console.log(`[QueueService] Started fallback scheduler (every ${config.workerIntervalMs}ms).`);
    return { mode: 'cron-fallback' };
  }

  static async stopWorker(): Promise<void> {
    if (QueueService.fallbackTimer) {
      clearInterval(QueueService.fallbackTimer);
      QueueService.fallbackTimer = null;
    }
    if (QueueService.worker) {
      await QueueService.worker.close();
      QueueService.worker = null;
    }
    if (QueueService.queue) {
      await QueueService.queue.close();
      QueueService.queue = null;
    }
    if (QueueService.redisConn) {
      QueueService.redisConn.disconnect();
      QueueService.redisConn = null;
    }
  }
}

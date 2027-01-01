import { createServer } from 'http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { config } from './config/env.js';
import { User } from './models/user.model.js';
import { runSeed } from './services/seed.service.js';
import { RealtimeService } from './services/realtime.service.js';
import { QueueService } from './services/queue.service.js';

const startServer = async () => {
  await connectDB();

  // Auto-seed initial demo data only outside production when ALLOW_DEV_SEED is enabled
  try {
    const userCount = await User.countDocuments();
    if (userCount === 0 && config.nodeEnv !== 'production' && config.allowDevSeed) {
      console.log('[Seed] Database is currently empty. Running auto-seed for demo profiles and initial sessions...');
      const seedRes = await runSeed(false);
      console.log(`[Seed] Auto-seed completed successfully: ${seedRes.counts.users} users, ${seedRes.counts.teachers} teachers, ${seedRes.counts.sessions} sessions created.`);
    } else {
      console.log(`[Seed] Database initialized (${userCount} users). Auto-seed skipped.`);
    }
  } catch (seedErr) {
    console.warn('[Seed Warning] Auto-seed check encountered an issue (non-fatal):', seedErr);
  }

  const app = createApp();
  const httpServer = createServer(app);
  RealtimeService.initRealtime(httpServer);
  await QueueService.startWorker();

  httpServer.listen(config.port, '0.0.0.0', () => {
    console.log(`[Server] Mentora Multi-Tenant ERP API running on port ${config.port} in ${config.nodeEnv} mode`);
    console.log(`[Server] Health check: http://0.0.0.0:${config.port}/health`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`\n[Server] Received ${signal}. Gracefully shutting down...`);
    httpServer.close(async () => {
      console.log('[Server] HTTP server closed.');
      await QueueService.stopWorker();
      await RealtimeService.closeRealtime();
      await mongoose.connection.close(false);
      console.log('[Database] MongoDB connection closed.');
      process.exit(0);
    });

    setTimeout(() => {
      console.error('[Server] Could not close connections in time, forcefully shutting down');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
};

startServer().catch((err) => {
  console.error('[Server Fatal Error]', err);
  process.exit(1);
});

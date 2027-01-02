import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/teacher_booking_db',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret: process.env.JWT_SECRET || 'super-secret-jwt-key-for-teacher-booking-app-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  refreshTokenExpiresInDays: parseInt(process.env.REFRESH_TOKEN_EXPIRES_DAYS || '30', 10),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  allowDevSeed: process.env.ALLOW_DEV_SEED === 'true',
  seedSecret: process.env.SEED_SECRET || '',
  maxActiveDevicesStudent: parseInt(process.env.MAX_ACTIVE_DEVICES_STUDENT || '1', 10),
  maxActiveDevicesStaff: parseInt(process.env.MAX_ACTIVE_DEVICES_STAFF || '3', 10),
  maxActiveDevicesParent: parseInt(process.env.MAX_ACTIVE_DEVICES_PARENT || '3', 10),
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
  rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX || '300', 10),
  authRateLimitMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '25', 10),
  redisUrl: process.env.REDIS_URL || '',
  lowAttendanceThresholdPct: parseInt(process.env.LOW_ATTENDANCE_THRESHOLD_PCT || '75', 10),
  workerIntervalMs: parseInt(process.env.WORKER_INTERVAL_MS || '300000', 10),
  s3: {
    endpoint: process.env.S3_ENDPOINT || '',
    region: process.env.S3_REGION || 'auto',
    bucket: process.env.S3_BUCKET || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    presignPutExpiresSeconds: parseInt(process.env.S3_PRESIGN_PUT_EXPIRES_SECONDS || '300', 10),
    presignGetExpiresSeconds: parseInt(process.env.S3_PRESIGN_GET_EXPIRES_SECONDS || '120', 10),
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'mentora_razorpay_webhook_dev_secret',
  },
};

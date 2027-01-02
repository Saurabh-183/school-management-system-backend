import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import morgan from 'morgan';
import { config } from './config/env.js';
import routes from './routes/index.js';
import { notFoundHandler } from './middlewares/not-found.middleware.js';
import { errorHandler } from './middlewares/error.middleware.js';

export const createApp = (): Application => {
  const app = express();

  // Security headers via Helmet
  app.use(helmet());

  // CORS configuration
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin,
      credentials: true,
    })
  );

  // Body parsers (preserve rawBody on webhook verification)
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Rate limiters (stricter on /auth/*)
  const globalLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    limit: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many requests from this IP. Please try again later.',
    },
  });

  const authLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    limit: config.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many authentication attempts. Please wait before trying again.',
    },
  });

  app.use('/auth', authLimiter);
  app.use('/api/auth', authLimiter);
  app.use(globalLimiter);

  // HTTP logger
  if (config.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  // Welcome route
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      message: 'Welcome to Mentora Multi-Tenant ERP REST API',
      version: '2.0.0',
    });
  });

  // Mount API routes at both root and /api for backward compatibility
  app.use(routes);
  app.use('/api', routes);

  // 404 Handler
  app.use(notFoundHandler);

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
};

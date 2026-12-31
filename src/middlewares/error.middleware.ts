import { Request, Response, NextFunction, ErrorRequestHandler } from 'express';
import { AppError } from '../errors/app-error.js';
import { HTTP_STATUS } from '../constants/index.js';
import { config } from '../config/env.js';

interface MongoDriverError extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
  path?: string;
  value?: unknown;
  errors?: Record<string, { path?: string; message?: string }>;
}

export const errorHandler: ErrorRequestHandler = (
  err: Error | AppError | MongoDriverError,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  let statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR;
  let message = 'Internal Server Error';
  let errors: unknown = undefined;

  const mongoErr = err as MongoDriverError;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (mongoErr.code === 11000) {
    statusCode = HTTP_STATUS.CONFLICT;
    const duplicatedField = Object.keys(mongoErr.keyValue || {})[0] || 'field';
    const duplicatedValue = mongoErr.keyValue ? String(mongoErr.keyValue[duplicatedField]) : '';
    message = `Duplicate value '${duplicatedValue}' for field: '${duplicatedField}'. Must be unique.`;
  } else if (err.name === 'CastError') {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = `Invalid ${mongoErr.path || 'parameter'}: '${String(mongoErr.value ?? '')}'`;
  } else if (err.name === 'ValidationError') {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Database validation failed';
    errors = Object.values(mongoErr.errors || {}).map((item) => ({
      field: item.path || 'unknown',
      message: item.message || 'Validation failed',
    }));
  } else if (err instanceof SyntaxError && 'body' in err) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Malformed JSON in request body';
  } else if (err.message) {
    message = err.message;
  }

  if (config.nodeEnv === 'development' && statusCode === HTTP_STATUS.INTERNAL_SERVER_ERROR) {
    console.error('[Unhandled Server Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors ? { errors } : {}),
    ...(config.nodeEnv === 'development' && err.stack ? { stack: err.stack } : {}),
  });
};

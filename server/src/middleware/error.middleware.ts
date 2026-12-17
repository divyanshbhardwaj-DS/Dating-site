import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../errors.js';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'NOT_FOUND', message: 'API route not found.' });
}

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: err.issues[0]?.message || 'Invalid request.',
      details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
    return;
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: 'FILE_TOO_LARGE',
      message: 'That file is too large for the configured storage limits.',
    });
    return;
  }
  if (err?.name === 'MulterError') {
    res.status(400).json({ error: 'UPLOAD_FAILED', message: err.message || 'File upload failed.' });
    return;
  }

  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' });
    return;
  }

  if (err?.name === 'CastError') {
    res.status(400).json({ error: 'INVALID_IDENTIFIER', message: 'Invalid identifier supplied.' });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: Object.values(err.errors)[0]?.message || 'Validation failed.',
    });
    return;
  }

  if (err?.code === 11000) {
    res.status(409).json({ error: 'CONFLICT', message: 'That resource already exists.' });
    return;
  }

  console.error('Unhandled Server Error:', err?.message || err);
  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred.',
  });
}

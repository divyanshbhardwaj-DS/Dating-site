import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';

function formatZodIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.length ? `${issue.path.join('.')}: ` : '';
  return `${path}${issue.message}`;
}

/**
 * Validate and replace req.body using a Zod schema. Returns a consistent
 * 400 VALIDATION_ERROR payload without leaking internals.
 */
export function validateBody<T extends z.ZodTypeAny>(schema: T): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues;
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          issues[0] ? formatZodIssue(issues[0]) : 'Invalid request body.',
          issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
        )
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

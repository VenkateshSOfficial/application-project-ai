import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { MESSAGES, fieldErrors } from '@shop/shared';
import { AppError } from '../errors.js';

export interface Valid {
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Parsed input from `validate` (never written back to req.query, which is read-only in Express 5). */
    valid?: Valid;
    auth?: { userId: string; firstName: string; tokenHash: string };
  }
}

interface Schemas {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
}

/** Re-validates body, params and query on the server (NFR-002). Unknown keys are stripped. */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    const valid: Valid = {};
    const fields: Record<string, string> = {};
    for (const part of ['body', 'params', 'query'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const input = part === 'body' ? (req.body ?? {}) : req[part];
      const result = schema.safeParse(input);
      if (result.success) valid[part] = result.data;
      else Object.assign(fields, fieldErrors(result.error));
    }
    if (Object.keys(fields).length > 0) {
      return next(new AppError('VALIDATION_ERROR', 400, MESSAGES.VALIDATION_ERROR, fields));
    }
    req.valid = valid;
    next();
  };
}

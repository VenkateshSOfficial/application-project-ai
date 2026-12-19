import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorBody, ErrorCode } from '@shop/shared';
import { MESSAGES } from '@shop/shared';
import { AppError } from '../errors.js';

interface PgLikeError extends Error {
  code?: string;
  constraint?: string;
  table?: string;
  type?: string;
}

const CONNECTIVITY_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'ECONNRESET',
  'EPIPE',
  '57P01',
  '57P02',
  '57P03',
  '57014',
]);

export function isConnectivityError(err: PgLikeError): boolean {
  if (err.code && (CONNECTIVITY_CODES.has(err.code) || err.code.startsWith('08'))) return true;
  const message = err.message ?? '';
  return /timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error/i.test(
    message,
  );
}

function body(code: ErrorCode, message: string, fields?: Record<string, string>): ErrorBody {
  return { error: { code, message, ...(fields ? { fields } : {}) } };
}

/** Maps every failure to a fixed, safe response. Never sends stacks, SQL or paths (NFR-009). */
export const errorHandler: ErrorRequestHandler = (err: PgLikeError, req, res, _next) => {
  const log = (
    req as { log?: { warn: (o: object, m: string) => void; error: (o: object, m: string) => void } }
  ).log;

  if (res.headersSent) {
    res.end();
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json(body(err.code, err.message, err.fields));
    return;
  }
  if (err.type === 'entity.parse.failed') {
    res.status(400).json(body('VALIDATION_ERROR', MESSAGES.MALFORMED_JSON));
    return;
  }
  if (err.type === 'entity.too.large') {
    res.status(413).json(body('PAYLOAD_TOO_LARGE', MESSAGES.PAYLOAD_TOO_LARGE));
    return;
  }
  if (err.code === '23505') {
    log?.warn({ code: err.code, constraint: err.constraint, table: err.table }, 'Unique violation');
    res.status(409).json(body('EMAIL_EXISTS', MESSAGES.EMAIL_EXISTS));
    return;
  }
  if (isConnectivityError(err)) {
    log?.error({ code: err.code }, 'Database unavailable');
    res.status(503).json(body('SERVICE_UNAVAILABLE', MESSAGES.SERVICE_UNAVAILABLE));
    return;
  }
  // pg errors are logged as code, constraint and table only (no detail or parameters).
  if (typeof err.code === 'string' && err.table !== undefined) {
    log?.error({ code: err.code, constraint: err.constraint, table: err.table }, 'Database error');
  } else {
    log?.error({ errName: err.name, errCode: err.code }, 'Unhandled error');
  }
  res.status(500).json(body('INTERNAL_ERROR', MESSAGES.INTERNAL_ERROR));
};

export const apiNotFound: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 404, MESSAGES.NOT_FOUND));
};

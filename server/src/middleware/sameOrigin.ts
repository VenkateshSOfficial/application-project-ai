import type { RequestHandler } from 'express';
import { MESSAGES } from '@shop/shared';
import { AppError } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hasBody(headers: Record<string, string | string[] | undefined>): boolean {
  const length = headers['content-length'];
  return (typeof length === 'string' && Number(length) > 0) || headers['transfer-encoding'] !== undefined;
}

/**
 * CSRF defence (NFR-003, DR-013): every state-changing request must carry an Origin equal to the
 * app origin (a missing Origin is rejected) and, when it has a body, a JSON content type.
 */
export function sameOrigin(appOrigin: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    if (origin !== appOrigin) return next(new AppError('FORBIDDEN_ORIGIN', 403, MESSAGES.FORBIDDEN_ORIGIN));
    if (hasBody(req.headers) && !req.is('application/json')) {
      return next(new AppError('FORBIDDEN_ORIGIN', 403, MESSAGES.FORBIDDEN_ORIGIN));
    }
    next();
  };
}

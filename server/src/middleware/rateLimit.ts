import type { RequestHandler } from 'express';
import { rateLimit, type RateLimitInfo } from 'express-rate-limit';
import { MESSAGES } from '@shop/shared';
import { AppError } from '../errors.js';
import type { RateLimitConfig } from '../config.js';
import type { Logger } from '../logger.js';

export interface AuthRateLimiters {
  login: RequestHandler;
  signup: RequestHandler;
}

/**
 * Per-IP throttles that run before validation and hashing (NFR-003, DR-001).
 * Login counts only failed attempts. State is in memory and per process (ADR-008).
 */
export function authRateLimiters(limits: RateLimitConfig, logger: Logger): AuthRateLimiters {
  const make = (limit: number, windowMs: number, skipSuccessfulRequests: boolean): RequestHandler =>
    rateLimit({
      windowMs,
      limit,
      skipSuccessfulRequests,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res, next) => {
        const info = (req as unknown as { rateLimit?: RateLimitInfo }).rateLimit;
        const resetMs = info?.resetTime ? info.resetTime.getTime() - Date.now() : windowMs;
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(resetMs / 1000))));
        // No identifier is logged (DR-016).
        logger.warn({ event: 'auth.rate_limited', path: req.path }, 'Rate limit reached');
        next(new AppError('RATE_LIMITED', 429, MESSAGES.RATE_LIMITED));
      },
    });
  return {
    login: make(limits.loginMax, limits.loginWindowMs, true),
    signup: make(limits.signupMax, limits.signupWindowMs, false),
  };
}

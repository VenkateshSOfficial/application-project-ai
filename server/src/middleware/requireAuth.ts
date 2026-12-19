import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { MESSAGES } from '@shop/shared';
import { AppError } from '../errors.js';
import type { SessionRepositoryLike } from '../db/repositories/session.repo.js';

export const SESSION_COOKIE = 'sid';
export const SESSION_MAX_AGE_SECONDS = 3600;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isPlausibleToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(value);
}

export function sessionCookieOptions(production: boolean) {
  return { httpOnly: true, sameSite: 'strict' as const, path: '/', secure: production };
}

/** Looks up a live session (expiry is checked in SQL on every request, never extended: FR-035). */
export function requireAuth(sessions: SessionRepositoryLike, production: boolean): RequestHandler {
  return async (req, res, next) => {
    try {
      const token: unknown = req.cookies?.[SESSION_COOKIE];
      if (isPlausibleToken(token)) {
        const tokenHash = hashToken(token);
        const session = await sessions.findLive(tokenHash);
        if (session) {
          req.auth = { userId: session.userId, firstName: session.firstName, tokenHash };
          return next();
        }
      }
      if (token !== undefined) res.clearCookie(SESSION_COOKIE, sessionCookieOptions(production));
      next(new AppError('UNAUTHENTICATED', 401, MESSAGES.UNAUTHENTICATED));
    } catch (err) {
      next(err);
    }
  };
}

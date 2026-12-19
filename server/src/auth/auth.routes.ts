import { Router, type RequestHandler } from 'express';
import { MESSAGES, loginSchema, signupSchema, type LoginInput, type SignupInput } from '@shop/shared';
import type { AuthService } from './auth.service.js';
import type { AuthRateLimiters } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  isPlausibleToken,
  sessionCookieOptions,
} from '../middleware/requireAuth.js';

export function authRoutes(
  service: AuthService,
  limiters: AuthRateLimiters,
  requireAuth: RequestHandler,
  production: boolean,
): Router {
  const router = Router();

  router.post('/signup', limiters.signup, validate({ body: signupSchema }), async (req, res, next) => {
    try {
      await service.signup(req.valid!.body as SignupInput);
      res.status(201).json({ message: MESSAGES.ACCOUNT_CREATED });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', limiters.login, validate({ body: loginSchema }), async (req, res, next) => {
    try {
      const presented: unknown = req.cookies?.[SESSION_COOKIE];
      const { token, user } = await service.login(
        req.valid!.body as LoginInput,
        isPlausibleToken(presented) ? presented : undefined,
      );
      res.cookie(SESSION_COOKIE, token, {
        ...sessionCookieOptions(production),
        maxAge: SESSION_MAX_AGE_SECONDS * 1000,
      });
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token: unknown = req.cookies?.[SESSION_COOKIE];
      if (isPlausibleToken(token)) await service.logout(token);
      res.clearCookie(SESSION_COOKIE, sessionCookieOptions(production));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      res.status(200).json({ user: await service.me(req.auth!.userId) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

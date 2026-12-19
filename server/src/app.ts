import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { MESSAGES } from '@shop/shared';
import { DEFAULT_RATE_LIMITS, type Config, type RateLimitConfig } from './config.js';
import type { Logger } from './logger.js';
import { AppError } from './errors.js';
import { requestId } from './middleware/requestId.js';
import { sameOrigin } from './middleware/sameOrigin.js';
import { authRateLimiters } from './middleware/rateLimit.js';
import { requireAuth } from './middleware/requireAuth.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import { scryptHasher, type PasswordHasher } from './auth/password.js';
import { AuthService } from './auth/auth.service.js';
import { authRoutes } from './auth/auth.routes.js';
import { catalogRoutes } from './catalog/catalog.routes.js';
import { CartService } from './cart/cart.service.js';
import { cartRoutes } from './cart/cart.routes.js';
import { UserRepository, type UserRepositoryLike } from './db/repositories/user.repo.js';
import { SessionRepository, type SessionRepositoryLike } from './db/repositories/session.repo.js';
import { CatalogRepository, type CatalogRepositoryLike } from './db/repositories/catalog.repo.js';
import { CartRepository, type CartRepositoryLike } from './db/repositories/cart.repo.js';
import { mountStaticHost } from './staticHost.js';

export interface Repositories {
  users: UserRepositoryLike;
  sessions: SessionRepositoryLike;
  catalog: CatalogRepositoryLike;
  cart: CartRepositoryLike;
}

export interface AppDeps {
  config: Config;
  pool: Pick<Pool, 'query'>;
  logger: Logger;
  /** Tests lower the limits here instead of using environment variables (DD-001). */
  rateLimits?: Partial<RateLimitConfig>;
  /** Tests may inject fakes. By default repositories use `pool`. */
  repositories?: Partial<Repositories>;
  hasher?: PasswordHasher;
  clientDistDir?: string;
}

export function createApp(deps: AppDeps): Express {
  const { config, pool, logger } = deps;
  const production = config.nodeEnv === 'production';
  const repos: Repositories = {
    users: new UserRepository(pool),
    sessions: new SessionRepository(pool),
    catalog: new CatalogRepository(pool),
    cart: new CartRepository(pool),
    ...deps.repositories,
  };

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy !== undefined) app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:'] },
      },
    }),
  );
  app.use(requestId(logger));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use(sameOrigin(config.appOrigin));

  const limits: RateLimitConfig = { ...DEFAULT_RATE_LIMITS, ...config.rateLimits, ...deps.rateLimits };
  const limiters = authRateLimiters(limits, logger);
  const auth = requireAuth(repos.sessions, production);
  const authService = new AuthService(repos.users, repos.sessions, deps.hasher ?? scryptHasher, logger);

  app.get('/api/health', async (_req, res, next) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (err) {
      next(err);
    }
  });
  app.use('/api/auth', authRoutes(authService, limiters, auth, production));
  app.use('/api', catalogRoutes(repos.catalog, auth));
  app.use('/api/cart', cartRoutes(new CartService(repos.cart), auth));
  app.use('/api', apiNotFound);

  mountStaticHost(app, config.serveClient, logger, deps.clientDistDir);
  app.use((_req, _res, next) => next(new AppError('NOT_FOUND', 404, MESSAGES.NOT_FOUND)));
  app.use(errorHandler);
  return app;
}

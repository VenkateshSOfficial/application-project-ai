import { randomBytes } from 'node:crypto';
import { MESSAGES, type LoginInput, type SignupInput, type UserDto } from '@shop/shared';
import { AppError } from '../errors.js';
import type { Logger } from '../logger.js';
import type { UserRepositoryLike } from '../db/repositories/user.repo.js';
import type { SessionRepositoryLike } from '../db/repositories/session.repo.js';
import { hashToken } from '../middleware/requireAuth.js';
import type { PasswordHasher } from './password.js';

export class AuthService {
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepositoryLike,
    private readonly sessions: SessionRepositoryLike,
    private readonly hasher: PasswordHasher,
    private readonly logger: Logger,
  ) {}

  async signup(input: SignupInput): Promise<void> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.findByEmail(email)) {
      throw new AppError('EMAIL_EXISTS', 409, MESSAGES.EMAIL_EXISTS);
    }
    const passwordHash = await this.hasher.hash(input.password);
    // A concurrent duplicate is caught by the UNIQUE constraint and mapped to 409 by errorHandler.
    await this.users.create({ firstName: input.firstName, lastName: input.lastName, email, passwordHash });
  }

  async login(input: LoginInput, presentedToken?: string): Promise<{ token: string; user: UserDto }> {
    // A session presented at login is deleted first so it cannot be reused (DR-017).
    if (presentedToken) await this.sessions.deleteByHash(hashToken(presentedToken));

    const user = await this.users.findByEmail(input.email.trim().toLowerCase());
    // Verify against a dummy hash when the user is unknown so timing does not reveal existence (FR-006).
    const stored = user ? user.passwordHash : await this.getDummyHash();
    const ok = await this.hasher.verify(input.password, stored);
    if (!user || !ok) {
      this.logger.info({ event: 'auth.login.failure' }, 'Login failed');
      throw new AppError('INVALID_CREDENTIALS', 401, MESSAGES.INVALID_CREDENTIALS);
    }

    await this.sessions.purgeExpired();
    const token = randomBytes(32).toString('base64url');
    await this.sessions.create(hashToken(token), user.id);
    this.logger.info({ event: 'auth.login.success', userId: user.id }, 'Login succeeded');
    return { token, user: { firstName: user.firstName } };
  }

  /** Deletes only the presented session. Idempotent. */
  async logout(token: string, userId?: string): Promise<void> {
    await this.sessions.deleteByHash(hashToken(token));
    this.logger.info({ event: 'auth.logout', userId }, 'Logout');
  }

  async me(userId: string): Promise<UserDto> {
    const user = await this.users.findById(userId);
    if (!user) throw new AppError('UNAUTHENTICATED', 401, MESSAGES.UNAUTHENTICATED);
    return { firstName: user.firstName };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }
}

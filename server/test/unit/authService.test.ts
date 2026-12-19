import { beforeEach, describe, expect, it } from 'vitest';
import { MESSAGES } from '@shop/shared';
import { AuthService } from '../../src/auth/auth.service.js';
import { AppError } from '../../src/errors.js';
import { hashToken } from '../../src/middleware/requireAuth.js';
import { captureLogger, fakeHasher, FakeStore } from '../support/fakes.js';

const signup = {
  firstName: 'Asha',
  lastName: 'Rao',
  email: 'Asha@Example.com',
  password: 'example-pass1',
  confirmPassword: 'example-pass1',
};

describe('AuthService with fake repositories', () => {
  let store: FakeStore;
  let service: AuthService;
  let lines: string[];

  beforeEach(() => {
    store = new FakeStore();
    const repos = store.repositories();
    const cap = captureLogger('info');
    lines = cap.lines;
    service = new AuthService(repos.users, repos.sessions, fakeHasher, cap.logger);
  });

  it('signs up with a normalised email and a hash (never the plain password)', async () => {
    await service.signup(signup);
    expect(store.users).toHaveLength(1);
    expect(store.users[0]!.email).toBe('asha@example.com');
    expect(store.users[0]!.passwordHash).not.toContain('example-pass1');
  });

  it('rejects a duplicate email with 409 EMAIL_EXISTS (AC-004)', async () => {
    await service.signup(signup);
    await expect(service.signup({ ...signup, email: 'ASHA@example.com' })).rejects.toMatchObject({
      code: 'EMAIL_EXISTS',
      status: 409,
    });
  });

  it('logs in and creates an opaque session whose hash (not the token) is stored', async () => {
    await service.signup(signup);
    const { token, user } = await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    expect(user).toEqual({ firstName: 'Asha' });
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(store.sessions.has(hashToken(token))).toBe(true);
    expect(store.sessions.has(token)).toBe(false);
    expect(lines.join('')).toContain('auth.login.success');
  });

  it('gives the same error for an unknown email and a wrong password (FR-006, AC-007)', async () => {
    await service.signup(signup);
    const wrong = await service
      .login({ email: 'asha@example.com', password: 'example-wrong1' })
      .catch((e: unknown) => e);
    const unknown = await service
      .login({ email: 'nobody@example.com', password: 'example-pass1' })
      .catch((e: unknown) => e);
    for (const e of [wrong, unknown]) {
      expect(e).toBeInstanceOf(AppError);
      expect(e).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        status: 401,
        message: MESSAGES.INVALID_CREDENTIALS,
      });
    }
    const out = lines.join('');
    expect(out).toContain('auth.login.failure');
    expect(out).not.toContain('nobody@example.com');
  });

  it('deletes a presented session before creating a new one (DR-017)', async () => {
    await service.signup(signup);
    const first = await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    const second = await service.login({ email: 'asha@example.com', password: 'example-pass1' }, first.token);
    expect(store.sessions.has(hashToken(first.token))).toBe(false);
    expect(store.sessions.has(hashToken(second.token))).toBe(true);
  });

  it('logout deletes only the presented session and is idempotent', async () => {
    await service.signup(signup);
    const a = await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    const b = await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    await service.logout(a.token);
    await service.logout(a.token);
    expect(store.sessions.has(hashToken(a.token))).toBe(false);
    expect(store.sessions.has(hashToken(b.token))).toBe(true);
    expect(lines.join('')).toContain('auth.logout');
  });

  it('purges expired sessions on login', async () => {
    await service.signup(signup);
    const a = await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    store.expireAll();
    await service.login({ email: 'asha@example.com', password: 'example-pass1' });
    expect(store.sessions.has(hashToken(a.token))).toBe(false);
  });

  it('me returns the first name, or 401 for an unknown user', async () => {
    await service.signup(signup);
    expect(await service.me(store.users[0]!.id)).toEqual({ firstName: 'Asha' });
    await expect(service.me('00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ status: 401 });
  });
});

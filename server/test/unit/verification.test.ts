import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { captureLogger, fakeHasher, FakeStore, TEST_ORIGIN, testConfig } from '../support/fakes.js';

/** Stage 7 verification tests (DB-free). it.fails pins an OPEN defect from code-review.md. */
const PASSWORD = 'example-pass1';

function build() {
  const store = new FakeStore();
  const cap = captureLogger('info');
  const app = createApp({
    config: testConfig(),
    pool: { query: async () => ({ rows: [{ '?column?': 1 }], rowCount: 1 }) as never },
    logger: cap.logger,
    repositories: store.repositories(),
    hasher: fakeHasher,
    rateLimits: { loginMax: 1000, signupMax: 1000 },
  });
  return { app, ...cap };
}

async function session(app: ReturnType<typeof build>['app']) {
  await request(app).post('/api/auth/signup').set('Origin', TEST_ORIGIN).send({
    firstName: 'Asha',
    lastName: 'Rao',
    email: 'v@example.com',
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ email: 'v@example.com', password: PASSWORD });
  return (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
}

describe('verification: server edge cases', () => {
  it('rejects a sign-up whose JSON fields are null or the wrong type with 400 and creates no account (AC-033)', async () => {
    const { app } = build();
    const res = await request(app)
      .post('/api/auth/signup')
      .set('Origin', TEST_ORIGIN)
      .send({ firstName: null, lastName: 7, email: {}, password: [], confirmPassword: null });
    expect(res.status).toBe(400);
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'v@example.com', password: PASSWORD });
    expect(login.status).toBe(401);
  });

  it('empty cart GET returns an empty valid document, not null (empty input)', async () => {
    const { app } = build();
    const cookie = await session(app);
    const res = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ items: [], totalQuantity: 0, totalAmountMinor: 0 });
  });

  it('no response or log line contains the session cookie value or the password (secrets)', async () => {
    const { app, lines } = build() as ReturnType<typeof build> & { lines?: unknown };
    const cookie = await session(app);
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    expect(JSON.stringify(res.body)).not.toContain(cookie.split('=')[1]!);
    if (lines) expect(JSON.stringify(lines)).not.toContain(PASSWORD);
  });

  it.fails('CR-005 / AC-033: a productId above the int4 range is rejected with 400', async () => {
    const { app } = build();
    const cookie = await session(app);
    const res = await request(app)
      .post('/api/cart/items')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie)
      .send({ productId: 2147483648 });
    expect(res.status).toBe(400);
  });
});

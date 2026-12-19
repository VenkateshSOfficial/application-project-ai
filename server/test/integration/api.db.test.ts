import request from 'supertest';
import type pg from 'pg';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { seedCatalog } from '../../src/db/seed.js';
import { hashToken } from '../../src/middleware/requireAuth.js';
import { findProductId, loadAllFixtures } from '../fixtures/index.js';
import { TEST_DB_ENABLED, createTestPool, expireSession, resetData } from '../setup/testDb.js';
import { captureLogger, fakeHasher, TEST_ORIGIN, testConfig } from '../support/fakes.js';

const PASSWORD = 'example-pass1';
const body = {
  firstName: 'Asha',
  lastName: 'Rao',
  email: 'asha@example.com',
  password: PASSWORD,
  confirmPassword: PASSWORD,
};

// Not Run (skipped) when TEST_DATABASE_URL is missing. Never counted as passed.
describe.skipIf(!TEST_DB_ENABLED)('HTTP API against a real _test PostgreSQL', () => {
  let pool: pg.Pool;
  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await resetData(pool);
    await seedCatalog(pool);
    await loadAllFixtures(pool);
  });

  const build = (
    opts: {
      rateLimits?: { loginMax?: number; signupMax?: number };
      real?: boolean;
      logger?: ReturnType<typeof captureLogger>;
    } = {},
  ) => {
    const cap = opts.logger ?? captureLogger();
    const app = createApp({
      config: testConfig(),
      pool,
      logger: cap.logger,
      hasher: opts.real ? undefined : fakeHasher,
      rateLimits: { loginMax: 1000, signupMax: 1000, ...opts.rateLimits },
    });
    return { app, ...cap };
  };
  const post = (app: Express, path: string, b?: object) =>
    request(app).post(path).set('Origin', TEST_ORIGIN).send(b);
  const cookieOf = (res: request.Response) =>
    (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  async function login(app: Express) {
    await post(app, '/api/auth/signup', body);
    return cookieOf(await post(app, '/api/auth/login', { email: body.email, password: PASSWORD }));
  }

  it('health returns ok with a database; a failing pool returns 503 (AC-035)', async () => {
    const { app } = build();
    expect((await request(app).get('/api/health')).body).toEqual({ status: 'ok' });
    const failing = createApp({
      config: testConfig(),
      pool: {
        query: async () => {
          throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
        },
      } as never,
      logger: captureLogger().logger,
    });
    expect((await request(failing).get('/api/health')).status).toBe(503);
  });

  it('sign-up 201, duplicate 409 including a concurrent race (AC-003, AC-004)', async () => {
    const { app } = build();
    expect((await post(app, '/api/auth/signup', body)).status).toBe(201);
    expect((await post(app, '/api/auth/signup', body)).status).toBe(409);
    const racers = await Promise.all(
      [1, 2, 3].map(() => post(app, '/api/auth/signup', { ...body, email: 'race@example.com' })),
    );
    const codes = racers.map((r) => r.status).sort();
    expect(codes).toEqual([201, 409, 409]);
  });

  it('login, me, logout, same message for wrong password and unknown user (AC-006, AC-007, AC-016, AC-019)', async () => {
    const { app } = build();
    const cookie = await login(app);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).body).toEqual({
      user: { firstName: 'Asha' },
    });
    const wrong = await post(app, '/api/auth/login', { email: body.email, password: 'example-wrong1' });
    const unknown = await post(app, '/api/auth/login', { email: 'x@example.com', password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect((await post(app, '/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('expiry via expireSession returns 401 and clears the cookie; expires_at is never extended (FR-035, AC-032)', async () => {
    const { app } = build();
    const cookie = await login(app);
    const token = cookie.split('=')[1]!;
    const tokenHash = hashToken(token);
    const read = async () =>
      (await pool.query('SELECT expires_at FROM sessions WHERE token_hash = $1', [tokenHash])).rows[0];
    const before = await read();
    for (let i = 0; i < 3; i += 1) await request(app).get('/api/categories').set('Cookie', cookie);
    expect(await read()).toEqual(before);
    await expireSession(pool, { tokenHash });
    const res = await request(app).get('/api/categories').set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(String((res.headers['set-cookie'] as unknown as string[])[0])).toMatch(/sid=;/);
  });

  it('deletes a presented session at login (DR-017)', async () => {
    const { app } = build();
    const first = await login(app);
    const second = cookieOf(
      await post(app, '/api/auth/login', { email: body.email, password: PASSWORD }).set('Cookie', first),
    );
    expect(first).not.toBe(second);
    expect((await request(app).get('/api/auth/me').set('Cookie', first)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Cookie', second)).status).toBe(200);
  });

  it('429 with Retry-After on login and sign-up, and 403 for wrong or missing Origin (NFR-003)', async () => {
    const { app } = build({ rateLimits: { loginMax: 2, signupMax: 2 } });
    for (let i = 0; i < 2; i += 1)
      await post(app, '/api/auth/login', { email: 'x@example.com', password: 'example-wrong1' });
    const limited = await post(app, '/api/auth/login', {
      email: 'x@example.com',
      password: 'example-wrong1',
    });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    for (let i = 0; i < 2; i += 1)
      await post(app, '/api/auth/signup', { ...body, email: `s${i}@example.com` });
    expect((await post(app, '/api/auth/signup', { ...body, email: 's9@example.com' })).status).toBe(429);
    expect((await request(app).post('/api/cart/items').send({ productId: 1 })).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/cart/items')
          .set('Origin', 'http://evil.example.test')
          .send({ productId: 1 })
      ).status,
    ).toBe(403);
  });

  it('catalog needs a session and filters by category (AC-008, AC-009, AC-025, AC-036)', async () => {
    const { app } = build();
    expect((await request(app).get('/api/products')).status).toBe(401);
    const cookie = await login(app);
    const all = await request(app).get('/api/products').set('Cookie', cookie);
    const mobiles = await request(app).get('/api/products?category=mobiles').set('Cookie', cookie);
    expect(mobiles.body.length).toBeGreaterThanOrEqual(5);
    expect(all.body.length).toBeGreaterThan(mobiles.body.length);
    expect((await request(app).get('/api/products?category=fx-empty').set('Cookie', cookie)).body).toEqual(
      [],
    );
    expect((await request(app).get('/api/products?category=nothing').set('Cookie', cookie)).body).toEqual([]);
    const edge = await request(app).get('/api/products?category=fx-edge').set('Cookie', cookie);
    expect(edge.body.find((p: { slug: string }) => p.slug === 'fx-null-rating').rating).toBeNull();
  });

  it('the 100-product listing is returned within 3 seconds (NFR-005)', async () => {
    const { app } = build();
    const cookie = await login(app);
    const started = Date.now();
    const res = await request(app).get('/api/products?category=fx-bulk').set('Cookie', cookie);
    expect(res.body).toHaveLength(100);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('cart: add, increment one line, cap 409, unknown product 404, other user line 404, isolation, persistence (AC-010..AC-014, AC-034)', async () => {
    const { app } = build();
    const cookie = await login(app);
    const pid = await findProductId(pool, 'mobiles-1');
    const started = Date.now();
    const first = await post(app, '/api/cart/items', { productId: pid }).set('Cookie', cookie);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(first.body.totalQuantity).toBe(1);
    const second = await post(app, '/api/cart/items', { productId: pid }).set('Cookie', cookie);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.items[0].quantity).toBe(2);
    await request(app)
      .patch(`/api/cart/items/${pid}`)
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie)
      .send({ quantity: 99 });
    expect(
      (await post(app, '/api/cart/items', { productId: pid }).set('Cookie', cookie)).body.error.code,
    ).toBe('QUANTITY_LIMIT');
    expect(
      (await post(app, '/api/cart/items', { productId: 2147483000 }).set('Cookie', cookie)).body.error.code,
    ).toBe('PRODUCT_NOT_FOUND');

    await post(app, '/api/auth/signup', { ...body, email: 'other@example.com' });
    const otherCookie = cookieOf(
      await post(app, '/api/auth/login', { email: 'other@example.com', password: PASSWORD }),
    );
    expect((await request(app).get('/api/cart').set('Cookie', otherCookie)).body).toEqual({
      items: [],
      totalQuantity: 0,
      totalAmountMinor: 0,
    });
    const attempt = await request(app)
      .patch(`/api/cart/items/${pid}`)
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', otherCookie)
      .send({ quantity: 1 });
    expect(attempt.status).toBe(404);

    await post(app, '/api/auth/logout').set('Cookie', cookie);
    const again = cookieOf(await post(app, '/api/auth/login', { email: body.email, password: PASSWORD }));
    expect((await request(app).get('/api/cart').set('Cookie', again)).body.totalQuantity).toBe(99);
  });

  describe('security scans (NFR-001, NFR-002, NFR-004, NFR-009)', () => {
    it('plain-text password appears 0 times in the users table, responses and logs; DATABASE_URL value 0 times in logs (AC-018)', async () => {
      const cap = captureLogger('debug');
      const { app } = build({ real: true, logger: cap });
      const secret = 'example-Unique-Pass-7731';
      const b = { ...body, password: secret, confirmPassword: secret };
      const r1 = await post(app, '/api/auth/signup', b);
      const r2 = await post(app, '/api/auth/login', { email: b.email, password: secret });
      const r3 = await post(app, '/api/auth/login', { email: b.email, password: `${secret}x` });
      const rows = JSON.stringify((await pool.query('SELECT * FROM users')).rows);
      const everything =
        JSON.stringify([r1, r2, r3].map((r) => ({ b: r.body, h: r.headers }))) + rows + cap.lines.join('');
      expect(everything).not.toContain(secret);
      expect(cap.lines.join('')).not.toContain(process.env.TEST_DATABASE_URL ?? 'no-url-set');
      expect(rows).toContain('scrypt$');
    }, 30000);

    it('injection strings are data; malformed JSON gives 400; a body over 10 kb gives 413; errors leak nothing', async () => {
      const { app } = build();
      expect(
        (await post(app, '/api/auth/login', { email: "' OR '1'='1' --", password: "' OR '1'='1" })).status,
      ).toBe(401);
      expect(
        (await post(app, '/api/auth/signup', { ...body, firstName: "x'); DELETE FROM users; --" })).status,
      ).toBe(201);
      expect((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(1);
      const bad = await request(app)
        .post('/api/auth/login')
        .set('Origin', TEST_ORIGIN)
        .set('Content-Type', 'application/json')
        .send('{"a":');
      expect(bad.status).toBe(400);
      expect((await post(app, '/api/auth/signup', { ...body, firstName: 'x'.repeat(11000) })).status).toBe(
        413,
      );
      const cookie = await login(app).catch(() => '');
      for (const res of [bad, await request(app).get('/api/nope').set('Cookie', cookie)]) {
        expect(JSON.stringify(res.body)).not.toMatch(/SELECT|INSERT|stack|node_modules|\.ts/);
      }
    });
  });
});

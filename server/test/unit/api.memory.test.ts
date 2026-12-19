import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { MAX_LINE_QUANTITY } from '@shop/shared';
import { createApp } from '../../src/app.js';
import { captureLogger, fakeHasher, FakeStore, TEST_ORIGIN, testConfig } from '../support/fakes.js';

/**
 * Full HTTP flows through createApp with in-memory repositories (no database).
 * These do NOT replace the DB-backed integration suites, which stay Not Run without TEST_DATABASE_URL.
 */
const PASSWORD = 'example-pass1';
const signupBody = {
  firstName: 'Asha',
  lastName: 'Rao',
  email: 'asha@example.com',
  password: PASSWORD,
  confirmPassword: PASSWORD,
};

function build(overrides: { rateLimits?: Parameters<typeof createApp>[0]['rateLimits'] } = {}) {
  const store = new FakeStore();
  const cap = captureLogger('info');
  const app = createApp({
    config: testConfig(),
    pool: { query: async () => ({ rows: [{ '?column?': 1 }], rowCount: 1 }) as never },
    logger: cap.logger,
    repositories: store.repositories(),
    hasher: fakeHasher,
    rateLimits: { loginMax: 1000, signupMax: 1000, ...overrides.rateLimits },
  });
  return { app, store, ...cap };
}

const post = (app: Express, path: string, body?: object) =>
  request(app).post(path).set('Origin', TEST_ORIGIN).send(body);

async function loginAs(app: Express, email = 'asha@example.com') {
  const res = await post(app, '/api/auth/login', { email, password: PASSWORD });
  const cookie = (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0]?.split(';')[0];
  return { res, cookie: cookie ?? '' };
}

describe('auth over HTTP', () => {
  let ctx: ReturnType<typeof build>;
  beforeEach(() => {
    ctx = build();
  });

  it('signs up (201), then rejects a duplicate (409) (AC-003, AC-004)', async () => {
    const ok = await post(ctx.app, '/api/auth/signup', signupBody);
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ message: 'Account created. Please log in.' });
    const dup = await post(ctx.app, '/api/auth/signup', signupBody);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('returns 400 with field messages for invalid sign-up and never writes (AC-021, AC-033)', async () => {
    const res = await post(ctx.app, '/api/auth/signup', {
      ...signupBody,
      email: 'bad',
      confirmPassword: 'other1234',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.email).toBeDefined();
    expect(res.body.error.fields.confirmPassword).toBeDefined();
    expect(ctx.store.users).toHaveLength(0);
  });

  it('logs in with an HttpOnly, SameSite=Strict, 1 hour cookie (AC-006)', async () => {
    await post(ctx.app, '/api/auth/signup', signupBody);
    const { res } = await loginAs(ctx.app);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { firstName: 'Asha' } });
    const header = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(header).toMatch(/^sid=/);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Strict/i);
    expect(header).toMatch(/Max-Age=3600/);
    expect(header).not.toMatch(/Secure/i); // only in production
  });

  it('gives the same 401 for wrong password and unknown user (AC-007, AC-019)', async () => {
    await post(ctx.app, '/api/auth/signup', signupBody);
    const wrong = await post(ctx.app, '/api/auth/login', {
      email: 'asha@example.com',
      password: 'example-wrong1',
    });
    const unknown = await post(ctx.app, '/api/auth/login', {
      email: 'nobody@example.com',
      password: PASSWORD,
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.message).toBe('Invalid username or password');
  });

  it('rejects empty login fields with 400 (AC-005)', async () => {
    const res = await post(ctx.app, '/api/auth/login', { email: '', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toEqual({
      email: 'This field is required',
      password: 'This field is required',
    });
  });

  it('me: 401 without a session, 200 with one (AC-016)', async () => {
    expect((await request(ctx.app).get('/api/auth/me')).status).toBe(401);
    await post(ctx.app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(ctx.app);
    const me = await request(ctx.app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: { firstName: 'Asha' } });
  });

  it('logout clears the cookie, deletes the session, and is idempotent (FR-021)', async () => {
    await post(ctx.app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(ctx.app);
    const out = await post(ctx.app, '/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect(ctx.store.sessions.size).toBe(0);
    expect((await request(ctx.app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect((await post(ctx.app, '/api/auth/logout')).status).toBe(204);
  });

  it('an expired session returns 401 and clears the cookie; expiry is fixed, not sliding (FR-035, AC-032)', async () => {
    await post(ctx.app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(ctx.app);
    const before = [...ctx.store.sessions.values()][0]!.expiresAt;
    for (let i = 0; i < 3; i += 1) await request(ctx.app).get('/api/auth/me').set('Cookie', cookie);
    expect([...ctx.store.sessions.values()][0]!.expiresAt).toBe(before);
    ctx.store.expireAll();
    const res = await request(ctx.app).get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
    expect(String((res.headers['set-cookie'] as unknown as string[])?.[0])).toMatch(/sid=;/);
  });

  it('ignores a malformed session cookie', async () => {
    const res = await request(ctx.app).get('/api/auth/me').set('Cookie', 'sid=%00%00; x=1');
    expect(res.status).toBe(401);
  });
});

describe('CSRF, body limits and unknown routes (NFR-003, NFR-002, NFR-009)', () => {
  it('rejects mutations without or with a wrong Origin (403)', async () => {
    const { app } = build();
    const none = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' });
    expect(none.status).toBe(403);
    expect(none.body.error.code).toBe('FORBIDDEN_ORIGIN');
    const wrong = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://evil.example.test')
      .send({ email: 'a@b.co', password: 'x' });
    expect(wrong.status).toBe(403);
  });
  it('returns 400 for malformed JSON and 413 for a body over 10 kb', async () => {
    const { app } = build();
    const bad = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(bad.status).toBe(400);
    const big = await post(app, '/api/auth/signup', { ...signupBody, firstName: 'x'.repeat(11000) });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
  it('returns JSON 404 for unknown API routes, and has no checkout, order or payment routes (FR-033)', async () => {
    const { app } = build();
    for (const path of ['/api/nope', '/api/checkout', '/api/payment', '/api/order', '/api/orders']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
  it('sets security headers including a CSP and exposes a server generated request id', async () => {
    const { app } = build();
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('rate limiting (NFR-003, DR-001)', () => {
  it('returns 429 with Retry-After on repeated failed logins and on sign-up bursts', async () => {
    const { app } = build({ rateLimits: { loginMax: 2, signupMax: 2 } });
    for (let i = 0; i < 2; i += 1) {
      expect(
        (await post(app, '/api/auth/login', { email: 'x@y.co', password: 'example-wrong1' })).status,
      ).toBe(401);
    }
    const limited = await post(app, '/api/auth/login', { email: 'x@y.co', password: 'example-wrong1' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeDefined();
    for (let i = 0; i < 2; i += 1) {
      await post(app, '/api/auth/signup', { ...signupBody, email: `u${i}@example.com` });
    }
    expect((await post(app, '/api/auth/signup', { ...signupBody, email: 'u9@example.com' })).status).toBe(
      429,
    );
  });
});

describe('catalog over HTTP (FR-015..FR-017, FR-020, AC-008, AC-009, AC-036)', () => {
  it('requires a session', async () => {
    const { app } = build();
    expect((await request(app).get('/api/categories')).status).toBe(401);
    expect((await request(app).get('/api/products')).status).toBe(401);
  });
  it('lists categories, all products, a category filter, an empty category, an unknown slug and a bad slug', async () => {
    const { app } = build();
    await post(app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(app);
    const get = (p: string) => request(app).get(p).set('Cookie', cookie);
    expect((await get('/api/categories')).body.map((c: { slug: string }) => c.slug)).toEqual([
      'mobiles',
      'laptops',
      'empty-cat',
    ]);
    expect((await get('/api/products')).body).toHaveLength(3);
    const mobiles = await get('/api/products?category=mobiles');
    expect(mobiles.body).toHaveLength(2);
    expect(mobiles.body.find((p: { slug: string }) => p.slug === 'm-2')).toMatchObject({
      rating: null,
      imageUrl: null,
    });
    expect((await get('/api/products?category=empty-cat')).body).toEqual([]);
    expect((await get('/api/products?category=unknown')).body).toEqual([]);
    expect((await get('/api/products?category=Bad%20Slug')).status).toBe(400);
  });
});

describe('cart over HTTP (FR-023..FR-030, AC-010..AC-014, AC-029, AC-034)', () => {
  async function loggedIn(app: Express, email: string) {
    await post(app, '/api/auth/signup', { ...signupBody, email });
    return (await loginAs(app, email)).cookie;
  }

  it('requires a session', async () => {
    const { app } = build();
    expect((await request(app).get('/api/cart')).status).toBe(401);
    expect((await post(app, '/api/cart/items', { productId: 1 })).status).toBe(401);
  });

  it('starts empty with totals 0, adds, increments one line, updates and removes', async () => {
    const { app } = build();
    const cookie = await loggedIn(app, 'a@example.com');
    const empty = await request(app).get('/api/cart').set('Cookie', cookie);
    expect(empty.body).toEqual({ items: [], totalQuantity: 0, totalAmountMinor: 0 });

    await post(app, '/api/cart/items', { productId: 1 }).set('Cookie', cookie);
    const two = await post(app, '/api/cart/items', { productId: 1 }).set('Cookie', cookie);
    expect(two.body.items).toHaveLength(1);
    expect(two.body.items[0]).toMatchObject({ productId: 1, quantity: 2, lineTotalMinor: 3999800 });
    expect(two.body.totalQuantity).toBe(2);

    const patched = await request(app)
      .patch('/api/cart/items/1')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie)
      .send({ quantity: 5 });
    expect(patched.body.totalQuantity).toBe(5);
    const removed = await request(app)
      .delete('/api/cart/items/1')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie);
    expect(removed.body).toEqual({ items: [], totalQuantity: 0, totalAmountMinor: 0 });
  });

  it('returns 409 QUANTITY_LIMIT at 99 and 404 for an unknown product', async () => {
    const { app } = build();
    const cookie = await loggedIn(app, 'a@example.com');
    await request(app)
      .post('/api/cart/items')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie)
      .send({ productId: 1 });
    await request(app)
      .patch('/api/cart/items/1')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie)
      .send({ quantity: MAX_LINE_QUANTITY });
    const over = await post(app, '/api/cart/items', { productId: 1 }).set('Cookie', cookie);
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('QUANTITY_LIMIT');
    const missing = await post(app, '/api/cart/items', { productId: 999 }).set('Cookie', cookie);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('validates input: quantity 0, 100, non-integer ids and bad types give 400 (AC-029, AC-033)', async () => {
    const { app } = build();
    const cookie = await loggedIn(app, 'a@example.com');
    await post(app, '/api/cart/items', { productId: 1 }).set('Cookie', cookie);
    const patch = (id: string, body: object) =>
      request(app).patch(`/api/cart/items/${id}`).set('Origin', TEST_ORIGIN).set('Cookie', cookie).send(body);
    expect((await patch('1', { quantity: 0 })).status).toBe(400);
    expect((await patch('1', { quantity: 100 })).status).toBe(400);
    expect((await patch('abc', { quantity: 2 })).status).toBe(400);
    expect((await post(app, '/api/cart/items', { productId: '1' }).set('Cookie', cookie)).status).toBe(400);
    expect((await post(app, '/api/cart/items', { productId: -1 }).set('Cookie', cookie)).status).toBe(400);
    expect((await patch('2', { quantity: 2 })).status).toBe(404); // not in this cart
  });

  it('isolates carts between users and persists across logout and login (AC-014, AC-034)', async () => {
    const { app } = build();
    const a = await loggedIn(app, 'a@example.com');
    const b = await loggedIn(app, 'b@example.com');
    await post(app, '/api/cart/items', { productId: 1 }).set('Cookie', a);
    expect((await request(app).get('/api/cart').set('Cookie', b)).body.items).toEqual([]);
    const other = await request(app)
      .patch('/api/cart/items/1')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', b)
      .send({ quantity: 7 });
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe('CART_ITEM_NOT_FOUND');
    expect(
      (await request(app).delete('/api/cart/items/1').set('Origin', TEST_ORIGIN).set('Cookie', b)).status,
    ).toBe(404);
    expect((await request(app).get('/api/cart').set('Cookie', a)).body.totalQuantity).toBe(1);

    await post(app, '/api/auth/logout').set('Cookie', a);
    const again = await loginAs(app, 'a@example.com');
    expect((await request(app).get('/api/cart').set('Cookie', again.cookie)).body.totalQuantity).toBe(1);
  });
});

describe('security scans over logs and responses (NFR-001, NFR-004, AC-018)', () => {
  it('the plain-text password appears 0 times in responses, stored data and logs', async () => {
    const { app, store, lines } = build();
    const secret = 'example-Unique-Pass-7731';
    const body = { ...signupBody, password: secret, confirmPassword: secret };
    const responses = [
      await post(app, '/api/auth/signup', body),
      await post(app, '/api/auth/login', { email: body.email, password: secret }),
      await post(app, '/api/auth/login', { email: body.email, password: `${secret}-wrong` }),
      await post(app, '/api/auth/signup', { ...body, confirmPassword: 'mismatch-1' }),
    ];
    const haystack =
      JSON.stringify(responses.map((r) => ({ b: r.body, h: r.headers }))) +
      JSON.stringify(store.users) +
      lines.join('');
    expect(haystack).not.toContain(secret);
  });

  it('SQL-injection style input is treated as data', async () => {
    const { app } = build();
    const res = await post(app, '/api/auth/login', { email: "' OR '1'='1", password: "' OR '1'='1" });
    expect(res.status).toBe(401);
    const res2 = await post(app, '/api/auth/signup', { ...signupBody, firstName: "Robert'); --" });
    expect(res2.status).toBe(201);
  });

  it('error bodies never include stacks, SQL or file paths', async () => {
    const store = new FakeStore();
    const repos = store.repositories();
    repos.catalog.listCategories = async () => {
      throw new Error('relation "categories" does not exist at C:\\app\\server\\src\\db.ts');
    };
    const app = createApp({
      config: testConfig(),
      pool: { query: async () => ({ rows: [], rowCount: 0 }) as never },
      logger: captureLogger().logger,
      repositories: repos,
      hasher: fakeHasher,
      rateLimits: { loginMax: 100, signupMax: 100 },
    });
    await post(app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(app);
    const res = await request(app).get('/api/categories').set('Cookie', cookie);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/relation|C:\\|\.ts|stack/);
    expect(res.body.error.message).toBe('Something went wrong. Please try again.');
  });
});

describe('database outage (NFR-009, AC-035)', () => {
  it('health and a query route return 503 SERVICE_UNAVAILABLE when the pool fails', async () => {
    const store = new FakeStore();
    const repos = store.repositories();
    repos.catalog.listCategories = async () => {
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    };
    const failing = {
      query: async () => {
        throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
      },
    };
    const app = createApp({
      config: testConfig(),
      pool: failing as never,
      logger: captureLogger().logger,
      repositories: repos,
      hasher: fakeHasher,
      rateLimits: { loginMax: 100, signupMax: 100 },
    });
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(503);
    expect(health.body.error.code).toBe('SERVICE_UNAVAILABLE');
    await post(app, '/api/auth/signup', signupBody);
    const { cookie } = await loginAs(app);
    const cats = await request(app).get('/api/categories').set('Cookie', cookie);
    expect(cats.status).toBe(503);
    expect(JSON.stringify(cats.body)).not.toContain('127.0.0.1');
  });
});

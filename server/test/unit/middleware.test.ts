import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/errors.js';
import { apiNotFound, errorHandler } from '../../src/middleware/errorHandler.js';
import { sameOrigin } from '../../src/middleware/sameOrigin.js';
import { validate } from '../../src/middleware/validate.js';
import { authRateLimiters } from '../../src/middleware/rateLimit.js';
import { DEFAULT_RATE_LIMITS } from '../../src/config.js';
import { captureLogger, TEST_ORIGIN } from '../support/fakes.js';

function appWith(setup: (app: express.Express) => void) {
  const app = express();
  app.use(express.json({ limit: '10kb' }));
  setup(app);
  app.use(errorHandler);
  return app;
}

describe('errorHandler (NFR-009)', () => {
  const throwing = (err: unknown) =>
    appWith((app) => {
      app.get('/boom', (_req, _res, next) => next(err));
    });

  it('maps AppError with its code, status, fixed message and fields', async () => {
    const res = await request(throwing(new AppError('VALIDATION_ERROR', 400, 'Fixed', { a: 'b' }))).get(
      '/boom',
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: 'Fixed', fields: { a: 'b' } } });
  });

  it('maps malformed JSON to 400 and oversized bodies to 413 with no internals', async () => {
    const app = appWith((a) => a.post('/x', (_req, res) => void res.json({ ok: true })));
    const bad = await request(app).post('/x').set('Content-Type', 'application/json').send('{"a":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(bad.body)).not.toMatch(/SyntaxError|JSON|at /);
    const big = await request(app)
      .post('/x')
      .set('Content-Type', 'application/json')
      .send({ a: 'x'.repeat(12000) });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('maps pg unique violations to 409 EMAIL_EXISTS', async () => {
    const res = await request(
      throwing(Object.assign(new Error('dup'), { code: '23505', constraint: 'c', table: 't' })),
    ).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  it.each([
    ['ECONNREFUSED', new Error('connect ECONNREFUSED 127.0.0.1:5432'), 'ECONNREFUSED'],
    ['08006', new Error('conn failure'), '08006'],
    ['57P01', new Error('terminating'), '57P01'],
    ['57014', new Error('statement timeout'), '57014'],
  ])('maps database connectivity failure %s to 503', async (_n, err, code) => {
    const res = await request(throwing(Object.assign(err, { code }))).get('/boom');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('127.0.0.1');
  });

  it('maps a pool acquire timeout (no code) to 503', async () => {
    const res = await request(throwing(new Error('timeout exceeded when trying to connect'))).get('/boom');
    expect(res.status).toBe(503);
  });

  it('maps unknown errors to 500 with a generic message and no stack, SQL or path', async () => {
    const err = new Error('SELECT * FROM users WHERE password = C:\\secret\\path');
    const res = await request(throwing(err)).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/SELECT|secret|stack| at /);
  });

  it('returns 404 NOT_FOUND JSON for unknown API routes', async () => {
    const app = express();
    app.use('/api', apiNotFound);
    app.use(errorHandler);
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('logs pg errors as code, constraint and table only', async () => {
    const { logger, lines } = captureLogger('info');
    const app = express();
    app.use((req, _res, next) => {
      (req as unknown as { log: unknown }).log = logger;
      next();
    });
    app.get('/boom', (_req, _res, next) =>
      next(
        Object.assign(new Error('insert failed'), {
          code: '23514',
          constraint: 'cart_items_quantity_check',
          table: 'cart_items',
          detail: 'Failing row contains (secret-detail-value)',
        }),
      ),
    );
    app.use(errorHandler);
    await request(app).get('/boom');
    const out = lines.join('');
    expect(out).toContain('23514');
    expect(out).toContain('cart_items_quantity_check');
    expect(out).not.toContain('secret-detail-value');
  });
});

describe('sameOrigin (NFR-003, DR-013)', () => {
  const app = appWith((a) => {
    a.use(sameOrigin(TEST_ORIGIN));
    a.get('/g', (_req, res) => void res.json({ ok: true }));
    a.post('/p', (_req, res) => void res.json({ ok: true }));
    a.delete('/d', (_req, res) => void res.json({ ok: true }));
  });

  it('allows GET without Origin', async () => {
    expect((await request(app).get('/g')).status).toBe(200);
  });
  it('rejects a mutation with a missing Origin', async () => {
    const res = await request(app).post('/p').send({ a: 1 });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
  });
  it('rejects a mutation with a wrong Origin', async () => {
    const res = await request(app).post('/p').set('Origin', 'http://evil.example.test').send({ a: 1 });
    expect(res.status).toBe(403);
  });
  it('allows a JSON mutation with the right Origin', async () => {
    expect((await request(app).post('/p').set('Origin', TEST_ORIGIN).send({ a: 1 })).status).toBe(200);
  });
  it('rejects a body that is not JSON', async () => {
    const res = await request(app)
      .post('/p')
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'text/plain')
      .send('hello');
    expect(res.status).toBe(403);
  });
  it('does not require a content type when there is no body (DELETE)', async () => {
    expect((await request(app).delete('/d').set('Origin', TEST_ORIGIN)).status).toBe(200);
    expect((await request(app).delete('/d')).status).toBe(403);
  });
});

describe('validate', () => {
  const schema = z.object({ n: z.number().int().min(1), name: z.string().trim().min(1) });
  const app = appWith((a) => {
    a.post('/v', validate({ body: schema }), (req, res) => void res.json(req.valid!.body));
    a.get(
      '/q',
      validate({
        query: z.object({
          c: z
            .string()
            .regex(/^[a-z]+$/)
            .optional(),
        }),
      }),
      (req, res) => void res.json(req.valid!.query),
    );
  });

  it('stores parsed data on req.valid and strips unknown keys', async () => {
    const res = await request(app).post('/v').send({ n: 2, name: ' x ', extra: 1 });
    expect(res.body).toEqual({ n: 2, name: 'x' });
  });
  it('returns 400 with per-field messages, and treats a missing body as empty', async () => {
    const res = await request(app).post('/v').send({ n: 0 });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['n', 'name']);
    expect((await request(app).post('/v')).status).toBe(400);
  });
  it('validates query without writing to req.query', async () => {
    expect((await request(app).get('/q?c=abc')).body).toEqual({ c: 'abc' });
    expect((await request(app).get('/q?c=ABC')).status).toBe(400);
    expect((await request(app).get('/q')).body).toEqual({});
  });
});

describe('authRateLimiters (NFR-003, DR-001)', () => {
  it('returns 429 RATE_LIMITED with Retry-After after the limit, counting only failed logins', async () => {
    const { logger, lines } = captureLogger('info');
    const limiters = authRateLimiters({ ...DEFAULT_RATE_LIMITS, loginMax: 2, signupMax: 2 }, logger);
    const app = appWith((a) => {
      a.post('/login', limiters.login, (req, res) => void res.status(req.body.ok ? 200 : 401).json({}));
      a.post('/signup', limiters.signup, (_req, res) => void res.status(201).json({}));
    });
    // Successful logins are not counted
    for (let i = 0; i < 5; i += 1)
      expect((await request(app).post('/login').send({ ok: true })).status).toBe(200);
    expect((await request(app).post('/login').send({ ok: false })).status).toBe(401);
    expect((await request(app).post('/login').send({ ok: false })).status).toBe(401);
    const limited = await request(app).post('/login').send({ ok: false });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    // Sign-up counts every request
    expect((await request(app).post('/signup').send({})).status).toBe(201);
    expect((await request(app).post('/signup').send({})).status).toBe(201);
    expect((await request(app).post('/signup').send({})).status).toBe(429);
    const out = lines.join('');
    expect(out).toContain('auth.rate_limited');
    expect(out).not.toMatch(/@|password/);
  });
});

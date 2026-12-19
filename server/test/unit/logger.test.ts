import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/logger.js';
import { requestId } from '../../src/middleware/requestId.js';
import { captureLogger } from '../support/fakes.js';

describe('logger redaction (NFR-001, NFR-004)', () => {
  it('redacts password fields, cookies and set-cookie', () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (c: string) => void lines.push(c) });
    logger.info(
      {
        body: { password: 'example-secret-1', confirmPassword: 'example-secret-1' },
        password: 'example-secret-1',
      },
      'x',
    );
    logger.info(
      {
        req: { headers: { cookie: 'sid=example-token' } },
        res: { headers: { 'set-cookie': ['sid=example-token'] } },
      },
      'y',
    );
    const out = lines.join('');
    expect(out).not.toContain('example-secret-1');
    expect(out).not.toContain('example-token');
    expect(out).toContain('[Redacted]');
  });
});

describe('requestId middleware (DR-016)', () => {
  const build = () => {
    const { logger, lines } = captureLogger('info');
    const app = express();
    app.use(requestId(logger));
    app.get('/x', (_req, res) => void res.json({ ok: true }));
    return { app, lines };
  };

  it('sets a server generated UUID and ignores a client supplied id', async () => {
    const { app } = build();
    const res = await request(app).get('/x').set('X-Request-Id', 'forged-id-123');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['x-request-id']).not.toContain('forged');
  });

  it('logs the request without cookies or query strings', async () => {
    const { app, lines } = build();
    await request(app).get('/x?token=example-token').set('Cookie', 'sid=example-session');
    const out = lines.join('');
    expect(out).toContain('"url":"/x"');
    expect(out).not.toContain('example-session');
    expect(out).not.toContain('example-token');
  });
});

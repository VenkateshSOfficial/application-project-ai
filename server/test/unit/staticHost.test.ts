import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { StaticHostError } from '../../src/staticHost.js';
import { captureLogger, fakeHasher, FakeStore, testConfig } from '../support/fakes.js';
import type { Config } from '../../src/config.js';

let dist: string;
let empty: string;

beforeAll(() => {
  const root = mkdtempSync(path.join(tmpdir(), 'shop-static-'));
  dist = path.join(root, 'dist');
  empty = path.join(root, 'missing');
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>spa-index</title>');
  writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
});
afterAll(() => {
  rmSync(path.dirname(dist), { recursive: true, force: true });
});

const make = (mode: Config['serveClient'], distDir: string) =>
  createApp({
    config: testConfig({ serveClient: mode }),
    pool: { query: async () => ({ rows: [], rowCount: 0 }) as never },
    logger: captureLogger().logger,
    repositories: new FakeStore().repositories(),
    hasher: fakeHasher,
    clientDistDir: distDir,
  });

describe('static SPA host (FR-001, NFR-009, DR-009)', () => {
  it('serves index.html for non-API deep links and static assets (true)', async () => {
    const app = make('true', dist);
    expect((await request(app).get('/')).text).toContain('spa-index');
    expect((await request(app).get('/cart')).text).toContain('spa-index');
    expect((await request(app).get('/login')).status).toBe(200);
    expect((await request(app).get('/assets/app.js')).text).toContain('console.log');
  });
  it('never falls back to the SPA for /api routes', async () => {
    const res = await request(make('true', dist)).get('/api/unknown');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
  it('auto serves when dist exists and is API only when it does not', async () => {
    expect((await request(make('auto', dist)).get('/cart')).status).toBe(200);
    const apiOnly = await request(make('auto', empty)).get('/cart');
    expect(apiOnly.status).toBe(404);
    expect(apiOnly.body.error.code).toBe('NOT_FOUND');
  });
  it('false is API only even when dist exists', async () => {
    expect((await request(make('false', dist)).get('/')).status).toBe(404);
  });
  it('true aborts startup when the client build is missing', () => {
    expect(() => make('true', empty)).toThrow(StaticHostError);
  });
});

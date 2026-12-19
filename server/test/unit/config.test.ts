import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config.js';

const base = { DATABASE_URL: 'postgres://example-user:example-password@localhost:5432/shop' };

describe('loadConfig (NFR-004)', () => {
  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c.port).toBe(3000);
    expect(c.nodeEnv).toBe('development');
    expect(c.appOrigin).toBe('http://localhost:5173');
    expect(c.trustProxy).toBeUndefined();
    expect(c.serveClient).toBe('auto');
    expect(c.pool).toMatchObject({
      max: 10,
      connectionTimeoutMillis: 3000,
      statementTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    });
    expect(c.rateLimits).toMatchObject({ loginMax: 10, signupMax: 10 });
  });

  it('requires DATABASE_URL and names the variable without echoing a value', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    try {
      loadConfig({ DATABASE_URL: '  ' });
    } catch (e) {
      expect((e as ConfigError).variable).toBe('DATABASE_URL');
    }
  });

  it('never includes the DATABASE_URL value in any error message', () => {
    const secretish = 'postgres://example-user:example-password@localhost:5432/shop';
    for (const env of [
      { ...base, PORT: 'abc' },
      { ...base, TRUST_PROXY: 'true' },
      { ...base, NODE_ENV: 'nope' },
    ]) {
      try {
        loadConfig(env);
      } catch (e) {
        expect((e as Error).message).not.toContain(secretish);
        expect((e as Error).message).not.toContain('example-password');
      }
    }
  });

  it.each(['0', '65536', 'abc', '-1', '3.5'])('rejects PORT=%s', (PORT) => {
    expect(() => loadConfig({ ...base, PORT })).toThrow(/PORT/);
  });

  it('accepts an integer TRUST_PROXY and rejects true, strings and zero', () => {
    expect(loadConfig({ ...base, TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(loadConfig({ ...base, TRUST_PROXY: '' }).trustProxy).toBeUndefined();
    for (const TRUST_PROXY of ['true', 'loopback', '0', '-1', '1.5']) {
      expect(() => loadConfig({ ...base, TRUST_PROXY })).toThrow(/TRUST_PROXY/);
    }
  });

  it('requires APP_ORIGIN in production and normalises it', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/APP_ORIGIN/);
    expect(
      loadConfig({ ...base, NODE_ENV: 'production', APP_ORIGIN: 'https://shop.example.test/' }).appOrigin,
    ).toBe('https://shop.example.test');
    expect(() => loadConfig({ ...base, APP_ORIGIN: 'javascript:alert(1)' })).toThrow(/APP_ORIGIN/);
    expect(() => loadConfig({ ...base, APP_ORIGIN: 'not a url' })).toThrow(/APP_ORIGIN/);
  });

  it('validates SERVE_CLIENT, LOG_LEVEL and NODE_ENV', () => {
    expect(loadConfig({ ...base, SERVE_CLIENT: 'true' }).serveClient).toBe('true');
    expect(() => loadConfig({ ...base, SERVE_CLIENT: 'maybe' })).toThrow(/SERVE_CLIENT/);
    expect(() => loadConfig({ ...base, LOG_LEVEL: 'loud' })).toThrow(/LOG_LEVEL/);
    expect(() => loadConfig({ ...base, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});

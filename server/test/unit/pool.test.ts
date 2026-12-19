import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { attachPoolErrorListener, createPool } from '../../src/db/pool.js';
import { captureLogger, testConfig } from '../support/fakes.js';

describe('DbPool (NFR-009, AC-035, DR-002)', () => {
  it('logs an idle client error with a redacted payload and does not exit the process', () => {
    const { logger, lines } = captureLogger('info');
    const fakePool = new EventEmitter();
    attachPoolErrorListener(fakePool as never, logger);
    const exitCalls: unknown[] = [];
    const realExit = process.exit;
    process.exit = ((code?: number) => void exitCalls.push(code)) as never;
    try {
      fakePool.emit(
        'error',
        Object.assign(new Error('connection to postgres://example-user:example-password@host lost'), {
          code: '57P01',
        }),
      );
    } finally {
      process.exit = realExit;
    }
    expect(exitCalls).toEqual([]);
    const out = lines.join('');
    expect(out).toContain('57P01');
    expect(out).not.toContain('example-password');
  });

  it('configures timeouts from config and registers an error listener', async () => {
    const { logger } = captureLogger();
    const pool = createPool(testConfig(), logger);
    try {
      expect(pool.listenerCount('error')).toBe(1);
      expect(pool.options.max).toBe(10);
      expect(pool.options.connectionTimeoutMillis).toBe(3000);
      expect(pool.options.statement_timeout).toBe(5000);
      expect(pool.options.idleTimeoutMillis).toBe(30000);
    } finally {
      await pool.end();
    }
  });
});

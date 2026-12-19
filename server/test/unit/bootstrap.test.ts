import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseUnreachableError, startServer, type RunningServer } from '../../src/server.js';
import { captureLogger, testConfig } from '../support/fakes.js';

describe('server bootstrap (NFR-004, NFR-009, DR-020)', () => {
  let running: RunningServer | undefined;
  afterEach(async () => {
    await running?.shutdown();
    running = undefined;
  });

  it('refuses to start when the database is unreachable, without printing the URL', async () => {
    const pool = {
      query: async () => {
        throw new Error('connect ECONNREFUSED postgres://example-user:example-password@h/db');
      },
      end: async () => undefined,
    };
    const err = await startServer(testConfig(), pool as never, captureLogger().logger).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(DatabaseUnreachableError);
    expect((err as Error).message).toBe('Database not reachable');
    expect((err as Error).message).not.toContain('example-password');
  });

  it('listens, answers /api/health, and shuts down gracefully by closing the server then the pool', async () => {
    let ended = 0;
    const pool = { query: async () => ({ rows: [{}], rowCount: 1 }), end: async () => void (ended += 1) };
    running = await startServer(testConfig({ port: 0 }), pool as never, captureLogger().logger);
    const addr = running.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(200);
    await running.shutdown();
    await running.shutdown(); // idempotent
    expect(ended).toBe(1);
    expect(running.server.listening).toBe(false);
    running = undefined;
  });
});

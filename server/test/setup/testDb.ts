import pg from 'pg';
import { runMigrations } from '../../src/db/migrate.js';

/**
 * Test database helper (NFR-008, DR-008). Uses TEST_DATABASE_URL only and refuses any database whose
 * name does not end in `_test`. When the variable is missing, DB-backed suites are reported Not Run
 * (Vitest "skipped"), never as passed.
 */
export class TestDbGuardError extends Error {
  constructor(reason: string) {
    super(`Test database refused: ${reason}`);
    this.name = 'TestDbGuardError';
  }
}

/** Returns the database name of a connection string, or undefined if it cannot be parsed. */
export function databaseNameOf(url: string): string | undefined {
  try {
    const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
    return name || undefined;
  } catch {
    return undefined;
  }
}

/** Throws unless the URL points at a database whose name ends in `_test`. */
export function assertTestDatabase(url: string | undefined): string {
  if (!url) throw new TestDbGuardError('TEST_DATABASE_URL is not set');
  const name = databaseNameOf(url);
  if (!name || !name.endsWith('_test')) throw new TestDbGuardError('the database name must end in _test');
  return url;
}

export function testDbUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const url = env.TEST_DATABASE_URL;
  if (!url) return undefined;
  return assertTestDatabase(url);
}

/** True when DB-backed suites can run. Use with `describe.skipIf(!TEST_DB_ENABLED)`. */
export const TEST_DB_ENABLED: boolean = Boolean(process.env.TEST_DATABASE_URL);

export function createTestPool(): pg.Pool {
  const url = assertTestDatabase(process.env.TEST_DATABASE_URL);
  return new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 3000 });
}

export async function migrateTestDb(pool: pg.Pool): Promise<void> {
  await runMigrations(pool);
}

/** Empties all application tables between suites. Identity values are not reset, so tests never depend on ids. */
export async function resetData(pool: pg.Pool): Promise<void> {
  await pool.query('DELETE FROM cart_items');
  await pool.query('DELETE FROM sessions');
  await pool.query('DELETE FROM users');
  await pool.query('DELETE FROM products');
  await pool.query('DELETE FROM categories');
}

/** Forces a session to be expired without waiting an hour (there is no production TTL override). */
export async function expireSession(
  pool: pg.Pool,
  target: { tokenHash: string } | { userId: string },
): Promise<void> {
  if ('tokenHash' in target) {
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = $1", [
      target.tokenHash,
    ]);
  } else {
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [
      target.userId,
    ]);
  }
}

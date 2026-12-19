import { assertTestDatabase, createTestPool, migrateTestDb } from './testDb.js';

/** Runs once before the suites. Migrates the test database when one is configured. */
export default async function setup(): Promise<void> {
  if (!process.env.TEST_DATABASE_URL) {
    console.warn(
      '\n[testDb] TEST_DATABASE_URL is not set: DB-backed suites will be reported as Not Run (skipped), not passed.\n',
    );
    return;
  }
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  const pool = createTestPool();
  try {
    await migrateTestDb(pool);
  } finally {
    await pool.end();
  }
}

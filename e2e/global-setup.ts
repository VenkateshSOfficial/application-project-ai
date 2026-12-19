import { seedCatalog } from '../server/src/db/seed.js';
import { loadEdgeFixtures } from '../server/test/fixtures/index.js';
import { assertTestDatabase, createTestPool, migrateTestDb, resetData } from '../server/test/setup/testDb.js';

/** Refuses any database whose name does not end in _test, then migrates, resets, seeds and loads fixtures. */
export default async function globalSetup(): Promise<void> {
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  const pool = createTestPool();
  try {
    await migrateTestDb(pool);
    await resetData(pool);
    await seedCatalog(pool);
    await loadEdgeFixtures(pool);
  } finally {
    await pool.end();
  }
}

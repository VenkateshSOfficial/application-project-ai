import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { ConfigError } from '../config.js';

const defaultDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export class MigrationError extends Error {
  constructor(
    public readonly file: string,
    cause: unknown,
  ) {
    super(`Migration failed: ${file}`);
    this.name = 'MigrationError';
    this.cause = cause;
  }
}

/** Applies each pending `NNN_name.sql` in its own transaction. Names the failing file. */
export async function runMigrations(pool: pg.Pool, dir: string = defaultDir): Promise<string[]> {
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  } catch (err) {
    throw new MigrationError(dir, err);
  }
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const done = new Set(
    (await pool.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name),
  );
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      const sql = await readFile(path.join(dir, file), 'utf8');
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      applied.push(file);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new MigrationError(file, err);
    } finally {
      client.release();
    }
  }
  return applied;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ConfigError('DATABASE_URL', 'is required');
  const pool = new pg.Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 3000 });
  try {
    const applied = await runMigrations(pool);
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'No pending migrations');
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    // Print the file name or variable name only, never connection details.
    if (err instanceof MigrationError) console.error(err.message);
    else if (err instanceof ConfigError) console.error(err.message);
    else console.error('Migration could not run (database unreachable?)');
    process.exit(1);
  });
}

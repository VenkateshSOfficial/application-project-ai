import pg from 'pg';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';

/** Minimal query interface used by repositories, so tests can inject fakes. */
export interface Queryable {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<pg.QueryResult<R>>;
}

/** Shared pool with timeouts, and an error listener that logs and never exits (DR-002). */
export function createPool(config: Config, logger: Logger): pg.Pool {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: config.pool.max,
    connectionTimeoutMillis: config.pool.connectionTimeoutMillis,
    statement_timeout: config.pool.statementTimeoutMillis,
    idleTimeoutMillis: config.pool.idleTimeoutMillis,
  });
  attachPoolErrorListener(pool, logger);
  return pool;
}

export function attachPoolErrorListener(pool: Pick<pg.Pool, 'on'>, logger: Logger): void {
  pool.on('error', (err: Error & { code?: string }) => {
    // Redacted: only the error code, never the message (it could include connection details).
    logger.error({ event: 'db.pool.error', code: err.code ?? 'UNKNOWN' }, 'Idle database client error');
  });
}

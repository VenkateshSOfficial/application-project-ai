import type { Server } from 'node:http';
import type { Pool } from 'pg';
import { createApp, type AppDeps } from './app.js';
import type { Config } from './config.js';
import type { Logger } from './logger.js';

export interface RunningServer {
  server: Server;
  /** Stops accepting connections, lets in-flight requests finish, then closes the pool (DR-020). */
  shutdown(): Promise<void>;
}

export class DatabaseUnreachableError extends Error {
  constructor() {
    super('Database not reachable');
    this.name = 'DatabaseUnreachableError';
  }
}

export async function startServer(
  config: Config,
  pool: Pick<Pool, 'query' | 'end'>,
  logger: Logger,
  extra: Partial<AppDeps> = {},
): Promise<RunningServer> {
  try {
    await pool.query('SELECT 1');
  } catch {
    // Never print the connection string.
    throw new DatabaseUnreachableError();
  }
  const app = createApp({ config, pool, logger, ...extra });
  const server = await new Promise<Server>((resolve, reject) => {
    const s = app.listen(config.port, () => resolve(s));
    s.once('error', reject);
  });
  let closing: Promise<void> | undefined;
  const shutdown = (): Promise<void> => {
    closing ??= new Promise<void>((resolve) => {
      server.close(() => {
        pool.end().then(
          () => resolve(),
          () => resolve(),
        );
      });
      server.closeIdleConnections();
    });
    return closing;
  };
  return { server, shutdown };
}

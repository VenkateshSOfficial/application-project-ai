import { ConfigError, loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createPool } from './db/pool.js';
import { DatabaseUnreachableError, startServer } from './server.js';
import { StaticHostError } from './staticHost.js';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const logger = createLogger(config.logLevel);
  const pool = createPool(config, logger);
  const running = await startServer(config, pool, logger);
  logger.info({ port: config.port }, 'Server listening');

  const stop = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    running.shutdown().then(() => process.exit(0));
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

main().catch((err: unknown) => {
  if (
    err instanceof ConfigError ||
    err instanceof DatabaseUnreachableError ||
    err instanceof StaticHostError
  ) {
    console.error(err.message);
  } else {
    console.error('Server failed to start');
  }
  process.exit(1);
});

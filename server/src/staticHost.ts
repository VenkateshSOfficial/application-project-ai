import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import type { ServeClientMode } from './config.js';
import type { Logger } from './logger.js';

export const defaultClientDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../client/dist',
);

export class StaticHostError extends Error {
  constructor() {
    super('SERVE_CLIENT=true but the built client folder was not found. Run the client build first.');
    this.name = 'StaticHostError';
  }
}

/**
 * Serves the built SPA and falls back to index.html for non-API GET routes (DR-009).
 * auto: serve when present, otherwise API only. true: required. false: API only.
 * Returns true when the client is being served.
 */
export function mountStaticHost(
  app: Express,
  mode: ServeClientMode,
  logger: Logger,
  distDir: string = defaultClientDist,
): boolean {
  if (mode === 'false') return false;
  const indexFile = path.join(distDir, 'index.html');
  if (!existsSync(indexFile)) {
    if (mode === 'true') throw new StaticHostError();
    logger.warn('Client build not found; serving the API only');
    return false;
  }
  app.use(express.static(distDir, { index: false }));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.sendFile(indexFile);
  });
  return true;
}

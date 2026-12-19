export class ConfigError extends Error {
  constructor(
    public readonly variable: string,
    reason: string,
  ) {
    // Names the variable, never its value (NFR-004).
    super(`Invalid configuration: ${variable} ${reason}`);
    this.name = 'ConfigError';
  }
}

export type ServeClientMode = 'auto' | 'true' | 'false';
export type NodeEnv = 'development' | 'test' | 'production';

export interface RateLimitConfig {
  loginMax: number;
  loginWindowMs: number;
  signupMax: number;
  signupWindowMs: number;
}

export interface PoolConfig {
  max: number;
  connectionTimeoutMillis: number;
  statementTimeoutMillis: number;
  idleTimeoutMillis: number;
}

export interface Config {
  databaseUrl: string;
  port: number;
  nodeEnv: NodeEnv;
  appOrigin: string;
  logLevel: string;
  trustProxy: number | undefined;
  serveClient: ServeClientMode;
  rateLimits: RateLimitConfig;
  pool: PoolConfig;
}

export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  loginMax: 10,
  loginWindowMs: 15 * 60 * 1000,
  signupMax: 10,
  signupWindowMs: 60 * 60 * 1000,
};

export const DEFAULT_POOL: PoolConfig = {
  max: 10,
  connectionTimeoutMillis: 3000,
  statementTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
};

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

function parseOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl || databaseUrl.trim() === '') throw new ConfigError('DATABASE_URL', 'is required');

  const nodeEnv = (env.NODE_ENV?.trim() || 'development') as NodeEnv;
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new ConfigError('NODE_ENV', 'must be development, test or production');
  }

  const portRaw = env.PORT?.trim() || '3000';
  const port = Number(portRaw);
  if (!/^\d{1,5}$/.test(portRaw) || port < 1 || port > 65535) {
    throw new ConfigError('PORT', 'must be an integer from 1 to 65535');
  }

  const originRaw = env.APP_ORIGIN?.trim();
  let appOrigin: string;
  if (!originRaw) {
    if (nodeEnv === 'production') throw new ConfigError('APP_ORIGIN', 'is required in production');
    appOrigin = 'http://localhost:5173';
  } else {
    const parsed = parseOrigin(originRaw);
    if (!parsed) throw new ConfigError('APP_ORIGIN', 'must be an http or https origin');
    appOrigin = parsed;
  }

  const logLevel = env.LOG_LEVEL?.trim() || 'info';
  if (!LOG_LEVELS.includes(logLevel))
    throw new ConfigError('LOG_LEVEL', `must be one of ${LOG_LEVELS.join(', ')}`);

  const proxyRaw = env.TRUST_PROXY?.trim();
  let trustProxy: number | undefined;
  if (proxyRaw) {
    // Only a hop count is accepted: "true" would trust every hop and allow IP spoofing (DR-001).
    if (!/^[1-9]\d{0,2}$/.test(proxyRaw))
      throw new ConfigError('TRUST_PROXY', 'must be a positive integer hop count');
    trustProxy = Number(proxyRaw);
  }

  const serveClient = (env.SERVE_CLIENT?.trim() || 'auto') as ServeClientMode;
  if (!['auto', 'true', 'false'].includes(serveClient)) {
    throw new ConfigError('SERVE_CLIENT', 'must be auto, true or false');
  }

  return {
    databaseUrl,
    port,
    nodeEnv,
    appOrigin,
    logLevel,
    trustProxy,
    serveClient,
    rateLimits: { ...DEFAULT_RATE_LIMITS },
    pool: { ...DEFAULT_POOL },
  };
}

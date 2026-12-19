import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger };

export const REDACT_PATHS = [
  '*.password',
  '*.confirmPassword',
  'password',
  'confirmPassword',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

/** Structured logger with redaction (NFR-001, NFR-004). `destination` lets tests capture output. */
export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      redact: { paths: REDACT_PATHS, censor: '[Redacted]' },
    },
    destination,
  );
}

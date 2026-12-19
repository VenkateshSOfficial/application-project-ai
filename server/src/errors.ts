import type { ErrorCode } from '@shop/shared';

/** An error that is safe to turn into an HTTP response (fixed message only). */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly status: number,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

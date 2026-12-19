import { MESSAGES, type ErrorBody, type ErrorCode } from '@shop/shared';

export const REQUEST_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  /** Set false for the login call and the initial /api/auth/me probe: a 401 must not redirect (DR-004). */
  authRedirect?: boolean;
}

type UnauthenticatedHandler = () => void;
let unauthenticatedHandler: UnauthenticatedHandler | null = null;

/** AuthContext registers a handler that clears state and routes to /login with the expired message. */
export function setUnauthenticatedHandler(handler: UnauthenticatedHandler | null): void {
  unauthenticatedHandler = handler;
}

function isErrorBody(value: unknown): value is ErrorBody {
  const e = (value as ErrorBody | null)?.error;
  return typeof e === 'object' && e !== null && typeof e.code === 'string' && typeof e.message === 'string';
}

/** Only 4xx messages from the server are shown. 5xx, network failures and timeouts get one generic message. */
function toApiError(status: number, parsed: unknown): ApiError {
  if (status === 429) return new ApiError(429, 'RATE_LIMITED', MESSAGES.RATE_LIMITED);
  if (status >= 500)
    return new ApiError(
      status,
      isErrorBody(parsed) ? parsed.error.code : 'INTERNAL_ERROR',
      MESSAGES.GENERIC_ERROR,
    );
  if (isErrorBody(parsed))
    return new ApiError(status, parsed.error.code, parsed.error.message, parsed.error.fields);
  return new ApiError(status, 'INTERNAL_ERROR', MESSAGES.GENERIC_ERROR);
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers:
        body === undefined
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', MESSAGES.GENERIC_ERROR);
  } finally {
    clearTimeout(timer);
  }

  let parsed: unknown = undefined;
  if (response.status !== 204) {
    try {
      parsed = await response.json();
    } catch {
      parsed = undefined;
    }
  }

  if (!response.ok) {
    const err = toApiError(response.status, parsed);
    if (response.status === 401 && err.code === 'UNAUTHENTICATED' && opts.authRedirect !== false) {
      unauthenticatedHandler?.();
    }
    throw err;
  }
  return parsed as T;
}

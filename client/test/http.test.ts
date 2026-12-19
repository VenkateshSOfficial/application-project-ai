import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '@shop/shared';
import { ApiError, REQUEST_TIMEOUT_MS, request, setUnauthenticatedHandler } from '../src/api/http';
import * as authApi from '../src/api/auth';
import { err, mockFetch } from './mockApi';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setUnauthenticatedHandler(null);
});

describe('HttpClient (NFR-009, FR-006, FR-035)', () => {
  let handler: ReturnType<typeof vi.fn<() => void>>;
  beforeEach(() => {
    handler = vi.fn<() => void>();
    setUnauthenticatedHandler(handler);
  });

  it('sends JSON with same-origin credentials and returns the parsed body', async () => {
    const m = mockFetch(() => ({ json: { ok: 1 } }));
    expect(await request('POST', '/api/x', { a: 1 })).toEqual({ ok: 1 });
    const init = m.fn.mock.calls[0]![1]!;
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('does not send a content type or body for GET', async () => {
    const m = mockFetch(() => ({ json: {} }));
    await request('GET', '/api/x');
    const init = m.fn.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('handles 204 with no body', async () => {
    mockFetch(() => ({ status: 204 }));
    expect(await request('POST', '/api/auth/logout', {})).toBeUndefined();
  });

  it('calls the unauthenticated handler only for 401 UNAUTHENTICATED', async () => {
    mockFetch(() => err(401, 'UNAUTHENTICATED', 'Please log in'));
    await expect(request('GET', '/api/cart')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not redirect for INVALID_CREDENTIALS (wrong password is not an expired session)', async () => {
    mockFetch(() => err(401, 'INVALID_CREDENTIALS', MESSAGES.INVALID_CREDENTIALS));
    const e = await authApi.login({ email: 'a@b.co', password: 'x' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).message).toBe('Invalid username or password');
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not redirect for the initial /api/auth/me probe (authRedirect: false)', async () => {
    mockFetch(() => err(401, 'UNAUTHENTICATED', 'x'));
    await expect(authApi.me()).rejects.toBeInstanceOf(ApiError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not redirect for other 4xx (404, 409, 400)', async () => {
    for (const [s, c] of [
      [404, 'PRODUCT_NOT_FOUND'],
      [409, 'QUANTITY_LIMIT'],
      [400, 'VALIDATION_ERROR'],
    ] as const) {
      mockFetch(() => err(s, c, 'server text'));
      const e = await request('GET', '/x').catch((x: unknown) => x as ApiError);
      expect((e as ApiError).message).toBe('server text');
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it('keeps field messages from a 400', async () => {
    mockFetch(() => err(400, 'VALIDATION_ERROR', 'Check', { email: 'Enter a valid email address' }));
    const e = (await request('POST', '/x', {}).catch((x: unknown) => x)) as ApiError;
    expect(e.fields).toEqual({ email: 'Enter a valid email address' });
  });

  it('shows the RATE_LIMITED message for 429', async () => {
    mockFetch(() => err(429, 'RATE_LIMITED', 'server text'));
    const e = (await request('POST', '/x', {}).catch((x: unknown) => x)) as ApiError;
    expect(e.message).toBe(MESSAGES.RATE_LIMITED);
  });

  it.each([500, 502, 503])('shows one generic message for %i and never server text', async (status) => {
    mockFetch(() => err(status, 'SERVICE_UNAVAILABLE', 'SQL relation users missing'));
    const e = (await request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e.message).toBe(MESSAGES.GENERIC_ERROR);
  });

  it('gives a generic message for a non-JSON error body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>oops</html>', { status: 502 })),
    );
    const e = (await request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e.message).toBe(MESSAGES.GENERIC_ERROR);
  });

  it('turns a network failure into the generic message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const e = (await request('GET', '/x').catch((x: unknown) => x)) as ApiError;
    expect(e).toMatchObject({ code: 'NETWORK_ERROR', message: MESSAGES.GENERIC_ERROR });
  });

  it('aborts after the 10 second timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_u: string, init: RequestInit) =>
          new Promise((_res, rej) =>
            init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))),
          ),
      ),
    );
    const p = request('GET', '/slow').catch((x: unknown) => x);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
    expect(await p).toMatchObject({ code: 'NETWORK_ERROR' });
  });
});

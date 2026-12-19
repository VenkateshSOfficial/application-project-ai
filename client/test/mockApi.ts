import { vi } from 'vitest';
import type { CartDto, CategoryDto, ProductDto } from '@shop/shared';

export interface MockRequest {
  method: string;
  path: string;
  body: unknown;
}
export interface MockReply {
  status?: number;
  json?: unknown;
}
export type Handler = (req: MockRequest) => MockReply | Promise<MockReply | undefined> | undefined;

export const err = (
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
): MockReply => ({
  status,
  json: { error: { code, message, ...(fields ? { fields } : {}) } },
});

/** Replaces global fetch. Unhandled requests fail the test loudly with a 599. */
export function mockFetch(handler: Handler) {
  const calls: MockRequest[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req: MockRequest = {
      method: init?.method ?? 'GET',
      path: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(req);
    const reply = (await handler(req)) ?? {
      status: 599,
      json: { error: { code: 'INTERNAL_ERROR', message: `unhandled ${req.method} ${req.path}` } },
    };
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.json ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

export const category = (id: number, slug: string, name: string): CategoryDto => ({ id, slug, name });

export const product = (id: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  slug: `p-${id}`,
  name: `Product ${id}`,
  priceMinor: 1899900,
  rating: 4.5,
  imageUrl: `/images/products/p-${id}.svg`,
  imageAlt: `Product ${id} image`,
  ...over,
});

export const emptyCart: CartDto = { items: [], totalQuantity: 0, totalAmountMinor: 0 };

export function cartWith(lines: Array<{ id: number; q: number; price?: number }>): CartDto {
  const items = lines.map(({ id, q, price = 100000 }) => ({
    productId: id,
    name: `Product ${id}`,
    imageUrl: null,
    imageAlt: `Product ${id}`,
    unitPriceMinor: price,
    quantity: q,
    lineTotalMinor: price * q,
  }));
  return {
    items,
    totalQuantity: items.reduce((s, i) => s + i.quantity, 0),
    totalAmountMinor: items.reduce((s, i) => s + i.lineTotalMinor, 0),
  };
}

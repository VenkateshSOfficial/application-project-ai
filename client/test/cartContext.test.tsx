import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CartDto } from '@shop/shared';
import { AuthProvider } from '../src/state/AuthContext';
import { CartProvider, useCart } from '../src/state/CartContext';
import { cartWith, emptyCart, err, mockFetch, type MockReply } from './mockApi';

afterEach(() => vi.unstubAllGlobals());

type Api = ReturnType<typeof useCart>;
let api: Api;
function Probe() {
  api = useCart();
  return (
    <div>
      <span data-testid="count">{api.cart.totalQuantity}</span>
      <span data-testid="inflight">{[...api.inFlight].join(',')}</span>
      <span data-testid="error">{api.error ?? ''}</span>
    </div>
  );
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup(handler: (method: string, path: string, body: unknown) => Promise<MockReply> | MockReply) {
  const m = mockFetch((req) => {
    if (req.path === '/api/auth/me') return { json: { user: { firstName: 'Asha' } } };
    return handler(req.method, req.path, req.body);
  });
  render(
    <AuthProvider>
      <CartProvider>
        <Probe />
      </CartProvider>
    </AuthProvider>,
  );
  return m;
}

const cartCalls = (calls: { method: string; path: string }[]) =>
  calls.filter((c) => c.path.startsWith('/api/cart'));

describe('CartContext (AC-010, AC-029, FR-024, FR-030)', () => {
  it('loads the cart after the session probe', async () => {
    setup(() => ({ json: cartWith([{ id: 1, q: 2 }]) }));
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
  });

  it('ignores a second click on the same product while one request is in flight', async () => {
    const gate = deferred<MockReply>();
    const m = setup((method) => (method === 'POST' ? gate.promise : { json: emptyCart }));
    await waitFor(() => expect(api.loaded).toBe(true));
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = api.addOne(1);
      second = api.addOne(1);
    });
    expect(await second).toBe(false);
    expect(screen.getByTestId('inflight')).toHaveTextContent('1');
    await act(async () => {
      gate.resolve({ json: cartWith([{ id: 1, q: 1 }]) });
      await first;
    });
    expect(cartCalls(m.calls).filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(screen.getByTestId('count')).toHaveTextContent('1');
    expect(screen.getByTestId('inflight')).toBeEmptyDOMElement();
  });

  it('applies only the highest numbered response and reconciles with GET after a discarded one', async () => {
    const g1 = deferred<MockReply>();
    const g2 = deferred<MockReply>();
    let getCount = 0;
    const m = setup((method, path) => {
      if (method === 'PATCH' && path.endsWith('/1')) return g1.promise;
      if (method === 'PATCH' && path.endsWith('/2')) return g2.promise;
      getCount += 1;
      return {
        json:
          getCount === 1
            ? emptyCart
            : cartWith([
                { id: 1, q: 2 },
                { id: 2, q: 5 },
              ]),
      };
    });
    await waitFor(() => expect(api.loaded).toBe(true));
    let p1!: Promise<boolean>;
    let p2!: Promise<boolean>;
    act(() => {
      p1 = api.setQuantity(1, 2); // sequence 2
      p2 = api.setQuantity(2, 5); // sequence 3
    });
    // The later request answers first with a partial cart, then the older one answers with an outdated cart.
    await act(async () => {
      g2.resolve({ json: cartWith([{ id: 2, q: 5 }]) });
      await p2;
    });
    expect(screen.getByTestId('count')).toHaveTextContent('5');
    await act(async () => {
      g1.resolve({ json: cartWith([{ id: 1, q: 2 }]) }); // stale: must not replace the newer state
      await p1;
    });
    // After the discard, one GET /api/cart reconciles to the server's truth (2 + 5 = 7).
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('7'));
    expect(cartCalls(m.calls).filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('shows the server message on 409 QUANTITY_LIMIT and re-reads the cart', async () => {
    let gets = 0;
    setup((method) => {
      if (method === 'POST') return err(409, 'QUANTITY_LIMIT', 'Maximum quantity reached for this product');
      gets += 1;
      return { json: cartWith([{ id: 1, q: 99 }]) };
    });
    await waitFor(() => expect(api.loaded).toBe(true));
    await act(async () => {
      expect(await api.addOne(1)).toBe(false);
    });
    expect(screen.getByTestId('error')).toHaveTextContent('Maximum quantity reached for this product');
    await waitFor(() => expect(gets).toBe(2));
    expect(screen.getByTestId('count')).toHaveTextContent('99');
  });

  it('shows the generic message on a server failure and keeps the last cart', async () => {
    setup((method) =>
      method === 'POST'
        ? err(503, 'SERVICE_UNAVAILABLE', 'internal text')
        : { json: cartWith([{ id: 1, q: 1 }]) },
    );
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
    await act(async () => {
      await api.addOne(2);
    });
    expect(screen.getByTestId('error')).toHaveTextContent('Something went wrong. Please try again.');
    expect(screen.getByTestId('count')).toHaveTextContent('1');
  });

  it('removes a line', async () => {
    const start: CartDto = cartWith([{ id: 1, q: 1 }]);
    setup((method) => (method === 'DELETE' ? { json: emptyCart } : { json: start }));
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
    await act(async () => {
      expect(await api.remove(1)).toBe(true);
    });
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });
});

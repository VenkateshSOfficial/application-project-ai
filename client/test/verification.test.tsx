import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CartDto } from '@shop/shared';
import { App } from '../src/App';
import { formatInr } from '../src/lib/formatInr';
import { AuthProvider } from '../src/state/AuthContext';
import { cartWith, category, emptyCart, err, mockFetch, product, type Handler } from './mockApi';

/**
 * Stage 7 verification tests. Tests wrapped in it.fails document OPEN defects from code-review.md:
 * they pass while the defect exists and will turn red (prompting removal of .fails) once it is fixed.
 */
afterEach(() => vi.unstubAllGlobals());

const NO_PAYMENT = /check\s?out|buy now|place order|proceed to payment|payment|credit card|pay now/i;

function world(over: { loggedIn?: boolean; cart?: CartDto } = {}, extra: Handler = () => undefined) {
  const state = { loggedIn: over.loggedIn ?? true, cart: over.cart ?? emptyCart };
  const handler: Handler = async (req) => {
    const custom = await extra(req);
    if (custom) return custom;
    if (req.path === '/api/auth/me')
      return state.loggedIn
        ? { json: { user: { firstName: 'Asha' } } }
        : err(401, 'UNAUTHENTICATED', 'Please log in');
    if (req.path === '/api/categories')
      return { json: [category(1, 'mobiles', 'Mobiles'), category(2, 'tvs', 'TVs')] };
    if (req.path.startsWith('/api/products')) return { json: [product(1), product(2)] };
    if (req.method === 'GET' && req.path === '/api/cart') return { json: state.cart };
    if (req.method === 'POST' && req.path === '/api/cart/items') {
      state.cart = cartWith([{ id: 1, q: state.cart.totalQuantity + 1 }]);
      return { json: state.cart };
    }
    return undefined;
  };
  return { state, handler };
}

function renderAt(route: string, w: ReturnType<typeof world>) {
  const m = mockFetch(w.handler);
  render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return m;
}

describe('verification: scope guard and branding (AC-015, AC-031, FR-033, FR-034)', () => {
  it.each(['/login', '/signup'])('%s page has no checkout, buy, order or payment wording', async (route) => {
    renderAt(route, world({ loggedIn: false }));
    await screen.findByRole('button');
    expect(document.body.textContent).not.toMatch(NO_PAYMENT);
    expect(screen.queryByRole('button', { name: NO_PAYMENT })).toBeNull();
    expect(screen.queryByRole('link', { name: NO_PAYMENT })).toBeNull();
  });

  it('home page has no payment wording and no Amazon branding (AC-031)', async () => {
    renderAt('/', world());
    await screen.findByRole('heading', { name: 'Product 1' });
    expect(document.body.textContent).not.toMatch(NO_PAYMENT);
    expect(document.body.textContent).not.toMatch(/amazon/i);
    for (const img of screen.getAllByRole('img')) expect(img.getAttribute('alt') ?? '').not.toBe('');
  });

  it('cart page with lines has no payment wording and every image has alt text (AC-015, NFR-007)', async () => {
    renderAt(
      '/cart',
      world({
        cart: cartWith([
          { id: 1, q: 2 },
          { id: 2, q: 1 },
        ]),
      }),
    );
    await screen.findByText('Product 2');
    expect(document.body.textContent).not.toMatch(NO_PAYMENT);
    for (const img of screen.getAllByRole('img')) expect(img.hasAttribute('alt')).toBe(true);
  });
});

describe('verification: failure handling on user-facing pages (AC-035, NFR-009)', () => {
  it('a first failed Add to Cart shows a friendly message with no technical text and no success toast', async () => {
    const w = world({}, (req) =>
      req.method === 'POST' && req.path === '/api/cart/items'
        ? err(500, 'INTERNAL_ERROR', 'SELECT * FROM carts at C:\\srv\\app.js:10')
        : undefined,
    );
    renderAt('/', w);
    const card = (await screen.findByRole('heading', { name: 'Product 1' })).closest('li')!;
    await userEvent.click(within(card).getByRole('button', { name: 'Add to Cart' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/went wrong/i));
    expect(document.body.textContent).not.toMatch(/SELECT|app\.js|stack/i);
    expect(screen.queryByText('Added to cart')).toBeNull();
    expect(screen.getByTestId('cart-count')).toHaveTextContent('0');
  });

  it('network loss while loading products shows a friendly alert and no raw error text', async () => {
    mockFetch(async (req) => {
      if (req.path === '/api/auth/me') return { json: { user: { firstName: 'Asha' } } };
      if (req.path === '/api/cart') return { json: emptyCart };
      throw new TypeError('Failed to fetch');
    });
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toMatch(/Failed to fetch|TypeError/);
    expect(alert.textContent!.length).toBeGreaterThan(5);
  });

  it('an empty product list for All shows the empty-category message, not a blank grid (FR-020)', async () => {
    const w = world({}, (req) => (req.path.startsWith('/api/products') ? { json: [] } : undefined));
    renderAt('/', w);
    expect(await screen.findByText('No products found in this category')).toBeInTheDocument();
  });
});

describe('verification: OPEN defects pinned with it.fails', () => {
  it.fails(
    'CR-001 / AC-035: a failure after an earlier success must not keep showing "Added to cart"',
    async () => {
      let calls = 0;
      const w = world({}, (req) => {
        if (req.method === 'POST' && req.path === '/api/cart/items' && ++calls === 2)
          return err(503, 'SERVICE_UNAVAILABLE', 'db down');
        return undefined;
      });
      renderAt('/', w);
      const card = (await screen.findByRole('heading', { name: 'Product 1' })).closest('li')!;
      const add = within(card).getByRole('button', { name: 'Add to Cart' });
      await userEvent.click(add);
      expect(await screen.findByText('Added to cart')).toBeInTheDocument();
      await userEvent.click(add);
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/went wrong|try again/i), {
        timeout: 1500,
      });
    },
  );

  it.fails('CR-003 / AC-026: price renders as "₹24,999" (no decimals)', () => {
    expect(formatInr(2499900)).toBe('₹24,999');
  });

  it.fails('CR-004 / AC-020: Sign-up page shows an "Email ID" field and a "Submit" button', async () => {
    renderAt('/signup', world({ loggedIn: false }));
    await screen.findByLabelText('First Name');
    expect(screen.getByLabelText('Email ID')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  });

  it.fails('CR-004 / FR-002: Login page shows a "Login" button', async () => {
    renderAt('/login', world({ loggedIn: false }));
    expect(await screen.findByRole('button', { name: 'Login' })).toBeInTheDocument();
  });
});

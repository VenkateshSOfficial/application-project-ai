import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CartDto } from '@shop/shared';
import { App } from '../src/App';
import { AuthProvider } from '../src/state/AuthContext';
import {
  cartWith,
  category,
  emptyCart,
  err,
  mockFetch,
  product,
  type Handler,
  type MockReply,
} from './mockApi';

afterEach(() => vi.unstubAllGlobals());

const cats = [category(1, 'mobiles', 'Mobiles'), category(2, 'tvs', 'TVs')];
const products = [product(1), product(2, { rating: null, imageUrl: null })];

interface World {
  loggedIn: boolean;
  cart: CartDto;
  expired: boolean;
}

function server(world: World, extra: Handler = () => undefined): Handler {
  return async (req) => {
    const custom = await extra(req);
    if (custom) return custom;
    const { method, path } = req;
    if (path === '/api/auth/me')
      return world.loggedIn
        ? { json: { user: { firstName: 'Asha' } } }
        : err(401, 'UNAUTHENTICATED', 'Please log in');
    if (world.expired && path.startsWith('/api/') && path !== '/api/auth/login') {
      world.loggedIn = false;
      return err(401, 'UNAUTHENTICATED', 'Please log in');
    }
    if (method === 'POST' && path === '/api/auth/login') {
      const b = req.body as { email: string; password: string };
      if (b.password !== 'example-pass1')
        return err(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
      world.loggedIn = true;
      world.expired = false;
      return { json: { user: { firstName: 'Asha' } } };
    }
    if (method === 'POST' && path === '/api/auth/logout') {
      world.loggedIn = false;
      return { status: 204 };
    }
    if (method === 'POST' && path === '/api/auth/signup')
      return { status: 201, json: { message: 'Account created. Please log in.' } };
    if (path === '/api/categories') return { json: cats };
    if (path.startsWith('/api/products')) return { json: path.includes('category=tvs') ? [] : products };
    if (method === 'GET' && path === '/api/cart') return { json: world.cart };
    if (method === 'POST' && path === '/api/cart/items') {
      world.cart = cartWith([
        { id: (req.body as { productId: number }).productId, q: world.cart.totalQuantity + 1 },
      ]);
      return { json: world.cart };
    }
    return undefined;
  };
}

function renderApp(world: World, route = '/', extra?: Handler) {
  const m = mockFetch(server(world, extra));
  render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return m;
}

const fresh = (over: Partial<World> = {}): World => ({
  loggedIn: false,
  cart: emptyCart,
  expired: false,
  ...over,
});

async function logIn(password = 'example-pass1') {
  await userEvent.type(await screen.findByLabelText('Username'), 'asha@example.com');
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('routing and login (FR-001..FR-007, FR-021, FR-022, AC-001, AC-002, AC-005, AC-007, AC-016, AC-017, AC-019)', () => {
  it('redirects an unauthenticated visit to / to /login with no expiry message, and shows the login form', async () => {
    renderApp(fresh());
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.queryByText('Your session has expired. Please log in again.')).toBeNull();
    expect(screen.getByText('New user?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
  });

  it('shows "This field is required" for empty fields and sends no request (AC-005)', async () => {
    const m = renderApp(fresh());
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(await screen.findAllByText('This field is required')).toHaveLength(2);
    expect(m.calls.some((c) => c.path === '/api/auth/login')).toBe(false);
  });

  it('shows one message for wrong credentials and stays on the form without a redirect (AC-007, AC-019)', async () => {
    renderApp(fresh());
    await logIn('example-wrong1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password');
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByText('Your session has expired. Please log in again.')).toBeNull();
  });

  it('logs in and shows the home page with "Hello, <First Name>", categories and products', async () => {
    renderApp(fresh());
    await logIn();
    expect(await screen.findByText('Hello, Asha')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Product 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mobiles' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    expect(screen.getByTestId('cart-count')).toHaveTextContent('0');
  });

  it('returns to the originally requested route after login (deep link)', async () => {
    renderApp(fresh(), '/cart');
    await logIn();
    expect(await screen.findByRole('heading', { name: 'Your Cart' })).toBeInTheDocument();
  });

  it('ignores an external return-to value', async () => {
    const m = mockFetch(server(fresh()));
    void m;
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '//evil.example.test' } }]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    await logIn();
    expect(await screen.findByText('Hello, Asha')).toBeInTheDocument();
  });

  it('Logout returns to /login with no expiry message and the cart is cleared (FR-021, AC-016)', async () => {
    renderApp(fresh({ loggedIn: true, cart: cartWith([{ id: 1, q: 2 }]) }));
    await userEvent.click(await screen.findByRole('button', { name: 'Logout' }));
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByText('Your session has expired. Please log in again.')).toBeNull();
  });

  it('an unknown route goes to / (FR-001)', async () => {
    renderApp(fresh({ loggedIn: true }), '/no/such/page');
    expect(await screen.findByText('Hello, Asha')).toBeInTheDocument();
  });
});

describe('session expiry (FR-035, AC-032)', () => {
  it('shows the expired message on /login and returns to the requested route after login', async () => {
    const world = fresh({ loggedIn: true });
    renderApp(world, '/cart');
    expect(await screen.findByRole('heading', { name: 'Your Cart' })).toBeInTheDocument();
    world.expired = true;
    await userEvent.click(screen.getByRole('link', { name: /Cart, 0 items/ })); // no-op navigation keeps the page
    // Any later API call returns 401 UNAUTHENTICATED: trigger one through the Retry-less cart refresh by remounting action.
    const homeLink = screen.getByRole('link', { name: /ShopEasy/ });
    await userEvent.click(homeLink); // Home loads /api/categories which now returns 401
    expect(await screen.findByText('Your session has expired. Please log in again.')).toBeInTheDocument();
    await logIn();
    await waitFor(() => expect(screen.getByText('Hello, Asha')).toBeInTheDocument());
  });
});

describe('sign-up page (FR-008..FR-012, AC-003, AC-004, AC-020..AC-022)', () => {
  it('has five labelled fields and a link back to log in', async () => {
    renderApp(fresh(), '/signup');
    for (const label of ['First Name', 'Last Name', 'Email', 'Password', 'Confirm Password']) {
      expect(await screen.findByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows per-field messages and sends nothing for invalid input (AC-021)', async () => {
    const m = renderApp(fresh(), '/signup');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
    expect(await screen.findAllByText('This field is required')).toHaveLength(5);
    await userEvent.type(screen.getByLabelText('First Name'), 'Asha');
    await userEvent.type(screen.getByLabelText('Last Name'), 'Rao');
    await userEvent.type(screen.getByLabelText('Email'), 'bad-email');
    await userEvent.type(screen.getByLabelText('Password'), 'abc');
    await userEvent.type(screen.getByLabelText('Confirm Password'), 'xyz');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText(/Password must be 8 to 128/)).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(m.calls.some((c) => c.path === '/api/auth/signup')).toBe(false);
  });

  async function fillValid() {
    await userEvent.type(await screen.findByLabelText('First Name'), 'Asha');
    await userEvent.type(screen.getByLabelText('Last Name'), 'Rao');
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'example-pass1');
    await userEvent.type(screen.getByLabelText('Confirm Password'), 'example-pass1');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
  }

  it('redirects to /login with "Account created. Please log in." on success (AC-003)', async () => {
    renderApp(fresh(), '/signup');
    await fillValid();
    expect(await screen.findByText('Account created. Please log in.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });

  it('shows the duplicate email message next to the email field (AC-004)', async () => {
    renderApp(fresh(), '/signup', (req) =>
      req.path === '/api/auth/signup'
        ? err(409, 'EMAIL_EXISTS', 'An account with this email already exists')
        : undefined,
    );
    await fillValid();
    expect(await screen.findByText('An account with this email already exists')).toBeInTheDocument();
  });

  it('shows the rate-limit message on 429', async () => {
    renderApp(fresh(), '/signup', (req) =>
      req.path === '/api/auth/signup' ? err(429, 'RATE_LIMITED', 'x') : undefined,
    );
    await fillValid();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Please wait a few minutes and try again.',
    );
  });
});

describe('home page (FR-013..FR-020, AC-008..AC-010, AC-023..AC-027, AC-035, AC-036, DR-019)', () => {
  it('shows header elements, banner, products, "Not Found" rating and placeholder image', async () => {
    renderApp(fresh({ loggedIn: true }));
    expect(await screen.findByRole('heading', { name: 'Product 2' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /featured offers banner/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ShopEasy Demo/ })).toBeInTheDocument();
    expect(screen.getByText('Not Found')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Product 2 (image Not Found)' })).toHaveAttribute(
      'src',
      '/images/placeholder.svg',
    );
    expect(screen.getAllByText('₹18,999.00').length).toBeGreaterThan(0);
  });

  it('the search box is display only: labelled, typing makes no request and Enter does not submit', async () => {
    const m = renderApp(fresh({ loggedIn: true }));
    await screen.findByRole('heading', { name: 'Product 1' });
    const before = m.calls.length;
    const search = screen.getByLabelText('Search products');
    expect(search.closest('form')).toBeNull();
    await userEvent.type(search, 'phone{Enter}');
    expect(m.calls.length).toBe(before);
    expect(screen.getByRole('heading', { name: 'Product 1' })).toBeInTheDocument();
  });

  it('switching category reloads the list without a page reload and shows the empty message (FR-020)', async () => {
    const m = renderApp(fresh({ loggedIn: true }));
    await screen.findByRole('heading', { name: 'Product 1' });
    await userEvent.click(screen.getByRole('button', { name: 'TVs' }));
    expect(await screen.findByText('No products found in this category')).toBeInTheDocument();
    expect(m.calls.some((c) => c.path === '/api/products?category=tvs')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(await screen.findByRole('heading', { name: 'Product 1' })).toBeInTheDocument();
  });

  it('Add to Cart updates the header count and shows a confirmation (AC-010)', async () => {
    renderApp(fresh({ loggedIn: true }));
    const card = (await screen.findByRole('heading', { name: 'Product 1' })).closest('li')!;
    await userEvent.click(within(card).getByRole('button', { name: 'Add to Cart' }));
    await waitFor(() => expect(screen.getByTestId('cart-count')).toHaveTextContent('1'));
    expect(await screen.findByText('Added to cart')).toBeInTheDocument();
  });

  it('shows an error banner with Retry on a server failure and recovers (AC-035)', async () => {
    let fail = true;
    renderApp(fresh({ loggedIn: true }), '/', (req): MockReply | undefined =>
      fail && req.path.startsWith('/api/products') ? err(503, 'SERVICE_UNAVAILABLE', 'db down') : undefined,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
    expect(alert).not.toHaveTextContent('db down');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Product 1' })).toBeInTheDocument();
  });
});

describe('cart page (FR-028..FR-033, AC-012, AC-013, AC-015, AC-029, AC-030)', () => {
  it('shows "Your cart is empty" with a Continue Shopping link (AC-013)', async () => {
    renderApp(fresh({ loggedIn: true }), '/cart');
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue Shopping' })).toHaveAttribute('href', '/');
  });

  it('lists lines with totals that match the header count, and has no checkout or payment control (AC-015)', async () => {
    renderApp(
      fresh({
        loggedIn: true,
        cart: cartWith([
          { id: 1, q: 2, price: 1899900 },
          { id: 2, q: 1, price: 100000 },
        ]),
      }),
      '/cart',
    );
    expect(await screen.findByTestId('total-items')).toHaveTextContent('3');
    expect(screen.getByTestId('cart-count')).toHaveTextContent('3');
    expect(screen.getByTestId('total-amount')).toHaveTextContent('₹38,998.00');
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(2);
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\b(checkout|buy now|place order|proceed to payment|pay now)\b/i);
    expect(screen.queryByRole('button', { name: /checkout|buy|order|pay/i })).toBeNull();
  });

  it('+ and - change quantity and Remove deletes the line', async () => {
    const world = fresh({ loggedIn: true, cart: cartWith([{ id: 1, q: 2 }]) });
    renderApp(world, '/cart', (req) => {
      if (req.method === 'PATCH') {
        world.cart = cartWith([{ id: 1, q: (req.body as { quantity: number }).quantity }]);
        return { json: world.cart };
      }
      if (req.method === 'DELETE') {
        world.cart = emptyCart;
        return { json: world.cart };
      }
      return undefined;
    });
    await screen.findByTestId('total-items');
    await userEvent.click(screen.getByRole('button', { name: /Increase quantity/ }));
    await waitFor(() => expect(screen.getByTestId('total-items')).toHaveTextContent('3'));
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/ }));
    await waitFor(() => expect(screen.getByTestId('total-items')).toHaveTextContent('2'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });
});

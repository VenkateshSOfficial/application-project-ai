import { randomUUID } from 'node:crypto';
import { MAX_LINE_QUANTITY, type CartDto, type CategoryDto, type ProductDto } from '@shop/shared';
import type { Repositories } from '../../src/app.js';
import type { PasswordHasher } from '../../src/auth/password.js';
import { DEFAULT_POOL, DEFAULT_RATE_LIMITS, type Config } from '../../src/config.js';
import { createLogger, type Logger } from '../../src/logger.js';

export const TEST_ORIGIN = 'http://localhost:5173';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    databaseUrl: 'postgres://example-user:example-password@localhost:5432/shop_test',
    port: 0,
    nodeEnv: 'test',
    appOrigin: TEST_ORIGIN,
    logLevel: 'silent',
    trustProxy: undefined,
    serveClient: 'false',
    rateLimits: { ...DEFAULT_RATE_LIMITS },
    pool: { ...DEFAULT_POOL },
    ...overrides,
  };
}

/** Deterministic, fast hasher for tests that are not about hashing. */
export const fakeHasher: PasswordHasher = {
  hash: async (plain) => `fake$${Buffer.from(plain).toString('base64')}`,
  verify: async (plain, encoded) => encoded === `fake$${Buffer.from(plain).toString('base64')}`,
};

/** Captures log lines written by pino into an array of strings. */
export function captureLogger(level = 'info'): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  const logger = createLogger(level, { write: (chunk: string) => void lines.push(chunk) });
  return { logger, lines };
}

export interface FakeProduct extends ProductDto {
  categorySlug: string;
}

interface FakeUser {
  id: string;
  firstName: string;
  email: string;
  passwordHash: string;
}

/** In-memory repositories with the same semantics as the SQL ones (used for DB-free API tests). */
export class FakeStore {
  users: FakeUser[] = [];
  sessions = new Map<string, { userId: string; expiresAt: number; createdExpiresAt: number }>();
  categories: CategoryDto[] = [
    { id: 1, slug: 'mobiles', name: 'Mobiles' },
    { id: 2, slug: 'laptops', name: 'Laptops' },
    { id: 3, slug: 'empty-cat', name: 'Empty' },
  ];
  products: FakeProduct[] = [
    {
      id: 1,
      slug: 'm-1',
      categorySlug: 'mobiles',
      name: 'Phone One',
      priceMinor: 1999900,
      rating: 4.5,
      imageUrl: '/images/p1.svg',
      imageAlt: 'Phone One',
    },
    {
      id: 2,
      slug: 'm-2',
      categorySlug: 'mobiles',
      name: 'Phone Two',
      priceMinor: 999900,
      rating: null,
      imageUrl: null,
      imageAlt: 'Phone Two',
    },
    {
      id: 3,
      slug: 'l-1',
      categorySlug: 'laptops',
      name: 'Laptop One',
      priceMinor: 5999900,
      rating: 4.1,
      imageUrl: '/images/l1.svg',
      imageAlt: 'Laptop One',
    },
  ];
  carts = new Map<string, Map<number, number>>();
  now = () => Date.now();

  expireAll(): void {
    for (const s of this.sessions.values()) s.expiresAt = this.now() - 60_000;
  }

  repositories(): Repositories {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- closures below need the store
    const store = this;
    return {
      users: {
        async create(u) {
          if (store.users.some((x) => x.email === u.email)) {
            throw Object.assign(new Error('duplicate'), {
              code: '23505',
              constraint: 'users_email_key',
              table: 'users',
            });
          }
          const id = randomUUID();
          store.users.push({ id, firstName: u.firstName, email: u.email, passwordHash: u.passwordHash });
          return { id };
        },
        async findByEmail(email) {
          const u = store.users.find((x) => x.email === email);
          return u ? { id: u.id, firstName: u.firstName, passwordHash: u.passwordHash } : null;
        },
        async findById(id) {
          const u = store.users.find((x) => x.id === id);
          return u ? { id: u.id, firstName: u.firstName } : null;
        },
      },
      sessions: {
        async create(tokenHash, userId) {
          const exp = store.now() + 3_600_000;
          store.sessions.set(tokenHash, { userId, expiresAt: exp, createdExpiresAt: exp });
        },
        async findLive(tokenHash) {
          const s = store.sessions.get(tokenHash);
          if (!s || s.expiresAt <= store.now()) return null;
          const u = store.users.find((x) => x.id === s.userId);
          return u ? { userId: u.id, firstName: u.firstName } : null;
        },
        async deleteByHash(tokenHash) {
          store.sessions.delete(tokenHash);
        },
        async purgeExpired() {
          for (const [k, s] of store.sessions) if (s.expiresAt <= store.now()) store.sessions.delete(k);
        },
      },
      catalog: {
        async listCategories() {
          return store.categories;
        },
        async listProducts(slug) {
          return store.products
            .filter((p) => !slug || p.categorySlug === slug)
            .map(({ categorySlug: _c, ...dto }) => dto);
        },
      },
      cart: {
        async getCart(userId) {
          return store.cartDto(userId);
        },
        async addOne(userId, productId) {
          if (!store.products.some((p) => p.id === productId)) {
            throw Object.assign(new Error('fk'), { code: '23503' });
          }
          const cart = store.cartFor(userId);
          const q = cart.get(productId) ?? 0;
          if (q >= MAX_LINE_QUANTITY) return null;
          cart.set(productId, q + 1);
          return q + 1;
        },
        async setQuantity(userId, productId, quantity) {
          const cart = store.cartFor(userId);
          if (!cart.has(productId)) return null;
          cart.set(productId, quantity);
          return quantity;
        },
        async remove(userId, productId) {
          return store.cartFor(userId).delete(productId);
        },
      },
    };
  }

  cartFor(userId: string): Map<number, number> {
    let c = this.carts.get(userId);
    if (!c) {
      c = new Map();
      this.carts.set(userId, c);
    }
    return c;
  }

  cartDto(userId: string): CartDto {
    const items = [...this.cartFor(userId)].map(([productId, quantity]) => {
      const p = this.products.find((x) => x.id === productId)!;
      return {
        productId,
        name: p.name,
        imageUrl: p.imageUrl,
        imageAlt: p.imageAlt,
        unitPriceMinor: p.priceMinor,
        quantity,
        lineTotalMinor: p.priceMinor * quantity,
      };
    });
    return {
      items,
      totalQuantity: items.reduce((s, i) => s + i.quantity, 0),
      totalAmountMinor: items.reduce((s, i) => s + i.lineTotalMinor, 0),
    };
  }
}

import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_LINE_QUANTITY } from '@shop/shared';
import { CartRepository } from '../../src/db/repositories/cart.repo.js';
import { CatalogRepository } from '../../src/db/repositories/catalog.repo.js';
import { SessionRepository } from '../../src/db/repositories/session.repo.js';
import { UserRepository } from '../../src/db/repositories/user.repo.js';
import { seedCatalog } from '../../src/db/seed.js';
import { SEED_CATEGORIES } from '../../src/db/seed-data.js';
import { runMigrations } from '../../src/db/migrate.js';
import {
  BULK_PRODUCT_COUNT,
  FIXTURE_CATEGORY_SLUGS,
  FIXTURE_PRODUCT_SLUGS,
  findProductId,
  loadAllFixtures,
} from '../fixtures/index.js';
import { TEST_DB_ENABLED, createTestPool, expireSession, resetData } from '../setup/testDb.js';

// Not Run (skipped) when TEST_DATABASE_URL is missing. Never counted as passed.
describe.skipIf(!TEST_DB_ENABLED)('repositories against a real _test PostgreSQL', () => {
  let pool: pg.Pool;
  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(async () => {
    await pool.end();
  });
  beforeEach(async () => {
    await resetData(pool);
  });

  it('migration is idempotent and creates the expected tables', async () => {
    expect(await runMigrations(pool)).toEqual([]);
    const t = await pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
    );
    expect(t.rows.map((r) => r.table_name)).toEqual(
      expect.arrayContaining([
        'users',
        'sessions',
        'categories',
        'products',
        'cart_items',
        'schema_migrations',
      ]),
    );
  });

  describe('users and sessions (T-13)', () => {
    it('creates and finds a user by normalised email, and enforces a unique email', async () => {
      const users = new UserRepository(pool);
      const { id } = await users.create({
        firstName: 'Asha',
        lastName: 'Rao',
        email: 'asha@example.com',
        passwordHash: 'x$hash',
      });
      expect(await users.findByEmail('asha@example.com')).toMatchObject({ id, firstName: 'Asha' });
      expect(await users.findByEmail('nobody@example.com')).toBeNull();
      expect(await users.findById(id)).toEqual({ id, firstName: 'Asha' });
      await expect(
        users.create({ firstName: 'B', lastName: 'C', email: 'asha@example.com', passwordHash: 'y' }),
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('sessions: fixed one hour expiry, live lookup, delete, purge, expiry through expireSession', async () => {
      const users = new UserRepository(pool);
      const sessions = new SessionRepository(pool);
      const { id } = await users.create({
        firstName: 'Asha',
        lastName: 'Rao',
        email: 'a@example.com',
        passwordHash: 'h',
      });
      const hash = 'a'.repeat(64);
      await sessions.create(hash, id);
      const row = await pool.query<{ minutes: number }>(
        'SELECT extract(epoch FROM (expires_at - created_at)) / 60 AS minutes FROM sessions WHERE token_hash = $1',
        [hash],
      );
      expect(Math.round(Number(row.rows[0]!.minutes))).toBe(60);
      expect(await sessions.findLive(hash)).toEqual({ userId: id, firstName: 'Asha' });
      const before = (await pool.query('SELECT expires_at FROM sessions WHERE token_hash = $1', [hash]))
        .rows[0];
      await sessions.findLive(hash);
      await sessions.findLive(hash);
      expect(
        (await pool.query('SELECT expires_at FROM sessions WHERE token_hash = $1', [hash])).rows[0],
      ).toEqual(before);
      await expireSession(pool, { tokenHash: hash });
      expect(await sessions.findLive(hash)).toBeNull();
      await sessions.purgeExpired();
      expect((await pool.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n).toBe(0);
      await sessions.create('b'.repeat(64), id);
      await sessions.deleteByHash('b'.repeat(64));
      expect(await sessions.findLive('b'.repeat(64))).toBeNull();
    });
  });

  describe('seed (T-18, AC-024, AC-028)', () => {
    it('creates exactly 5 categories with >= 5 complete products each, and is idempotent', async () => {
      await seedCatalog(pool);
      const first = (
        await pool.query(
          'SELECT (SELECT count(*)::int FROM categories) AS c, (SELECT count(*)::int FROM products) AS p',
        )
      ).rows[0];
      await seedCatalog(pool);
      const second = (
        await pool.query(
          'SELECT (SELECT count(*)::int FROM categories) AS c, (SELECT count(*)::int FROM products) AS p',
        )
      ).rows[0];
      expect(second).toEqual(first);
      expect(first.c).toBe(5);
      const cats = await new CatalogRepository(pool).listCategories();
      expect(cats.map((c) => c.name)).toEqual(['Mobiles', 'Laptops', 'TVs', 'Headphones', 'Watches']);
      for (const c of SEED_CATEGORIES) {
        const list = await new CatalogRepository(pool).listProducts(c.slug);
        expect(list.length).toBeGreaterThanOrEqual(5);
        for (const p of list) {
          expect(p.rating).not.toBeNull();
          expect(p.imageUrl).not.toBeNull();
          expect(p.priceMinor).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('catalog (T-20, AC-008, AC-009, AC-036, NFR-005)', () => {
    it('filters, returns all, handles empty and unknown categories, null rating and null image', async () => {
      await seedCatalog(pool);
      await loadAllFixtures(pool);
      const repo = new CatalogRepository(pool);
      const mobiles = await repo.listProducts('mobiles');
      expect(mobiles.length).toBeGreaterThanOrEqual(5);
      expect(await repo.listProducts(FIXTURE_CATEGORY_SLUGS.empty)).toEqual([]);
      expect(await repo.listProducts('unknown-slug')).toEqual([]);
      const edge = await repo.listProducts(FIXTURE_CATEGORY_SLUGS.edge);
      expect(edge.find((p) => p.slug === FIXTURE_PRODUCT_SLUGS.nullRating)!.rating).toBeNull();
      expect(edge.find((p) => p.slug === FIXTURE_PRODUCT_SLUGS.nullImage)!.imageUrl).toBeNull();
      expect(typeof mobiles[0]!.rating).toBe('number');
      const all = await repo.listProducts();
      expect(all.length).toBeGreaterThanOrEqual(25 + 3 + BULK_PRODUCT_COUNT);
    });

    it('lists the 100-product category within 3 seconds', async () => {
      await loadAllFixtures(pool);
      const started = Date.now();
      const list = await new CatalogRepository(pool).listProducts(FIXTURE_CATEGORY_SLUGS.bulk);
      expect(list).toHaveLength(BULK_PRODUCT_COUNT);
      expect(Date.now() - started).toBeLessThan(3000);
    });
  });

  describe('cart repository (T-21, AC-011, FR-025)', () => {
    async function twoUsers() {
      const users = new UserRepository(pool);
      const a = await users.create({
        firstName: 'A',
        lastName: 'A',
        email: 'a@example.com',
        passwordHash: 'h',
      });
      const b = await users.create({
        firstName: 'B',
        lastName: 'B',
        email: 'b@example.com',
        passwordHash: 'h',
      });
      return { a: a.id, b: b.id };
    }

    it('empty cart has totals 0 as numbers; add increments one line; totals use bigint math', async () => {
      await seedCatalog(pool);
      const { a } = await twoUsers();
      const repo = new CartRepository(pool);
      expect(await repo.getCart(a)).toEqual({ items: [], totalQuantity: 0, totalAmountMinor: 0 });
      const pid = await findProductId(pool, 'mobiles-1');
      expect(await repo.addOne(a, pid)).toBe(1);
      expect(await repo.addOne(a, pid)).toBe(2);
      const cart = await repo.getCart(a);
      expect(cart.items).toHaveLength(1);
      expect(cart.items[0]!.quantity).toBe(2);
      expect(cart.totalQuantity).toBe(2);
      expect(cart.totalAmountMinor).toBe(cart.items[0]!.unitPriceMinor * 2);
      expect(typeof cart.totalAmountMinor).toBe('number');
    });

    it('conditional upsert stops at the maximum, and an unknown product violates the foreign key', async () => {
      await seedCatalog(pool);
      const { a } = await twoUsers();
      const repo = new CartRepository(pool);
      const pid = await findProductId(pool, 'laptops-1');
      await repo.addOne(a, pid);
      expect(await repo.setQuantity(a, pid, MAX_LINE_QUANTITY)).toBe(MAX_LINE_QUANTITY);
      expect(await repo.addOne(a, pid)).toBeNull();
      expect((await repo.getCart(a)).items[0]!.quantity).toBe(MAX_LINE_QUANTITY);
      await expect(repo.addOne(a, 2147483000)).rejects.toMatchObject({ code: '23503' });
    });

    it('queries are scoped to the user: another user cannot change or remove a line', async () => {
      await seedCatalog(pool);
      const { a, b } = await twoUsers();
      const repo = new CartRepository(pool);
      const pid = await findProductId(pool, 'tvs-1');
      await repo.addOne(a, pid);
      expect(await repo.setQuantity(b, pid, 5)).toBeNull();
      expect(await repo.remove(b, pid)).toBe(false);
      expect((await repo.getCart(b)).items).toEqual([]);
      expect((await repo.getCart(a)).totalQuantity).toBe(1);
      expect(await repo.remove(a, pid)).toBe(true);
      expect(await repo.remove(a, pid)).toBe(false);
    });
  });
});

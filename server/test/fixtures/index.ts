import type pg from 'pg';

/**
 * Test-only rows (never part of the delivered seed). Used by integration tests and the E2E global setup.
 * Each fixture proves an edge case: null rating, null image, missing image file, empty category, 100 products.
 */
export const FIXTURE_CATEGORY_SLUGS = { edge: 'fx-edge', empty: 'fx-empty', bulk: 'fx-bulk' } as const;
export const FIXTURE_PRODUCT_SLUGS = {
  nullRating: 'fx-null-rating',
  nullImage: 'fx-null-image',
  missingImageFile: 'fx-missing-image-file',
} as const;
export const BULK_PRODUCT_COUNT = 100;

async function upsertCategory(
  db: Pick<pg.Pool, 'query'>,
  slug: string,
  name: string,
  order: number,
): Promise<number> {
  const r = await db.query<{ id: number }>(
    `INSERT INTO categories (slug, name, sort_order) VALUES ($1, $2, $3)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [slug, name, order],
  );
  return r.rows[0]!.id;
}

async function upsertProduct(
  db: Pick<pg.Pool, 'query'>,
  p: {
    slug: string;
    categoryId: number;
    name: string;
    priceMinor: number;
    rating: number | null;
    imageUrl: string | null;
    imageAlt: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO products (slug, category_id, name, price_minor, rating, image_url, image_alt)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, price_minor = EXCLUDED.price_minor,
       rating = EXCLUDED.rating, image_url = EXCLUDED.image_url, image_alt = EXCLUDED.image_alt`,
    [p.slug, p.categoryId, p.name, p.priceMinor, p.rating, p.imageUrl, p.imageAlt],
  );
}

/** Edge-case products (null rating, null image, image path with no file) plus an empty category. */
export async function loadEdgeFixtures(db: Pick<pg.Pool, 'query'>): Promise<void> {
  const edge = await upsertCategory(db, FIXTURE_CATEGORY_SLUGS.edge, 'Fixture Edge Cases', 90);
  await upsertCategory(db, FIXTURE_CATEGORY_SLUGS.empty, 'Fixture Empty', 91);
  await upsertProduct(db, {
    slug: FIXTURE_PRODUCT_SLUGS.nullRating,
    categoryId: edge,
    name: 'Fixture Unrated Item',
    priceMinor: 99900,
    rating: null,
    imageUrl: '/images/placeholder.svg',
    imageAlt: 'Fixture unrated item',
  });
  await upsertProduct(db, {
    slug: FIXTURE_PRODUCT_SLUGS.nullImage,
    categoryId: edge,
    name: 'Fixture Imageless Item',
    priceMinor: 49900,
    rating: 4.0,
    imageUrl: null,
    imageAlt: 'Fixture imageless item',
  });
  await upsertProduct(db, {
    slug: FIXTURE_PRODUCT_SLUGS.missingImageFile,
    categoryId: edge,
    name: 'Fixture Missing Image File Item',
    priceMinor: 29900,
    rating: 3.5,
    imageUrl: '/images/products/does-not-exist.svg',
    imageAlt: 'Fixture missing image file item',
  });
}

/** 100 products in one category, for the 3-second listing check (NFR-005). */
export async function loadBulkFixture(db: Pick<pg.Pool, 'query'>): Promise<void> {
  const bulk = await upsertCategory(db, FIXTURE_CATEGORY_SLUGS.bulk, 'Fixture Bulk', 92);
  for (let i = 1; i <= BULK_PRODUCT_COUNT; i += 1) {
    await upsertProduct(db, {
      slug: `fx-bulk-${i}`,
      categoryId: bulk,
      name: `Fixture Bulk Item ${i}`,
      priceMinor: 10000 + i,
      rating: 4.0,
      imageUrl: '/images/placeholder.svg',
      imageAlt: `Fixture bulk item ${i}`,
    });
  }
}

export async function loadAllFixtures(db: Pick<pg.Pool, 'query'>): Promise<void> {
  await loadEdgeFixtures(db);
  await loadBulkFixture(db);
}

export async function findProductId(db: Pick<pg.Pool, 'query'>, slug: string): Promise<number> {
  const r = await db.query<{ id: number }>('SELECT id FROM products WHERE slug = $1', [slug]);
  const row = r.rows[0];
  if (!row) throw new Error(`Fixture product not found: ${slug}`);
  return row.id;
}

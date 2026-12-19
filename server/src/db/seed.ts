import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { ConfigError } from '../config.js';
import { SEED_CATEGORIES } from './seed-data.js';

/** Idempotent: categories and products are upserted on `slug`, so a second run changes nothing. */
export async function seedCatalog(
  db: Pick<pg.Pool, 'query'>,
): Promise<{ categories: number; products: number }> {
  let products = 0;
  for (const [index, category] of SEED_CATEGORIES.entries()) {
    const c = await db.query<{ id: number }>(
      `INSERT INTO categories (slug, name, sort_order) VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order
       RETURNING id`,
      [category.slug, category.name, index + 1],
    );
    const categoryId = c.rows[0]!.id;
    for (const p of category.products) {
      await db.query(
        `INSERT INTO products (slug, category_id, name, price_minor, rating, image_url, image_alt)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (slug) DO UPDATE SET category_id = EXCLUDED.category_id, name = EXCLUDED.name,
           price_minor = EXCLUDED.price_minor, rating = EXCLUDED.rating,
           image_url = EXCLUDED.image_url, image_alt = EXCLUDED.image_alt`,
        [p.slug, categoryId, p.name, p.priceMinor, p.rating, p.imageUrl, p.imageAlt],
      );
      products += 1;
    }
  }
  return { categories: SEED_CATEGORIES.length, products };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ConfigError('DATABASE_URL', 'is required');
  const pool = new pg.Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 3000 });
  try {
    const result = await seedCatalog(pool);
    console.log(`Seeded ${result.categories} categories and ${result.products} products`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(
      err instanceof ConfigError ? err.message : 'Seed failed (database unreachable or not migrated?)',
    );
    process.exit(1);
  });
}

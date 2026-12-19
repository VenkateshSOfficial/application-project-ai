import type { CategoryDto, ProductDto } from '@shop/shared';
import type { Queryable } from '../pool.js';

export interface CategoryRow {
  id: number;
  slug: string;
  name: string;
}

export interface ProductRow {
  id: number;
  slug: string;
  name: string;
  price_minor: number | string;
  rating: string | number | null;
  image_url: string | null;
  image_alt: string;
}

export interface CatalogRepositoryLike {
  listCategories(): Promise<CategoryDto[]>;
  listProducts(categorySlug?: string): Promise<ProductDto[]>;
}

export function mapCategory(row: CategoryRow): CategoryDto {
  return { id: Number(row.id), slug: row.slug, name: row.name };
}

/** numeric(2,1) arrives as a string from pg: convert, and keep null as null (DR-006, NFR-010). */
export function mapProduct(row: ProductRow): ProductDto {
  const rating = row.rating === null || row.rating === undefined ? null : Number(row.rating);
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    priceMinor: Number(row.price_minor),
    rating: rating === null || Number.isNaN(rating) ? null : rating,
    imageUrl: row.image_url ?? null,
    imageAlt: row.image_alt,
  };
}

export class CatalogRepository implements CatalogRepositoryLike {
  constructor(private readonly db: Queryable) {}

  async listCategories(): Promise<CategoryDto[]> {
    const r = await this.db.query<CategoryRow>(
      'SELECT id, slug, name FROM categories ORDER BY sort_order, id',
    );
    return r.rows.map(mapCategory);
  }

  async listProducts(categorySlug?: string): Promise<ProductDto[]> {
    const r = categorySlug
      ? await this.db.query<ProductRow>(
          `SELECT p.id, p.slug, p.name, p.price_minor, p.rating, p.image_url, p.image_alt
             FROM products p JOIN categories c ON c.id = p.category_id
            WHERE c.slug = $1 ORDER BY p.id`,
          [categorySlug],
        )
      : await this.db.query<ProductRow>(
          `SELECT p.id, p.slug, p.name, p.price_minor, p.rating, p.image_url, p.image_alt
             FROM products p JOIN categories c ON c.id = p.category_id
            ORDER BY c.sort_order, p.id`,
        );
    return r.rows.map(mapProduct);
  }
}

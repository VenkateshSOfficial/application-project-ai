import type { CartDto, CartItemDto } from '@shop/shared';
import { MAX_LINE_QUANTITY } from '@shop/shared';
import type { Queryable } from '../pool.js';

export interface CartItemRow {
  product_id: number | string;
  name: string;
  image_url: string | null;
  image_alt: string;
  price_minor: number | string;
  quantity: number | string;
  line_total: number | string;
}

export interface CartTotalsRow {
  total_quantity: number | string | null;
  total_amount: number | string | null;
}

export interface CartRepositoryLike {
  getCart(userId: string): Promise<CartDto>;
  /** Returns the new quantity, or null when the line is already at the maximum. */
  addOne(userId: string, productId: number): Promise<number | null>;
  /** Returns the new quantity, or null when the user has no such line. */
  setQuantity(userId: string, productId: number, quantity: number): Promise<number | null>;
  /** Returns true when a line was removed. */
  remove(userId: string, productId: number): Promise<boolean>;
}

/** bigint and numeric arrive as strings from pg. Convert to numbers; empty totals are 0, never null (DR-006). */
export function mapCart(items: CartItemRow[], totals: CartTotalsRow | undefined): CartDto {
  const mapped: CartItemDto[] = items.map((r) => ({
    productId: Number(r.product_id),
    name: r.name,
    imageUrl: r.image_url ?? null,
    imageAlt: r.image_alt,
    unitPriceMinor: Number(r.price_minor),
    quantity: Number(r.quantity),
    lineTotalMinor: Number(r.line_total),
  }));
  return {
    items: mapped,
    totalQuantity: Number(totals?.total_quantity ?? 0),
    totalAmountMinor: Number(totals?.total_amount ?? 0),
  };
}

export class CartRepository implements CartRepositoryLike {
  constructor(private readonly db: Queryable) {}

  async getCart(userId: string): Promise<CartDto> {
    const items = await this.db.query<CartItemRow>(
      `SELECT ci.product_id, p.name, p.image_url, p.image_alt, p.price_minor, ci.quantity,
              p.price_minor::bigint * ci.quantity AS line_total
         FROM cart_items ci JOIN products p ON p.id = ci.product_id
        WHERE ci.user_id = $1
        ORDER BY ci.added_at, ci.product_id`,
      [userId],
    );
    const totals = await this.db.query<CartTotalsRow>(
      `SELECT COALESCE(SUM(ci.quantity), 0) AS total_quantity,
              COALESCE(SUM(p.price_minor::bigint * ci.quantity), 0) AS total_amount
         FROM cart_items ci JOIN products p ON p.id = ci.product_id
        WHERE ci.user_id = $1`,
      [userId],
    );
    return mapCart(items.rows, totals.rows[0]);
  }

  async addOne(userId: string, productId: number): Promise<number | null> {
    const r = await this.db.query<{ quantity: number }>(
      `INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, 1)
       ON CONFLICT (user_id, product_id)
       DO UPDATE SET quantity = cart_items.quantity + 1, updated_at = now()
       WHERE cart_items.quantity < $3
       RETURNING quantity`,
      [userId, productId, MAX_LINE_QUANTITY],
    );
    const row = r.rows[0];
    return row ? Number(row.quantity) : null;
  }

  async setQuantity(userId: string, productId: number, quantity: number): Promise<number | null> {
    const r = await this.db.query<{ quantity: number }>(
      `UPDATE cart_items SET quantity = $3, updated_at = now()
        WHERE user_id = $1 AND product_id = $2
        RETURNING quantity`,
      [userId, productId, quantity],
    );
    const row = r.rows[0];
    return row ? Number(row.quantity) : null;
  }

  async remove(userId: string, productId: number): Promise<boolean> {
    const r = await this.db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
      userId,
      productId,
    ]);
    return (r.rowCount ?? 0) > 0;
  }
}

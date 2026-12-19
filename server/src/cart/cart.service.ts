import type { CartDto } from '@shop/shared';
import { MESSAGES } from '@shop/shared';
import { AppError } from '../errors.js';
import type { CartRepositoryLike } from '../db/repositories/cart.repo.js';

/** Every operation is scoped to the authenticated user id (NFR-003, AC-034). */
export class CartService {
  constructor(private readonly repo: CartRepositoryLike) {}

  get(userId: string): Promise<CartDto> {
    return this.repo.getCart(userId);
  }

  async addOne(userId: string, productId: number): Promise<CartDto> {
    let quantity: number | null;
    try {
      quantity = await this.repo.addOne(userId, productId);
    } catch (err) {
      if ((err as { code?: string }).code === '23503') {
        throw new AppError('PRODUCT_NOT_FOUND', 404, MESSAGES.PRODUCT_NOT_FOUND);
      }
      throw err;
    }
    if (quantity === null) throw new AppError('QUANTITY_LIMIT', 409, MESSAGES.QUANTITY_LIMIT);
    return this.repo.getCart(userId);
  }

  async setQuantity(userId: string, productId: number, quantity: number): Promise<CartDto> {
    const updated = await this.repo.setQuantity(userId, productId, quantity);
    if (updated === null) throw new AppError('CART_ITEM_NOT_FOUND', 404, MESSAGES.CART_ITEM_NOT_FOUND);
    return this.repo.getCart(userId);
  }

  async remove(userId: string, productId: number): Promise<CartDto> {
    const removed = await this.repo.remove(userId, productId);
    if (!removed) throw new AppError('CART_ITEM_NOT_FOUND', 404, MESSAGES.CART_ITEM_NOT_FOUND);
    return this.repo.getCart(userId);
  }
}

import type { CartDto } from '@shop/shared';
import { request } from './http';

export const getCart = () => request<CartDto>('GET', '/api/cart');
export const addToCart = (productId: number) => request<CartDto>('POST', '/api/cart/items', { productId });
export const setCartQuantity = (productId: number, quantity: number) =>
  request<CartDto>('PATCH', `/api/cart/items/${productId}`, { quantity });
export const removeFromCart = (productId: number) =>
  request<CartDto>('DELETE', `/api/cart/items/${productId}`);

/** Maximum quantity of one product in a cart (DR-015, DD-002). */
export const MAX_LINE_QUANTITY = 99;

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_EXISTS'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN_ORIGIN'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'PRODUCT_NOT_FOUND'
  | 'CART_ITEM_NOT_FOUND'
  | 'QUANTITY_LIMIT'
  | 'NOT_FOUND'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
}

export interface UserDto {
  firstName: string;
}

export interface CategoryDto {
  id: number;
  slug: string;
  name: string;
}

export interface ProductDto {
  id: number;
  slug: string;
  name: string;
  priceMinor: number;
  rating: number | null;
  imageUrl: string | null;
  imageAlt: string;
}

export interface CartItemDto {
  productId: number;
  name: string;
  imageUrl: string | null;
  imageAlt: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

export interface CartDto {
  items: CartItemDto[];
  totalQuantity: number;
  totalAmountMinor: number;
}

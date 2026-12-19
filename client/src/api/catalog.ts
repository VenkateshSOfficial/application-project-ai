import type { CategoryDto, ProductDto } from '@shop/shared';
import { request } from './http';

export const getCategories = () => request<CategoryDto[]>('GET', '/api/categories');

export const getProducts = (categorySlug?: string) =>
  request<ProductDto[]>(
    'GET',
    categorySlug ? `/api/products?category=${encodeURIComponent(categorySlug)}` : '/api/products',
  );

import { describe, expect, it } from 'vitest';
import { mapCategory, mapProduct } from '../../src/db/repositories/catalog.repo.js';
import { mapCart } from '../../src/db/repositories/cart.repo.js';

describe('catalog mappers (DR-006, NFR-010, AC-036)', () => {
  const row = {
    id: 1,
    slug: 's',
    name: 'N',
    price_minor: '1999900',
    rating: '4.5',
    image_url: '/i.svg',
    image_alt: 'A',
  };

  it('converts string rating and price to numbers', () => {
    expect(mapProduct(row)).toEqual({
      id: 1,
      slug: 's',
      name: 'N',
      priceMinor: 1999900,
      rating: 4.5,
      imageUrl: '/i.svg',
      imageAlt: 'A',
    });
  });
  it('keeps a null rating as null (shown as "Not Found" by the client) and a null image as null', () => {
    const p = mapProduct({ ...row, rating: null, image_url: null });
    expect(p.rating).toBeNull();
    expect(p.imageUrl).toBeNull();
  });
  it('treats an unparsable rating as null rather than NaN', () => {
    expect(mapProduct({ ...row, rating: 'abc' }).rating).toBeNull();
  });
  it('maps categories', () => {
    expect(mapCategory({ id: 2, slug: 'tvs', name: 'TVs' })).toEqual({ id: 2, slug: 'tvs', name: 'TVs' });
  });
});

describe('cart mapper (DR-006, AC-011, AC-013)', () => {
  it('converts bigint strings to numbers', () => {
    const cart = mapCart(
      [
        {
          product_id: '3',
          name: 'P',
          image_url: null,
          image_alt: 'a',
          price_minor: 1999900,
          quantity: 2,
          line_total: '3999800',
        },
      ],
      { total_quantity: '2', total_amount: '3999800' },
    );
    expect(cart).toEqual({
      items: [
        {
          productId: 3,
          name: 'P',
          imageUrl: null,
          imageAlt: 'a',
          unitPriceMinor: 1999900,
          quantity: 2,
          lineTotalMinor: 3999800,
        },
      ],
      totalQuantity: 2,
      totalAmountMinor: 3999800,
    });
    expect(typeof cart.totalAmountMinor).toBe('number');
  });
  it('gives 0, never null, for an empty cart', () => {
    expect(mapCart([], { total_quantity: '0', total_amount: '0' })).toEqual({
      items: [],
      totalQuantity: 0,
      totalAmountMinor: 0,
    });
    expect(mapCart([], undefined)).toEqual({ items: [], totalQuantity: 0, totalAmountMinor: 0 });
    expect(mapCart([], { total_quantity: null, total_amount: null }).totalAmountMinor).toBe(0);
  });
  it('handles the maximum price times 99 beyond 32-bit range', () => {
    const maxPrice = 2147483647;
    const line = String(BigInt(maxPrice) * 99n);
    const cart = mapCart(
      [
        {
          product_id: 1,
          name: 'X',
          image_url: null,
          image_alt: 'x',
          price_minor: maxPrice,
          quantity: 99,
          line_total: line,
        },
      ],
      { total_quantity: '99', total_amount: line },
    );
    expect(cart.totalAmountMinor).toBe(maxPrice * 99);
    expect(Number.isSafeInteger(cart.totalAmountMinor)).toBe(true);
  });
});

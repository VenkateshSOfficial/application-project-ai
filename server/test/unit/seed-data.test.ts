import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SEED_CATEGORIES } from '../../src/db/seed-data.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../client/public');

describe('seed data (FR-015, FR-019, FR-034, AC-024, AC-028)', () => {
  it('has exactly the 5 categories in the agreed order', () => {
    expect(SEED_CATEGORIES.map((c) => c.name)).toEqual([
      'Mobiles',
      'Laptops',
      'TVs',
      'Headphones',
      'Watches',
    ]);
  });
  it('has at least 5 complete products per category with unique slugs', () => {
    const slugs = new Set<string>();
    for (const c of SEED_CATEGORIES) {
      expect(c.products.length).toBeGreaterThanOrEqual(5);
      for (const p of c.products) {
        expect(p.name.length).toBeGreaterThan(0);
        expect(Number.isInteger(p.priceMinor) && p.priceMinor > 0).toBe(true);
        expect(p.rating).toBeGreaterThanOrEqual(0);
        expect(p.rating).toBeLessThanOrEqual(5);
        expect(p.imageUrl).toMatch(/^\/images\/products\/[a-z0-9-]+\.svg$/);
        expect(p.imageAlt.length).toBeGreaterThan(0);
        expect(slugs.has(p.slug)).toBe(false);
        slugs.add(p.slug);
      }
    }
  });
  it('every product image file exists in client/public (original SVGs)', () => {
    for (const c of SEED_CATEGORIES)
      for (const p of c.products) expect(existsSync(path.join(publicDir, p.imageUrl))).toBe(true);
    for (const f of ['logo.svg', 'banner.svg', 'placeholder.svg'])
      expect(existsSync(path.join(publicDir, 'images', f))).toBe(true);
  });
  it('uses no real manufacturer or marketplace names (FR-034)', () => {
    const all = JSON.stringify(SEED_CATEGORIES).toLowerCase();
    for (const brand of [
      'amazon',
      'apple',
      'samsung',
      'sony',
      'iphone',
      'dell',
      'lenovo',
      'xiaomi',
      'oneplus',
      'bose',
      'lg ',
    ]) {
      expect(all).not.toContain(brand);
    }
  });
});

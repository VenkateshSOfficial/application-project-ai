import { describe, expect, it } from 'vitest';
import { TestDbGuardError, assertTestDatabase, databaseNameOf, testDbUrl } from '../setup/testDb.js';

describe('testDb guard (NFR-008, DR-008)', () => {
  it('accepts only database names ending in _test', () => {
    const ok = 'postgres://example-user:example-password@localhost:5432/shop_test';
    expect(assertTestDatabase(ok)).toBe(ok);
    expect(databaseNameOf(ok)).toBe('shop_test');
  });
  it.each([
    'postgres://example-user:example-password@localhost:5432/shop',
    'postgres://example-user:example-password@localhost:5432/test_shop',
    'postgres://example-user:example-password@localhost:5432/',
    'not a url',
  ])('refuses %s', (url) => {
    expect(() => assertTestDatabase(url)).toThrow(TestDbGuardError);
  });
  it('refuses when TEST_DATABASE_URL is missing, and the error does not echo credentials', () => {
    expect(() => assertTestDatabase(undefined)).toThrow(/not set/);
    try {
      assertTestDatabase('postgres://example-user:example-password@localhost:5432/prod');
    } catch (e) {
      expect((e as Error).message).not.toContain('example-password');
    }
  });
  it('testDbUrl returns undefined when the variable is missing', () => {
    expect(testDbUrl({})).toBeUndefined();
    expect(() => testDbUrl({ TEST_DATABASE_URL: 'postgres://example-user:example-password@h/prod' })).toThrow(
      TestDbGuardError,
    );
  });
});

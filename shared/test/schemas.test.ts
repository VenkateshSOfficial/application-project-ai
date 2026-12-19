import { describe, expect, it } from 'vitest';
import {
  MAX_LINE_QUANTITY,
  MESSAGES,
  BRAND_NAME,
  addToCartSchema,
  categoryQuerySchema,
  emailSchema,
  fieldErrors,
  loginSchema,
  productIdParam,
  signupSchema,
  updateQuantitySchema,
} from '../src/index.js';

const validSignup = {
  firstName: 'Asha',
  lastName: 'Rao',
  email: '  Asha@Example.COM ',
  password: 'example-pass1',
  confirmPassword: 'example-pass1',
};

describe('constants and brand', () => {
  it('has the agreed cart cap and a non-empty working brand', () => {
    expect(MAX_LINE_QUANTITY).toBe(99);
    expect(BRAND_NAME.length).toBeGreaterThan(0);
    expect(MESSAGES.INVALID_CREDENTIALS).toBe('Invalid username or password');
  });
});

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  A@B.Co ')).toBe('a@b.co');
  });
  it.each(['', '   ', 'not-an-email', 'a@'])('rejects %j', (v) => {
    expect(emailSchema.safeParse(v).success).toBe(false);
  });
  it('rejects over 254 chars', () => {
    expect(emailSchema.safeParse(`${'a'.repeat(250)}@b.co`).success).toBe(false);
  });
});

describe('signupSchema (AC-005, AC-021)', () => {
  it('accepts a valid body and normalises the email', () => {
    const r = signupSchema.parse(validSignup);
    expect(r.email).toBe('asha@example.com');
  });
  it('reports every empty field as required', () => {
    const r = signupSchema.safeParse({
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const f = fieldErrors(r.error);
      expect(f.firstName).toBe(MESSAGES.REQUIRED);
      expect(f.lastName).toBe(MESSAGES.REQUIRED);
      expect(f.email).toBe(MESSAGES.REQUIRED);
      expect(f.password).toBe(MESSAGES.REQUIRED);
      expect(f.confirmPassword).toBe(MESSAGES.REQUIRED);
    }
  });
  it('treats missing fields as required', () => {
    expect(signupSchema.safeParse({}).success).toBe(false);
  });
  it.each([
    ['short', 'abc1'],
    ['no digit', 'abcdefgh'],
    ['no letter', '12345678'],
    ['too long', `a1${'x'.repeat(130)}`],
  ])('rejects weak password: %s', (_n, password) => {
    expect(signupSchema.safeParse({ ...validSignup, password, confirmPassword: password }).success).toBe(
      false,
    );
  });
  it('rejects mismatched confirmation on confirmPassword', () => {
    const r = signupSchema.safeParse({ ...validSignup, confirmPassword: 'example-pass2' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).confirmPassword).toBe(MESSAGES.PASSWORD_MISMATCH);
  });
  it('rejects names over 50 chars and bad email', () => {
    const r = signupSchema.safeParse({ ...validSignup, firstName: 'x'.repeat(51), email: 'nope' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const f = fieldErrors(r.error);
      expect(f.firstName).toBe(MESSAGES.NAME_TOO_LONG);
      expect(f.email).toBe(MESSAGES.EMAIL_INVALID);
    }
  });
  it('strips unknown keys', () => {
    const r = signupSchema.parse({ ...validSignup, isAdmin: true });
    expect('isAdmin' in r).toBe(false);
  });
});

describe('loginSchema', () => {
  it('requires both fields', () => {
    const r = loginSchema.safeParse({ email: '', password: '' });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(fieldErrors(r.error)).toEqual({ email: MESSAGES.REQUIRED, password: MESSAGES.REQUIRED });
  });
  it('normalises email and accepts any non-empty password', () => {
    expect(loginSchema.parse({ email: ' A@B.co ', password: 'x' })).toEqual({
      email: 'a@b.co',
      password: 'x',
    });
  });
  it('rejects non-string input', () => {
    expect(loginSchema.safeParse({ email: { $ne: 1 }, password: 5 }).success).toBe(false);
  });
});

describe('cart and catalog schemas (AC-033)', () => {
  it('addToCart accepts positive ints only', () => {
    expect(addToCartSchema.safeParse({ productId: 3 }).success).toBe(true);
    for (const productId of [0, -1, 1.5, '3', null, undefined]) {
      expect(addToCartSchema.safeParse({ productId }).success).toBe(false);
    }
  });
  it('updateQuantity enforces 1..99', () => {
    expect(updateQuantitySchema.safeParse({ quantity: 1 }).success).toBe(true);
    expect(updateQuantitySchema.safeParse({ quantity: 99 }).success).toBe(true);
    for (const quantity of [0, 100, -3, 2.5, '5']) {
      expect(updateQuantitySchema.safeParse({ quantity }).success).toBe(false);
    }
  });
  it('productIdParam converts digit strings and rejects the rest', () => {
    expect(productIdParam.parse({ productId: '12' })).toEqual({ productId: 12 });
    for (const productId of ['0', '-1', '1.5', 'abc', '1; --', '99999999999']) {
      expect(productIdParam.safeParse({ productId }).success).toBe(false);
    }
  });
  it('categoryQuery is optional and slug-shaped', () => {
    expect(categoryQuerySchema.safeParse({}).success).toBe(true);
    expect(categoryQuerySchema.safeParse({ category: 'mobiles' }).success).toBe(true);
    expect(categoryQuerySchema.safeParse({ category: 'Bad Slug!' }).success).toBe(false);
    expect(categoryQuerySchema.safeParse({ category: 'a'.repeat(41) }).success).toBe(false);
  });
});

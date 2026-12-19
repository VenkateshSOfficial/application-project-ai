import { describe, expect, it } from 'vitest';
import { SCRYPT_PARAMS, hashPassword, verifyPassword } from '../../src/auth/password.js';

describe('password hashing with production scrypt parameters (NFR-001, AC-018, DR-003)', () => {
  it('uses N=2^16, r=8, p=2 and a 128 MiB maxmem', () => {
    expect(SCRYPT_PARAMS).toEqual({ N: 65536, r: 8, p: 2, maxmem: 134217728 });
  });

  it('hashes, verifies, rejects a wrong password, and never stores the plain text', async () => {
    const plain = 'example-pass1';
    const encoded = await hashPassword(plain);
    expect(encoded).toMatch(/^scrypt\$65536\$8\$2\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(encoded).not.toContain(plain);
    expect(await verifyPassword(plain, encoded)).toBe(true);
    expect(await verifyPassword('example-wrong1', encoded)).toBe(false);
    const again = await hashPassword(plain);
    expect(again).not.toBe(encoded); // unique salt per hash
  }, 30000);

  it.each(['', 'garbage', 'scrypt$1$2$3', 'bcrypt$65536$8$2$AAAA$BBBB', 'scrypt$65536$8$2$$'])(
    'treats a malformed stored value %j as a failed verification',
    async (stored) => {
      expect(await verifyPassword('anything', stored)).toBe(false);
    },
  );

  it('refuses stored parameters that exceed the production cost', async () => {
    const forged = `scrypt$${2 ** 24}$8$2$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`;
    expect(await verifyPassword('x', forged)).toBe(false);
  });
});

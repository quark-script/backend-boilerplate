import argon2 from 'argon2';
import type { PasswordHasher } from '../../core/ports';

/** Argon2id with OWASP recommended parameters. */
export const argon2Hasher: PasswordHasher = {
  hash: (plain) => argon2.hash(plain, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2 }),
  verify: async (hash, plain) => {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  },
};

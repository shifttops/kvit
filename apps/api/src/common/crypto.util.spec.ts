import { scrypt } from 'node:crypto';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from './crypto.util';

function deriveLegacyHash(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

describe('crypto.util', () => {
  describe('hashPassword & verifyPassword', () => {
    it('hashes passwords with scrypt32k prefix and unique random salts', async () => {
      const first = await hashPassword('CorrectHorseBatteryStaple!');
      const second = await hashPassword('CorrectHorseBatteryStaple!');

      expect(first.startsWith('scrypt32k:')).toBe(true);
      expect(second.startsWith('scrypt32k:')).toBe(true);

      const firstParts = first.split(':');
      const secondParts = second.split(':');
      expect(firstParts).toHaveLength(3);
      expect(firstParts[1]).toMatch(/^[0-9a-f]{32}$/);
      expect(firstParts[2]).toMatch(/^[0-9a-f]{128}$/);
      expect(firstParts[1]).not.toBe(secondParts[1]);
      expect(first).not.toBe(second);
    });

    it('verifies valid scrypt32k passwords and rejects wrong passwords', async () => {
      const stored = await hashPassword('MySecretPass123!');

      await expect(verifyPassword('MySecretPass123!', stored)).resolves.toBe(true);
      await expect(verifyPassword('WrongPass123!', stored)).resolves.toBe(false);
    });

    it('supports legacy 2-part scrypt hashes for valid passwords and rejects wrong ones', async () => {
      const legacy = await deriveLegacyHash(
        'LegacyPassword42!',
        '0123456789abcdef0123456789abcdef'
      );

      await expect(verifyPassword('LegacyPassword42!', legacy)).resolves.toBe(true);
      await expect(verifyPassword('NotLegacyPassword!', legacy)).resolves.toBe(false);
    });

    it('rejects malformed 3-part hashes with non-scrypt32k prefixes', async () => {
      const valid = await hashPassword('TestPassword123!');
      const [, salt, keyHex] = valid.split(':');

      await expect(verifyPassword('TestPassword123!', `scrypt16k:${salt}:${keyHex}`)).resolves.toBe(
        false
      );
      await expect(verifyPassword('TestPassword123!', `argon2:${salt}:${keyHex}`)).resolves.toBe(
        false
      );
      await expect(verifyPassword('TestPassword123!', `:${salt}:${keyHex}`)).resolves.toBe(false);
    });

    it('rejects empty, corrupt, non-hex, wrong-length, or extra-part hash strings', async () => {
      const validKeyHex = 'a'.repeat(128);
      const invalidHashes = [
        '',
        'just-a-string',
        ':',
        '::',
        `scrypt32k::${validKeyHex}`,
        'scrypt32k:abcd:',
        `scrypt32k:abcd:${'a'.repeat(64)}`,
        `scrypt32k:abcd:${'z'.repeat(128)}`,
        `scrypt32k:abcd:${validKeyHex}:extra`,
        `salt:${'g'.repeat(128)}`,
        `salt:${'a'.repeat(126)}`,
      ];

      for (const candidate of invalidHashes) {
        await expect(verifyPassword('Password123!', candidate)).resolves.toBe(false);
      }
    });
  });

  describe('sha256Hex', () => {
    it('computes deterministic lowercase 64-char SHA-256 digests', () => {
      expect(sha256Hex('')).toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      );
      expect(sha256Hex('kvit-session-token')).toBe(sha256Hex('kvit-session-token'));
      expect(sha256Hex('kvit-session-token')).toMatch(/^[0-9a-f]{64}$/);
      expect(sha256Hex('token-a')).not.toBe(sha256Hex('token-b'));
    });
  });

  describe('generateOpaqueToken', () => {
    it('generates unique URL-safe base64url tokens of the requested entropy', () => {
      const defaultA = generateOpaqueToken();
      const defaultB = generateOpaqueToken();
      const inviteToken = generateOpaqueToken(24);

      expect(defaultA).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(defaultB).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(defaultA).not.toBe(defaultB);
      expect(inviteToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    });
  });
});

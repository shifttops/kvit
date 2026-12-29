import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const KEY_LEN = 64;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LEN, SCRYPT_OPTIONS, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await deriveKey(password, salt);
  return `scrypt32k:${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  const [salt, keyHex] =
    parts.length === 3 && parts[0] === 'scrypt32k' ? [parts[1], parts[2]] : [parts[0], parts[1]];
  if (!salt || !keyHex) return false;

  const derived =
    parts.length === 3 && parts[0] === 'scrypt32k'
      ? await deriveKey(password, salt)
      : await new Promise<Buffer>((resolve, reject) => {
          scrypt(password, salt, KEY_LEN, (err, buf) => (err ? reject(err) : resolve(buf)));
        });

  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

import bcrypt from 'bcryptjs';

/**
 * Cloudflare Workers Free enforces tight per-request JS CPU limits, and
 * pure-JS `bcryptjs` consumes ~500-1000ms CPU at cost 12 (`exceededCpu` / 503).
 *
 * New passwords use native WebCrypto PBKDF2-HMAC-SHA256 at 100,000 iterations
 * (the maximum iteration count supported by Cloudflare `workerd`), which runs
 * in native BoringSSL C++ instead of pure JS. Existing bcrypt hashes continue
 * to verify and are flagged with `needsRehash: true` for transparent upgrade.
 */
const PBKDF2_SCHEME = 'pbkdf2-sha256';
const PBKDF2_ITERATIONS = 100_000;
const MIN_PBKDF2_ITERATIONS = 10_000;
const MAX_PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const DERIVED_BITS = 256;
const DERIVED_BYTES = DERIVED_BITS / 8;

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function fromBase64Url(encoded: string): Uint8Array | null {
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const buf = Buffer.from(encoded, 'base64url');
  return buf.length > 0 ? new Uint8Array(buf) : null;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Sha256(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto subtle API is unavailable for password hashing.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_BITS,
  );
  return new Uint8Array(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Sha256(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_SCHEME}$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(derived)}`;
}

export interface PasswordVerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

export async function verifyPassword(password: string, storedHash: string): Promise<PasswordVerifyResult> {
  if (!password || !storedHash || typeof storedHash !== 'string') {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith(`${PBKDF2_SCHEME}$`)) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { valid: false, needsRehash: false };
    const iterations = Number.parseInt(parts[1], 10);
    if (
      !Number.isInteger(iterations) ||
      String(iterations) !== parts[1] ||
      iterations < MIN_PBKDF2_ITERATIONS ||
      iterations > MAX_PBKDF2_ITERATIONS
    ) {
      return { valid: false, needsRehash: false };
    }
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    if (!salt || !expected || salt.length < 8 || expected.length !== DERIVED_BYTES) {
      return { valid: false, needsRehash: false };
    }
    const actual = await derivePbkdf2Sha256(password, salt, iterations);
    const valid = constantTimeEqual(actual, expected);
    return { valid, needsRehash: valid && iterations < PBKDF2_ITERATIONS };
  }

  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    const valid = await bcrypt.compare(password, storedHash);
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}

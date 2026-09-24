/**
 * functions/_shared/auth.js
 * Venus CRM — Authentication & Cryptography Core
 *
 * Implements:
 * 1. WebCrypto PBKDF2-HMAC-SHA256 password hashing (100k iters, 16-byte salt, <salt>:<hash> format).
 * 2. WebCrypto constant-time verification.
 * 3. WebCrypto HMAC-SHA256 JWT signing and verification (7-day default expiry).
 * 4. Cookie helpers (HttpOnly; SameSite=Strict; Secure; Path=/).
 * 5. Middleware / Guards: getAuthUser(context).
 *
 * Zero external dependencies — pure W3C Web Cryptography API.
 */

export const DEFAULT_JWT_SECRET = 'venus_crm_test_jwt_secret_key_32_bytes_min_2026';
export const TOKEN_EXPIRY_SECONDS = 7 * 24 * 3600; // 7 days (604,800 seconds)

// ============================================================================
// Byte & Hex Helpers
// ============================================================================

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return new Uint8Array(0);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Constant-time byte array comparison to prevent timing attacks.
 */
export function timingSafeEqualBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// ============================================================================
// Base64URL Helpers (Edge Worker Compatible)
// ============================================================================

export function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function stringToBase64Url(str) {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

export function base64UrlToBytes(base64url) {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64UrlToString(base64url) {
  return new TextDecoder().decode(base64UrlToBytes(base64url));
}

// ============================================================================
// 1. PBKDF2 Password Hashing & Verification
// ============================================================================

/**
 * Hash a password using WebCrypto PBKDF2-HMAC-SHA256.
 * Generates 16 random salt bytes, derives 256 bits with 100,000 iterations.
 *
 * @param {string} password
 * @returns {Promise<string>} Format "<salt_hex>:<hash_hex>"
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || !password) {
    throw new Error('Password must be a non-empty string');
  }

  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256 // 256 bits = 32 bytes
  );

  const saltHex = bytesToHex(saltBytes);
  const hashHex = bytesToHex(new Uint8Array(derivedBits));
  return `${saltHex}:${hashHex}`;
}

/**
 * Verify a plaintext password against a stored "<salt_hex>:<hash_hex>" string.
 *
 * @param {string} password Candidate plaintext password
 * @param {string} stored Stored hash string
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string' || !stored.includes(':')) {
    return false;
  }

  const [saltHex, expectedHashHex] = stored.split(':');
  if (!saltHex || !expectedHashHex || saltHex.length !== 32 || expectedHashHex.length !== 64) {
    return false;
  }

  const saltBytes = hexToBytes(saltHex);
  const expectedBytes = hexToBytes(expectedHashHex);

  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  // 1. Primary check: salt as raw 16 bytes (WebCrypto standard & seed.sql)
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  if (timingSafeEqualBytes(new Uint8Array(derivedBits), expectedBytes)) {
    return true;
  }

  // 2. Compatibility check: salt as UTF-8 string bytes (interoperability with test fixtures)
  const stringSaltBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(saltHex),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return timingSafeEqualBytes(new Uint8Array(stringSaltBits), expectedBytes);
}

// ============================================================================
// 2. JWT Sign & Verify (HMAC-SHA256)
// ============================================================================

/**
 * Sign a payload into an HMAC-SHA256 JWT.
 *
 * @param {object} payload
 * @param {string} [secret]
 * @returns {Promise<string>}
 */
export async function signJwt(payload, secret = DEFAULT_JWT_SECRET) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = payload.exp || Math.floor(Date.now() / 1000) + TOKEN_EXPIRY_SECONDS;
  const tokenPayload = { ...payload, exp };

  const encodedHeader = stringToBase64Url(JSON.stringify(header));
  const encodedPayload = stringToBase64Url(JSON.stringify(tokenPayload));
  const signatureInput = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(signatureInput)
  );

  const encodedSignature = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${signatureInput}.${encodedSignature}`;
}

/**
 * Verify and decode an HMAC-SHA256 JWT.
 *
 * @param {string} token
 * @param {string} [secret]
 * @returns {Promise<object|null>} Decoded payload if valid and unexpired, else null
 */
export async function verifyJwt(token, secret = DEFAULT_JWT_SECRET) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const signatureInput = `${encodedHeader}.${encodedPayload}`;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signatureBytes = base64UrlToBytes(encodedSignature);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      new TextEncoder().encode(signatureInput)
    );

    if (!isValid) return null;

    const payload = JSON.parse(base64UrlToString(encodedPayload));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      return null; // Expired
    }
    return payload;
  } catch {
    return null;
  }
}

// ============================================================================
// 3. Cookie Management
// ============================================================================

export function createAuthCookie(token, maxAgeSeconds = TOKEN_EXPIRY_SECONDS) {
  return `auth_token=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${maxAgeSeconds}`;
}

export function createClearAuthCookie() {
  return 'auth_token=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function parseCookies(request) {
  const cookieHeader = typeof request === 'string'
    ? request
    : (request?.headers?.get?.('cookie') || request?.headers?.cookie || request?.headers?.Cookie || '');

  const cookies = {};
  if (!cookieHeader) return cookies;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function getAuthToken(request) {
  const cookies = parseCookies(request);
  if (cookies.auth_token) {
    return cookies.auth_token;
  }
  const authHeader = request?.headers?.get?.('authorization') || request?.headers?.authorization || request?.headers?.Authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

// ============================================================================
// 4. Auth Middleware
// ============================================================================

/**
 * Extracts and verifies the current session user from the request cookie or Authorization header.
 *
 * @param {object} context Pages Function context
 * @returns {Promise<object|null>} Decoded JWT payload { sub, name, email, role, exp } or null
 */
export async function getAuthUser(context) {
  const token = getAuthToken(context.request);
  if (!token) return null;
  const secret = context.env?.JWT_SECRET || DEFAULT_JWT_SECRET;
  return await verifyJwt(token, secret);
}

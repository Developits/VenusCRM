/**
 * Venus CRM — 12-character alphanumeric ID generator
 * Native WebCrypto implementation (zero dependencies, uniform distribution)
 */

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * Generate a 12-character cryptographically secure alphanumeric ID.
 * Uses rejection sampling (< 248) to eliminate modulo bias.
 *
 * @param {number} length Default 12
 * @returns {string} 12-character alphanumeric string
 */
export function generateId(length = 12) {
  let id = '';
  const buffer = new Uint8Array(length * 2);
  while (id.length < length) {
    crypto.getRandomValues(buffer);
    for (let i = 0; i < buffer.length && id.length < length; i++) {
      // 248 = 62 * 4 (largest multiple of 62 below 256)
      if (buffer[i] < 248) {
        id += ALPHABET[buffer[i] % 62];
      }
    }
  }
  return id;
}

/**
 * Validate whether a string conforms to the 12-char alphanumeric ID schema.
 *
 * @param {string} id
 * @returns {boolean}
 */
export function isValidId(id) {
  return typeof id === 'string' && /^[0-9A-Za-z]{12}$/.test(id);
}

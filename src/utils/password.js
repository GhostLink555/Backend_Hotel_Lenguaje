const crypto = require('crypto');
const bcrypt = require('bcrypt');

const SALT_ROUNDS = 10;
const UPPERCASE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Excludes I, O
const LOWERCASE_CHARS = 'abcdefghijkmnopqrstuvwxyz'; // Excludes l
const DIGIT_CHARS = '23456789'; // Excludes 0, 1
const ALL_ALPHANUMERIC_CHARS = `${UPPERCASE_CHARS}${LOWERCASE_CHARS}${DIGIT_CHARS}`;

/**
 * Picks a cryptographically random character from the given alphabet.
 * @param {string} charset
 * @returns {string}
 */
function pickRandomChar(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

/**
 * Hashes a plain-text password using bcrypt.
 * @param {string} plainPassword - Plain-text password.
 * @returns {Promise<string>} Bcrypt password hash.
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

/**
 * Compares a plain-text password against a stored bcrypt hash.
 * @param {string} plainPassword - Plain-text password attempt.
 * @param {string} passwordHash - Stored bcrypt hash.
 * @returns {Promise<boolean>} True if password matches.
 */
async function comparePassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

/**
 * Generates a cryptographically secure 32-byte hex reset token for email links.
 * @returns {string} 64-character hex token.
 */
function generateResetToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hashes a plain reset token using SHA-256 for safe database storage.
 * @param {string} token - Plain reset token.
 * @returns {string} SHA-256 hex digest.
 */
function hashResetToken(token) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Reset token must be a non-empty string.');
  }
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Generates a random alphanumeric password excluding ambiguous characters (0, O, 1, l, I),
 * guaranteeing at least one uppercase letter, one lowercase letter, and one digit.
 * @param {number} [length=10] - Desired password length (minimum 3).
 * @returns {string} Generated alphanumeric password.
 */
function generateAlphanumericPassword(length = 10) {
  if (!Number.isInteger(length) || length < 3) {
    throw new Error('Password length must be an integer of at least 3.');
  }

  const chars = [
    pickRandomChar(UPPERCASE_CHARS),
    pickRandomChar(LOWERCASE_CHARS),
    pickRandomChar(DIGIT_CHARS),
  ];

  for (let i = 3; i < length; i += 1) {
    chars.push(pickRandomChar(ALL_ALPHANUMERIC_CHARS));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

module.exports = {
  hashPassword,
  comparePassword,
  generateResetToken,
  hashResetToken,
  generateAlphanumericPassword,
};

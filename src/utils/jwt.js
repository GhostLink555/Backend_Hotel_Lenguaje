const jwt = require('jsonwebtoken');

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  return process.env.JWT_SECRET;
}

/**
 * Signs an access JWT with the configured secret and expiration.
 * @param {object} payload - Claims to embed in the token.
 * @returns {string} Signed JWT string.
 */
function signAccessToken(payload) {
  const expiresIn = process.env.JWT_EXPIRES_IN || '8h';
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

/**
 * Verifies and decodes an access JWT.
 * @param {string} token - JWT string.
 * @returns {object} Decoded token payload.
 */
function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret());
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
};

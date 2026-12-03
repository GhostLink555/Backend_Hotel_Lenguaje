const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../utils/jwt');
const { getProfile } = require('../services/authService');

/**
 * Express middleware that verifies a Bearer JWT and loads the active user into req.user.
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication token is required.', 401);
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication token is required.', 401);
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      const message =
        err.name === 'TokenExpiredError'
          ? 'Authentication token has expired.'
          : 'Invalid authentication token.';
      throw new AppError(message, 401);
    }

    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError('Invalid authentication token payload.', 401);
    }

    req.user = await getProfile(userId);
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware factory restricting route access to users with one of the allowed role names.
 * @param {...string} allowedRoles - Role names permitted to access the route.
 */
function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action.', 403));
    }
    return next();
  };
}

module.exports = {
  authenticate,
  authorizeRoles,
};

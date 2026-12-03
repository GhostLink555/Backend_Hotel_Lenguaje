const authService = require('../services/authService');

/**
 * Handles POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    const result = await authService.login({ email, password });

    return res.status(200).json({
      ok: true,
      token: result.token,
      user: result.user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Handles GET /api/auth/me
 */
async function me(req, res, next) {
  try {
    return res.status(200).json({
      ok: true,
      user: req.user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Handles POST /api/auth/forgot-password
 */
async function forgotPassword(req, res, next) {
  try {
    const email = req.validated?.email || req.body?.email;
    const baseUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const result = await authService.requestPasswordReset(email, baseUrl);

    return res.status(200).json({
      ok: true,
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Handles GET and POST /api/auth/confirm-password-reset
 */
async function confirmPasswordReset(req, res, next) {
  try {
    const token = req.validated?.token || req.query?.token || req.body?.token;
    const result = await authService.confirmPasswordReset(token);

    return res.status(200).json({
      ok: true,
      message: result.message,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  me,
  forgotPassword,
  confirmPasswordReset,
};

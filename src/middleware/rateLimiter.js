const AppError = require('../utils/AppError');

/**
 * Creates a lightweight in-memory rate-limiting middleware per client IP.
 * @param {{ windowMs?: number, max?: number, message?: string }} [options]
 */
function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
  message = 'Demasiadas solicitudes. Intenta nuevamente más tarde.',
} = {}) {
  const hits = new Map();

  function middleware(req, _res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (record.count >= max) {
      return next(new AppError(message, 429));
    }

    record.count += 1;
    return next();
  }

  middleware.reset = () => hits.clear();
  return middleware;
}

const passwordResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Demasiados intentos de recuperación de contraseña. Espera unos minutos.',
});

module.exports = {
  createRateLimiter,
  passwordResetLimiter,
};

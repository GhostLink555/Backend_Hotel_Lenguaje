const AppError = require('../utils/AppError');

/**
 * RBAC: permite el acceso solo a los roles indicados.
 * Debe ejecutarse después del middleware `auth`.
 * @param {...string} roles - Roles autorizados (ej. 'GERENTE').
 */
module.exports = (...roles) => (req, _res, next) => {
  if (!req.user) {
    return next(new AppError('Token requerido', 401, 'UNAUTHENTICATED'));
  }

  if (!roles.includes(req.user.role)) {
    return next(new AppError('No tienes permiso para esta acción', 403, 'FORBIDDEN'));
  }

  next();
};

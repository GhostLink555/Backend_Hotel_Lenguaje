/**
 * Envuelve controladores async para reenviar errores al middleware global.
 * @param {Function} fn - Controlador Express (req, res, next).
 */
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = asyncHandler;


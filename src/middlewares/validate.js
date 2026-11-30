/**
 * Middleware de validación con Zod para body, params y query.
 * @param {import('zod').ZodTypeAny} schema - Esquema Zod a validar.
 */
module.exports = (schema) => (req, _res, next) => {
  try {
    schema.parse({
      body: req.body,
      params: req.params,
      query: req.query,
    });
    next();
  } catch (err) {
    next(err);
  }
};


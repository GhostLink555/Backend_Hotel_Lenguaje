/**
 * Middleware de validación con Zod para body, params y query.
 * Descarta campos extra no declarados (previene Mass Assignment) y conserva
 * las coerciones en `req.body`, `req.params` y `req.validated` sin mutar `req.query`.
 * @param {import('zod').ZodTypeAny} schema - Esquema Zod a validar.
 */
module.exports = (schema) => (req, _res, next) => {
  const result = schema.safeParse({
    body: req.body,
    params: req.params,
    query: req.query,
  });

  if (!result.success) {
    return next(result.error);
  }

  if (result.data.body !== undefined) {
    req.body = result.data.body;
  }
  if (result.data.params !== undefined) {
    req.params = result.data.params;
  }

  req.validated = result.data;
  req.validatedQuery = result.data.query ?? {};

  return next();
};
